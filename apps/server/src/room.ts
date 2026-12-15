import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE_CODES,
  type ClientMessage,
  type PublicRoomInfo,
  parseClientMessage,
  type RoomErrorCode,
  type ServerMessage,
} from '@skullking/protocol';
import { randomSeatToken, secureRandom } from './crypto';
import {
  type Context,
  createRoom,
  FAST_TIMING,
  handleCommand,
  isExpired,
  joinRoom,
  nextAlarm,
  publicInfo,
  type RoomCommand,
  type RoomState,
  roomViewFor,
  setConnected,
  tick,
} from './room-core';

/** Per-connection rate limit. */
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_MESSAGES = 60;

interface Attachment {
  seatId: string | null;
}

export type CreateRoomResult =
  | { ok: true; seatToken: string; playerId: string }
  | { ok: false; code: RoomErrorCode | 'room_exists'; message: string };

/** One Durable Object per room: the single authority over its state and connections. */
export class Room extends DurableObject<Env> {
  private state: RoomState | null = null;
  private readonly rate = new WeakMap<WebSocket, { windowStart: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>('room')) ?? null;
    });
  }

  // --- RPC from the Worker ---------------------------------------------------

  async create(code: string, hostName: string): Promise<CreateRoomResult> {
    if (this.state) return { ok: false, code: 'room_exists', message: 'La sala ya existe' };
    const created = createRoom(code, hostName, this.context());
    if (!created.ok) return created;
    this.state = created.state;
    await this.save();
    return { ok: true, seatToken: created.seat.token, playerId: created.seat.id };
  }

  async info(): Promise<PublicRoomInfo | null> {
    return this.state ? publicInfo(this.state) : null;
  }

  // --- WebSockets ------------------------------------------------------------

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Se esperaba un WebSocket', { status: 426 });
    }
    if (!this.state) return new Response('Sala no encontrada', { status: 404 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ seatId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.state) return ws.close(CLOSE_CODES.roomClosed, 'Sala cerrada');
    if (!this.allow(ws)) return this.send(ws, error('rate_limited', 'Demasiados mensajes'));
    if (typeof raw !== 'string') return this.send(ws, error('bad_message', 'Mensaje inválido'));

    const message = parseClientMessage(raw);
    if (!message) return this.send(ws, error('bad_message', 'Mensaje inválido'));
    if (message.type === 'ping') return this.send(ws, { type: 'pong' });

    const { seatId } = ws.deserializeAttachment() as Attachment;
    if (message.type === 'join') {
      if (seatId) return this.send(ws, error('wrong_state', 'Ya estás en la sala'));
      return this.join(ws, message);
    }
    if (!seatId) return this.send(ws, error('not_joined', 'Primero únete a la mesa'));

    // Catch up on anything that came due while the object was asleep.
    this.state = tick(this.state, this.context());
    const result = handleCommand(this.state, seatId, message as RoomCommand, this.context());
    if (!result.ok) return this.send(ws, error(result.code, result.message));

    this.state = result.state;
    if (result.kicked) this.closeSeat(result.kicked, CLOSE_CODES.kicked, { type: 'kicked' });
    if (result.left) this.closeSeat(seatId, CLOSE_CODES.left);
    await this.commit();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, 'Adiós');
    } catch {
      // Already closed.
    }
    await this.onSocketGone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.onSocketGone(ws);
  }

  override async alarm(): Promise<void> {
    if (!this.state) return;
    const ctx = this.context();
    if (isExpired(this.state, ctx.now)) {
      // Six hours without a command: the room is abandoned even if a tab is still open. Keeping it
      // would re-arm the (already past) TTL alarm every 50 ms, writing storage in a loop.
      for (const ws of this.ctx.getWebSockets()) {
        ws.serializeAttachment({ seatId: null } satisfies Attachment);
        try {
          ws.close(CLOSE_CODES.roomClosed, 'Sala cerrada por inactividad');
        } catch {
          // Already closed.
        }
      }
      this.state = null;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    this.state = tick(this.state, ctx);
    await this.commit();
  }

  // --- Internals ---------------------------------------------------------------

  private async join(
    ws: WebSocket,
    message: Extract<ClientMessage, { type: 'join' }>,
  ): Promise<void> {
    if (!this.state) return;
    if (!message.seatToken && !message.name) {
      return this.reject(ws, 'bad_message', 'Falta el nombre o el token de asiento');
    }
    const joined = joinRoom(this.state, message, this.context());
    if (!joined.ok) return this.reject(ws, joined.code, joined.message);

    const seatId = joined.seat.id;
    // Attach first, so closing an older socket of the same seat is not seen as a disconnect.
    const previous = this.socketsOf(seatId);
    ws.serializeAttachment({ seatId } satisfies Attachment);
    // One live connection per seat: a new tab or device takes over.
    for (const other of previous) {
      other.serializeAttachment({ seatId: null } satisfies Attachment);
      other.close(CLOSE_CODES.replaced, 'Abierto en otra ventana');
    }
    this.state = joined.state;
    this.send(ws, {
      type: 'welcome',
      code: this.state.code,
      playerId: seatId,
      seatToken: joined.seat.token,
    });
    await this.commit();
  }

  private async onSocketGone(ws: WebSocket): Promise<void> {
    const { seatId } = (ws.deserializeAttachment() as Attachment | null) ?? { seatId: null };
    if (!this.state || !seatId) return;
    if (this.socketsOf(seatId).some((other) => other !== ws)) return; // Still connected elsewhere.
    this.state = setConnected(this.state, seatId, false, this.context());
    await this.commit(ws);
  }

  /** Persists the room, re-arms the alarm and sends every connected player their own view. */
  private async commit(closing?: WebSocket): Promise<void> {
    const state = this.state;
    if (!state) return;
    await this.save();
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing) continue;
      const { seatId } = ws.deserializeAttachment() as Attachment;
      if (seatId && state.seats.some((s) => s.id === seatId)) {
        this.send(ws, { type: 'room', view: roomViewFor(state, seatId, now) });
      }
    }
  }

  private async save(): Promise<void> {
    if (!this.state) return;
    await this.ctx.storage.put('room', this.state);
    const at = nextAlarm(this.state);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 50));
  }

  private context(): Context {
    // FAST_TIMERS=1 only comes from the e2e suite's local Worker (`wrangler dev --var`).
    const fast = (this.env as Env & { FAST_TIMERS?: string }).FAST_TIMERS === '1';
    return {
      now: Date.now(),
      random: secureRandom,
      token: randomSeatToken,
      ...(fast ? { timing: FAST_TIMING } : {}),
    };
  }

  private socketsOf(seatId: string): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => (ws.deserializeAttachment() as Attachment | null)?.seatId === seatId);
  }

  private closeSeat(seatId: string, code: number, farewell?: ServerMessage): void {
    for (const ws of this.socketsOf(seatId)) {
      if (farewell) this.send(ws, farewell);
      ws.serializeAttachment({ seatId: null } satisfies Attachment);
      ws.close(code, 'Fuera de la mesa');
    }
  }

  private reject(ws: WebSocket, code: RoomErrorCode, message: string): void {
    this.send(ws, error(code, message));
    ws.close(CLOSE_CODES.badJoin, 'No se pudo entrar');
  }

  private allow(ws: WebSocket): boolean {
    const now = Date.now();
    const entry = this.rate.get(ws);
    if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
      this.rate.set(ws, { windowStart: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= RATE_MAX_MESSAGES;
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The socket closed mid-send; its close handler will clean up.
    }
  }
}

function error(code: RoomErrorCode, message: string): ServerMessage {
  return { type: 'error', code, message };
}
