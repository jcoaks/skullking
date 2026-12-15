import {
  CLOSE_CODES,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
} from '@skullking/protocol';
import ReconnectingWebSocket from 'partysocket/ws';
import { create } from 'zustand';
import { clearSeat, loadSeat, saveSeat } from '../lib/session';

export type Link = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed';
export type ClosedReason = 'kicked' | 'replaced' | 'left' | 'rejected' | 'room_closed';

export interface Notice {
  code: string;
  message: string;
  at: number;
}

export interface RoomStore {
  link: Link;
  code: string | null;
  playerId: string | null;
  view: RoomView | null;
  /** Server clock minus local clock, in ms. */
  clockOffset: number;
  closed: ClosedReason | null;
  /** Why joining failed (wrong token, name taken...). */
  rejection: Notice | null;
  /** Last error from an action, shown briefly. */
  notice: Notice | null;
  connect: (code: string, name?: string) => void;
  send: (message: ClientMessage) => boolean;
  leave: () => void;
  disconnect: () => void;
  dismissNotice: () => void;
}

type Patch = Partial<
  Pick<RoomStore, 'link' | 'playerId' | 'view' | 'clockOffset' | 'closed' | 'rejection' | 'notice'>
>;

/** Pure part of message handling, so it can be tested without a socket. */
export function reduceServerMessage(
  current: Pick<RoomStore, 'link'>,
  message: ServerMessage,
  now: number,
): Patch {
  switch (message.type) {
    case 'welcome':
      return { link: 'connected', playerId: message.playerId, rejection: null };
    case 'room':
      return { view: message.view, clockOffset: message.view.now - now };
    case 'kicked':
      return { closed: 'kicked', link: 'closed' };
    case 'error': {
      const notice = { code: message.code, message: message.message, at: now };
      return current.link === 'connected' ? { notice } : { rejection: notice };
    }
    default:
      return {};
  }
}

let socket: ReconnectingWebSocket | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;

function socketUrl(code: string): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}/api/rooms/${code}/ws`;
}

function stop(): void {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  socket?.close();
  socket = null;
}

export const useRoom = create<RoomStore>((set, get) => ({
  link: 'idle',
  code: null,
  playerId: null,
  view: null,
  clockOffset: 0,
  closed: null,
  rejection: null,
  notice: null,

  connect(code, name) {
    stop();
    set({
      link: 'connecting',
      code,
      view: null,
      playerId: null,
      closed: null,
      rejection: null,
      notice: null,
    });
    const ws = new ReconnectingWebSocket(socketUrl(code), [], {
      minReconnectionDelay: 500,
      maxReconnectionDelay: 5000,
      connectionTimeout: 6000,
    });
    socket = ws;

    ws.addEventListener('open', () => {
      const saved = loadSeat(code);
      if (saved) ws.send(JSON.stringify({ type: 'join', seatToken: saved.seatToken }));
      else if (name) ws.send(JSON.stringify({ type: 'join', name }));
    });

    ws.addEventListener('message', (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.type === 'welcome') {
        saveSeat(code, { playerId: message.playerId, seatToken: message.seatToken });
      }
      if (message.type === 'error' && message.code === 'bad_token') clearSeat(code);
      if (message.type === 'kicked') clearSeat(code);
      set(reduceServerMessage(get(), message, Date.now()));
    });

    ws.addEventListener('close', (event) => {
      const closed = closeReason(event.code);
      if (closed) {
        if (closed === 'left') clearSeat(code);
        stop();
        set((s) => ({ closed: s.closed ?? closed, link: 'closed' }));
        return;
      }
      if (get().link === 'connected') set({ link: 'reconnecting' });
    });

    heartbeat = setInterval(() => {
      if (ws.readyState === ReconnectingWebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
    }, 25_000);
  },

  send(message) {
    if (!socket || socket.readyState !== ReconnectingWebSocket.OPEN) {
      set({ notice: { code: 'offline', message: 'Sin conexión con la mesa', at: Date.now() } });
      return false;
    }
    socket.send(JSON.stringify(message));
    return true;
  },

  leave() {
    const { code, send } = get();
    send({ type: 'leave' });
    if (code) clearSeat(code);
  },

  disconnect() {
    stop();
    set({ link: 'idle', code: null, playerId: null, view: null, closed: null, rejection: null });
  },

  dismissNotice() {
    set({ notice: null });
  },
}));

function closeReason(code: number): ClosedReason | null {
  switch (code) {
    case CLOSE_CODES.replaced:
      return 'replaced';
    case CLOSE_CODES.kicked:
      return 'kicked';
    case CLOSE_CODES.left:
      return 'left';
    case CLOSE_CODES.roomClosed:
      return 'room_closed';
    case CLOSE_CODES.badJoin:
      return 'rejected';
    default:
      return null;
  }
}

/** Server time right now, corrected for clock drift. */
export function serverNow(): number {
  return Date.now() + useRoom.getState().clockOffset;
}
