import {
  applyAction,
  botEvents,
  botRemark,
  type Card,
  cardLabel,
  chooseBotBid,
  chooseBotPlay,
  chooseBotPower,
  createGame,
  type GameState,
  MAX_SEATS,
  MIN_SEATS,
  type Random,
  shuffle,
  turnPlayer,
  viewFor,
} from '@skullking/engine';
import {
  cleanName,
  DEFAULT_CONFIG,
  DISCONNECT_END_AFTER_MS,
  type GameActionMessage,
  type LogEntry,
  NAME_MAX,
  NAME_MIN,
  type RoomConfig,
  type RoomErrorCode,
  type RoomView,
  type SeatView,
} from '@skullking/protocol';

/** Pure room logic: no WebSockets, storage or clock. `room.ts` adapts it to Cloudflare. */

/** How long the revealed bids stay on the felt before the first card. */
export const REVEAL_PAUSE_MS = 8000;
/** How long a closed trick stays on the felt: enough to see every card and who took it. */
export const TRICK_PAUSE_MS = 5000;
export const BOT_BID_MS = 900;
export const BOT_PLAY_MS = 1200;

/** Pauses between automatic steps. Production uses the defaults; the e2e suite runs with FAST_TIMING. */
export interface Timing {
  revealMs: number;
  trickMs: number;
  botBidMs: number;
  botPlayMs: number;
}

export const DEFAULT_TIMING: Timing = {
  revealMs: REVEAL_PAUSE_MS,
  trickMs: TRICK_PAUSE_MS,
  botBidMs: BOT_BID_MS,
  botPlayMs: BOT_PLAY_MS,
};

/** Short pauses for automated tests (Worker started with FAST_TIMERS=1). Human timers are unchanged. */
export const FAST_TIMING: Timing = { revealMs: 150, trickMs: 120, botBidMs: 60, botPlayMs: 80 };
export const LOBBY_GRACE_MS = 60_000;
export const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
/** Time to read the score sheet before the next round starts on its own, with or without timers. */
export const ROUND_ACK_MS = 60_000;
const MAX_LOG = 150;
const MAX_TICKS = 60;

export interface Seat {
  id: string;
  name: string;
  bot: boolean;
  /** 128-bit secret that proves ownership of the seat. Never sent to other players. */
  token: string;
  connected: boolean;
  disconnectedAt: number | null;
  ready: boolean;
}

export interface RoomState {
  version: 1;
  code: string;
  createdAt: number;
  lastActivity: number;
  hostId: string;
  seats: Seat[];
  nextSeatNo: number;
  config: RoomConfig;
  status: 'lobby' | 'playing' | 'game_over';
  game: GameState | null;
  /** Set while a human is disconnected during a game. */
  pausedAt: number | null;
  /** When the next bot move or automatic step is due. */
  botDueAt: number | null;
  /** When the bid/turn timer of the humans (or the score sheet) runs out. */
  humanDeadline: number | null;
  /** Full length of the automatic pause `botDueAt` ends (reveal or closed trick), for the countdown. */
  autoPauseMs?: number | null;
  /** Time left on `humanDeadline` when the game paused, given back on resume. Absent in old rooms. */
  deadlineLeftMs?: number | null;
  log: LogEntry[];
  nextLogId: number;
}

export interface Context {
  now: number;
  random: Random;
  /** 32 hex characters from a cryptographic source. */
  token: () => string;
  /** Pauses between automatic steps; DEFAULT_TIMING when absent. */
  timing?: Timing;
}

export interface RoomFailure {
  code: RoomErrorCode;
  message: string;
}

export type Outcome<T = object> =
  ({ ok: true; state: RoomState } & T) | ({ ok: false } & RoomFailure);

function failure(code: RoomErrorCode, message: string): { ok: false } & RoomFailure {
  return { ok: false, code, message };
}

const POWER_NAMES = {
  rosie: 'Rosie D’Laney',
  bendt: 'Bendt el Bandido',
  rascal: 'Rascal de Roatán',
  juanita: 'Juanita Jade',
  harry: 'Harry el Gigante',
} as const;

const BOT_NAMES = [
  'Barbarroja',
  'Calico',
  'Morgan',
  'Anne Bonny',
  'Kidd',
  'Vane',
  'Teach',
  'Roberts',
];

// ---------------------------------------------------------------- creation and seats

export function createRoom(code: string, hostName: string, ctx: Context): Outcome<{ seat: Seat }> {
  const name = checkName(hostName, []);
  if (!name.ok) return name;
  const host: Seat = newSeat('p1', name.value, ctx);
  const state: RoomState = {
    version: 1,
    code,
    createdAt: ctx.now,
    lastActivity: ctx.now,
    hostId: host.id,
    seats: [host],
    nextSeatNo: 2,
    config: { ...DEFAULT_CONFIG },
    status: 'lobby',
    game: null,
    pausedAt: null,
    botDueAt: null,
    humanDeadline: null,
    deadlineLeftMs: null,
    log: [],
    nextLogId: 1,
  };
  addLog(state, ctx.now, 'info', `${host.name} abre la sala.`);
  return { ok: true, state, seat: host };
}

function newSeat(id: string, name: string, ctx: Context, bot = false): Seat {
  return {
    id,
    name,
    bot,
    token: bot ? '' : ctx.token(),
    connected: true,
    disconnectedAt: null,
    ready: false,
  };
}

function checkName(
  raw: string,
  taken: string[],
): { ok: true; value: string } | ({ ok: false } & RoomFailure) {
  const name = cleanName(raw);
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    return failure('bad_name', `El nombre debe tener de ${NAME_MIN} a ${NAME_MAX} caracteres`);
  }
  if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) {
    return failure('name_taken', 'Ya hay alguien con ese nombre en la sala');
  }
  return { ok: true, value: name };
}

function humans(state: RoomState): Seat[] {
  return state.seats.filter((s) => !s.bot);
}

/** Joins with a new name (lobby only) or reconnects with a seat token. */
export function joinRoom(
  state0: RoomState,
  request: { name?: string; seatToken?: string },
  ctx: Context,
): Outcome<{ seat: Seat; reconnected: boolean }> {
  const state = structuredClone(state0);
  state.lastActivity = ctx.now;

  if (request.seatToken) {
    const seat = state.seats.find((s) => !s.bot && s.token === request.seatToken);
    if (!seat) return failure('bad_token', 'Tu asiento ya no existe en esta sala');
    seat.connected = true;
    seat.disconnectedAt = null;
    reconcilePause(state, ctx);
    return { ok: true, state, seat, reconnected: true };
  }

  if (state.status !== 'lobby') return failure('game_started', 'La partida ya empezó');
  if (humans(state).length >= MAX_SEATS) return failure('room_full', 'La sala está llena');
  const name = checkName(
    request.name ?? '',
    state.seats.map((s) => s.name),
  );
  if (!name.ok) return name;

  const seat = newSeat(`p${state.nextSeatNo++}`, name.value, ctx);
  state.seats.push(seat);
  // A room whose host left while empty gets a new host: the first person to arrive.
  if (!state.seats.some((s) => s.id === state.hostId)) state.hostId = seat.id;
  // Bots make room for humans.
  state.config.bots = Math.min(state.config.bots, MAX_SEATS - humans(state).length);
  addLog(state, ctx.now, 'info', `${seat.name} se une a la mesa.`);
  return { ok: true, state, seat, reconnected: false };
}

export function setConnected(
  state0: RoomState,
  playerId: string,
  connected: boolean,
  ctx: Context,
): RoomState {
  const state = structuredClone(state0);
  const seat = state.seats.find((s) => s.id === playerId && !s.bot);
  if (!seat || seat.connected === connected) return state0;
  seat.connected = connected;
  seat.disconnectedAt = connected ? null : ctx.now;
  state.lastActivity = ctx.now;
  if (!connected && state.status === 'playing') {
    addLog(state, ctx.now, 'info', `${seat.name} se desconectó. La partida se pausa.`);
  }
  if (connected && state.status === 'playing')
    addLog(state, ctx.now, 'info', `${seat.name} volvió.`);
  reconcilePause(state, ctx);
  return state;
}

// ------------------------------------------------------------------- client messages

export type RoomCommand =
  | { type: 'set_ready'; ready: boolean }
  | { type: 'configure'; config: Partial<RoomConfig> }
  | { type: 'kick'; playerId: string }
  | { type: 'start' }
  | { type: 'action'; action: GameActionMessage }
  | { type: 'leave' }
  | { type: 'end_game' }
  | { type: 'new_game' };

export interface Effects {
  kicked?: string;
  left?: boolean;
}

export function handleCommand(
  state0: RoomState,
  playerId: string,
  command: RoomCommand,
  ctx: Context,
): Outcome<Effects> {
  const seat = state0.seats.find((s) => s.id === playerId && !s.bot);
  if (!seat) return failure('not_joined', 'No tienes asiento en esta sala');
  const state = structuredClone(state0);
  state.lastActivity = ctx.now;
  const isHost = playerId === state.hostId;

  switch (command.type) {
    case 'set_ready': {
      if (state.status !== 'lobby') return failure('wrong_state', 'La partida ya empezó');
      const me = state.seats.find((s) => s.id === playerId) as Seat;
      me.ready = command.ready;
      return { ok: true, state };
    }
    case 'configure': {
      if (!isHost) return failure('not_host', 'Solo el anfitrión cambia los ajustes');
      if (state.status !== 'lobby')
        return failure('wrong_state', 'Los ajustes se cambian en la sala de espera');
      const next = { ...state.config, ...command.config };
      if (humans(state).length + next.bots > MAX_SEATS) {
        return failure('too_many_players', `La mesa admite ${MAX_SEATS} asientos`);
      }
      state.config = next;
      return { ok: true, state };
    }
    case 'kick': {
      if (!isHost) return failure('not_host', 'Solo el anfitrión expulsa jugadores');
      if (state.status !== 'lobby')
        return failure('wrong_state', 'Solo se expulsa en la sala de espera');
      const target = state.seats.find((s) => s.id === command.playerId && !s.bot);
      if (!target || target.id === state.hostId)
        return failure('wrong_state', 'No se puede expulsar a ese jugador');
      state.seats = state.seats.filter((s) => s.id !== target.id);
      addLog(state, ctx.now, 'info', `${target.name} sale de la mesa.`);
      return { ok: true, state, kicked: target.id };
    }
    case 'start':
      return isHost
        ? startGame(state, ctx)
        : failure('not_host', 'Solo el anfitrión empieza la partida');
    case 'action':
      return applyHumanAction(state, playerId, command.action, ctx);
    case 'leave':
      return leaveRoom(state, playerId, ctx);
    case 'end_game': {
      // If the host is the one who dropped, any other player may end the paused game.
      const hostAway = state.seats.some((s) => s.id === state.hostId && !s.bot && !s.connected);
      if (!isHost && !(state.pausedAt !== null && hostAway)) {
        return failure('not_host', 'Solo el anfitrión termina la partida');
      }
      if (state.status === 'lobby') return failure('wrong_state', 'No hay partida en curso');
      if (state.pausedAt !== null && ctx.now - state.pausedAt < DISCONNECT_END_AFTER_MS) {
        return failure('cannot_end_yet', 'Espera a que pasen 120 segundos de pausa');
      }
      addLog(state, ctx.now, 'info', 'El anfitrión terminó la partida.');
      backToLobby(state, ctx);
      return { ok: true, state };
    }
    case 'new_game': {
      if (!isHost) return failure('not_host', 'Solo el anfitrión empieza otra partida');
      if (state.status !== 'game_over') return failure('wrong_state', 'La partida no ha terminado');
      backToLobby(state, ctx);
      return { ok: true, state };
    }
  }
}

function startGame(state: RoomState, ctx: Context): Outcome {
  if (state.status !== 'lobby') return failure('wrong_state', 'La partida ya empezó');
  const humanSeats = humans(state);
  const total = humanSeats.length + state.config.bots;
  if (total < MIN_SEATS) {
    return failure('not_enough_players', `Hacen falta al menos ${MIN_SEATS} asientos (suma bots)`);
  }
  if (total > MAX_SEATS) return failure('too_many_players', `La mesa admite ${MAX_SEATS} asientos`);

  // A bot never shares its name with a person at the table.
  const humanNames = new Set(humanSeats.map((s) => s.name.toLowerCase()));
  const botNames = shuffle(
    BOT_NAMES.filter((n) => !humanNames.has(n.toLowerCase())),
    ctx.random,
  );
  const takenIds = new Set(state.seats.map((s) => s.id));
  const bots: Seat[] = [];
  for (let i = 0; i < state.config.bots; i++) {
    let id = `p${state.nextSeatNo++}`;
    while (takenIds.has(id)) id = `p${state.nextSeatNo++}`;
    bots.push(newSeat(id, botNames[i] as string, ctx, true));
  }
  state.seats = shuffle([...humanSeats, ...bots], ctx.random);
  state.game = createGame(
    state.seats.map((s) => ({ id: s.id, name: s.name, bot: s.bot })),
    { rounds: state.config.rounds, modules: state.config.modules },
    ctx.random,
  );
  state.status = 'playing';
  state.pausedAt = null;
  state.deadlineLeftMs = null;
  state.log = [];
  addLog(state, ctx.now, 'info', '¡Empieza la partida!');
  announceRound(state, ctx.now);
  reconcilePause(state, ctx);
  schedule(state, null, ctx);
  return { ok: true, state };
}

function backToLobby(state: RoomState, ctx: Context): void {
  state.seats = state.seats.filter((s) => !s.bot);
  for (const s of state.seats) s.ready = false;
  state.status = 'lobby';
  state.game = null;
  state.pausedAt = null;
  state.botDueAt = null;
  state.humanDeadline = null;
  state.deadlineLeftMs = null;
  state.lastActivity = ctx.now;
}

function leaveRoom(state: RoomState, playerId: string, ctx: Context): Outcome<Effects> {
  const seat = state.seats.find((s) => s.id === playerId) as Seat;
  if (state.status === 'playing' && state.game) {
    // A bot takes over the seat so the game can go on.
    seat.bot = true;
    seat.token = '';
    seat.connected = true;
    const player = state.game.players.find((p) => p.id === playerId);
    if (player) player.bot = true;
    addLog(state, ctx.now, 'info', `${seat.name} abandona la mesa. Un bot ocupa su lugar.`);
  } else {
    state.seats = state.seats.filter((s) => s.id !== playerId);
    addLog(state, ctx.now, 'info', `${seat.name} sale de la mesa.`);
  }
  if (state.hostId === playerId) {
    const heir = humans(state).find((s) => s.connected) ?? humans(state)[0];
    if (heir) state.hostId = heir.id;
  }
  if (humans(state).length === 0 && state.status !== 'lobby') backToLobby(state, ctx);
  reconcilePause(state, ctx);
  settleRoundAcks(state, ctx);
  schedule(state, null, ctx);
  return { ok: true, state, left: true };
}

// ---------------------------------------------------------------------- game flow

function applyHumanAction(
  state: RoomState,
  playerId: string,
  action: GameActionMessage,
  ctx: Context,
): Outcome {
  if (state.status !== 'playing' || !state.game)
    return failure('wrong_state', 'No hay partida en curso');
  if (state.pausedAt !== null) return failure('wrong_state', 'La partida está en pausa');
  const engineAction: EngineStep =
    action.type === 'bid'
      ? { type: 'bid', playerId, amount: action.amount }
      : action.type === 'play_card'
        ? action.tigressAs
          ? { type: 'play_card', playerId, cardId: action.cardId, tigressAs: action.tigressAs }
          : { type: 'play_card', playerId, cardId: action.cardId }
        : action.type === 'use_power'
          ? { type: 'use_power', playerId, ...powerFields(action) }
          : { type: 'ack_round', playerId };
  return step(state, engineAction, ctx) ?? { ok: true, state };
}

type EngineStep = Parameters<typeof applyAction>[1];

function powerFields(action: Extract<GameActionMessage, { type: 'use_power' }>) {
  const { type: _type, ...rest } = action;
  return rest;
}

/** Applies an engine action to the room, logs it and reschedules timers. Returns a failure or null. */
function step(
  state: RoomState,
  action: EngineStep,
  ctx: Context,
): ({ ok: false } & RoomFailure) | null {
  const before = state.game as GameState;
  const result = applyAction(before, action, ctx.random);
  if (!result.ok) return failure('game_error', result.error.message);
  state.game = result.value;
  logTransition(state, before, action, ctx);
  schedule(state, before, ctx);
  return null;
}

function seatName(state: RoomState, id: string | null): string {
  return state.seats.find((s) => s.id === id)?.name ?? '?';
}

function announceRound(state: RoomState, now: number): void {
  const game = state.game as GameState;
  const dealer = game.players[game.dealerIndex];
  addLog(
    state,
    now,
    'round',
    `Ronda ${game.round}: ${game.cardsInRound} ${game.cardsInRound === 1 ? 'carta' : 'cartas'} por jugador. Reparte ${seatName(state, dealer?.id ?? null)}.`,
  );
}

function logTransition(
  state: RoomState,
  before: GameState,
  action: EngineStep,
  ctx: Context,
): void {
  const game = state.game as GameState;
  const now = ctx.now;

  if (action.type === 'play_card') {
    const played = game.trick.at(-1);
    if (played) {
      const side = played.tigressAs
        ? played.tigressAs === 'pirate'
          ? ' como Pirata'
          : ' como Huida'
        : '';
      addLog(
        state,
        now,
        'play',
        `${seatName(state, played.playerId)} juega ${cardLabel(played.card as Card)}${side}.`,
      );
    }
  }
  if (action.type === 'use_power' && before.pendingPower) {
    const who = seatName(state, before.pendingPower.playerId);
    const name = POWER_NAMES[before.pendingPower.pirate];
    if (action.skip) addLog(state, now, 'trick', `${who} renuncia al poder de ${name}.`);
    else if (before.pendingPower.pirate === 'rosie') {
      addLog(
        state,
        now,
        'trick',
        `${who} usa a ${name}: abre ${seatName(state, action.target ?? null)}.`,
      );
    } else if (before.pendingPower.pirate === 'bendt') {
      const text =
        before.pendingPower.stage === 'choose' ? 'roba 2 cartas del mazo' : 'descarta 2 cartas';
      addLog(state, now, 'trick', `${who} usa a ${name}: ${text}.`);
    } else if (before.pendingPower.pirate === 'rascal') {
      addLog(state, now, 'trick', `${who} usa a ${name}: apuesta lateral de ${action.wager ?? 0}.`);
    } else if (before.pendingPower.pirate === 'juanita') {
      addLog(state, now, 'trick', `${who} usa a ${name}: mira las cartas sin repartir.`);
    } else {
      const bid = game.bids[before.pendingPower.playerId] ?? 0;
      addLog(state, now, 'trick', `${who} usa a ${name}: su apuesta queda en ${bid}.`);
    }
  }
  if (game.phase === 'power' && before.phase !== 'power' && game.pendingPower) {
    addLog(
      state,
      now,
      'trick',
      `${seatName(state, game.pendingPower.playerId)} ganó con ${POWER_NAMES[game.pendingPower.pirate]} y puede usar su poder.`,
    );
  }
  if (game.phase === 'bids_revealed' && before.phase !== 'bids_revealed') {
    const bids = game.players.map((p) => `${seatName(state, p.id)} ${game.bids[p.id]}`).join(' · ');
    addLog(state, now, 'round', `Apuestas: ${bids}.`);
  }
  if (game.phase === 'trick_done' && before.phase !== 'trick_done' && game.lastTrick) {
    const trick = game.lastTrick;
    if (trick.destroyed) {
      addLog(state, now, 'trick', `Baza ${game.trickNumber}: destruida. Nadie la gana.`);
    } else {
      const win = trick.plays.find((p) => p.playerId === trick.winnerId);
      const bonus = trick.bonus > 0 ? ` (+${trick.bonus} si cumple su apuesta)` : '';
      addLog(
        state,
        now,
        'trick',
        `Baza ${game.trickNumber}: gana ${seatName(state, trick.winnerId)} con ${win ? cardLabel(win.card as Card) : '?'}${bonus}.`,
      );
    }
  }
  if (game.phase === 'round_scored' && before.phase !== 'round_scored') {
    const rows = game.history.at(-1)?.rows ?? [];
    const text = rows
      .map((r) => `${seatName(state, r.playerId)} ${r.delta >= 0 ? '+' : '−'}${Math.abs(r.delta)}`)
      .join(' · ');
    addLog(state, now, 'round', `Fin de la ronda ${game.round}: ${text}.`);
  }
  if (game.round !== before.round) announceRound(state, now);
  if (game.phase === 'game_over') {
    state.status = 'game_over';
    const winners = game.winners.map((id) => seatName(state, id)).join(' y ');
    const best = game.scores[game.winners[0] as string] ?? 0;
    addLog(state, now, 'round', `Fin de la partida. Gana ${winners} con ${best} puntos.`);
  }

  if (game.phase !== before.phase) {
    for (const event of botEvents(game)) {
      if (ctx.random() < 0.4) {
        addLog(
          state,
          now,
          'bot',
          `${seatName(state, event.playerId)}: «${botRemark(event, ctx.random)}»`,
        );
      }
    }
  }
}

function addLog(state: RoomState, at: number, kind: LogEntry['kind'], text: string): void {
  state.log.push({ id: state.nextLogId++, at, kind, text });
  if (state.log.length > MAX_LOG) state.log.splice(0, state.log.length - MAX_LOG);
}

/** If every human has read the score sheet (or became a bot), moves on. */
function settleRoundAcks(state: RoomState, ctx: Context): void {
  const game = state.game;
  if (!game || state.status !== 'playing' || state.pausedAt !== null) return;
  if (game.phase !== 'round_scored') return;
  if (game.players.every((p) => p.bot || game.ackedBy.includes(p.id))) {
    step(state, { type: 'advance' }, ctx);
  }
}

// ----------------------------------------------------------------- pause and timers

function missingHumans(state: RoomState): Seat[] {
  return humans(state).filter((s) => !s.connected);
}

/** Starts or ends the disconnection pause depending on who is connected. */
function reconcilePause(state: RoomState, ctx: Context): void {
  const playing = state.status === 'playing' && state.game !== null;
  const missing = playing ? missingHumans(state) : [];
  if (missing.length > 0 && state.pausedAt === null) {
    // Keep the time left so that dropping the connection does not buy a fresh timer.
    state.deadlineLeftMs =
      state.humanDeadline === null ? null : Math.max(0, state.humanDeadline - ctx.now);
    state.pausedAt = ctx.now;
    state.botDueAt = null;
    state.humanDeadline = null;
  } else if (missing.length === 0 && state.pausedAt !== null) {
    const left = state.deadlineLeftMs ?? null;
    state.pausedAt = null;
    state.deadlineLeftMs = null;
    schedule(state, null, ctx, true);
    if (left !== null && state.humanDeadline !== null) state.humanDeadline = ctx.now + left;
  }
}

function playerIsBot(state: RoomState, id: string): boolean {
  return state.game?.players.find((p) => p.id === id)?.bot ?? false;
}

/**
 * Sets `botDueAt` and `humanDeadline` for the game's current phase.
 * `before` is the previous game state so timers restart only when the phase or turn changed.
 */
function schedule(state: RoomState, before: GameState | null, ctx: Context, force = false): void {
  const now = ctx.now;
  const t = ctx.timing ?? DEFAULT_TIMING;
  const game = state.game;
  if (!game || state.status !== 'playing' || state.pausedAt !== null) {
    state.botDueAt = null;
    state.humanDeadline = null;
    return;
  }

  let botDue: number | null = null;
  let humanTimer: number | null = null; // seconds, restarted when the phase or turn changes
  let autoPause: number | null = null;
  const turnId = game.phase === 'playing' ? turnPlayer(game).id : null;
  const changed =
    force ||
    !before ||
    before.phase !== game.phase ||
    before.round !== game.round ||
    before.trickNumber !== game.trickNumber ||
    before.trick.length !== game.trick.length;

  switch (game.phase) {
    case 'bidding': {
      const botPending = game.players.some((p) => p.bot && game.bids[p.id] === null);
      if (botPending) botDue = now + t.botBidMs;
      humanTimer = state.config.bidTimer;
      break;
    }
    case 'bids_revealed':
      botDue = now + t.revealMs;
      autoPause = t.revealMs;
      break;
    case 'playing':
      if (turnId && playerIsBot(state, turnId)) botDue = now + t.botPlayMs;
      else humanTimer = state.config.turnTimer;
      break;
    case 'trick_done':
      botDue = now + t.trickMs;
      autoPause = t.trickMs;
      break;
    case 'power': {
      const owner = game.pendingPower?.playerId ?? '';
      if (playerIsBot(state, owner)) botDue = now + t.botPlayMs;
      else humanTimer = state.config.turnTimer;
      break;
    }
    case 'round_scored':
      // Always timed: one idle player must not hold the table on the score sheet.
      humanTimer = ROUND_ACK_MS / 1000;
      break;
    default:
      break;
  }

  state.botDueAt = botDue;
  state.autoPauseMs = autoPause;
  const humanPending =
    game.phase === 'bidding'
      ? game.players.some((p) => !p.bot && game.bids[p.id] === null)
      : game.phase === 'power'
        ? !playerIsBot(state, game.pendingPower?.playerId ?? '')
        : game.phase === 'round_scored'
          ? game.players.some((p) => !p.bot && !game.ackedBy.includes(p.id))
          : game.phase === 'playing' && turnId !== null && !playerIsBot(state, turnId);
  if (!humanPending || humanTimer === null) state.humanDeadline = null;
  else if (changed || state.humanDeadline === null) state.humanDeadline = now + humanTimer * 1000;
}

/** The automatic pause after the reveal or a closed trick, for the client's countdown. */
function autoAdvanceOf(state: RoomState): { at: number; totalMs: number } | null {
  const phase = state.game?.phase;
  if (state.pausedAt !== null || state.botDueAt === null) return null;
  if (phase !== 'bids_revealed' && phase !== 'trick_done') return null;
  const fallback = phase === 'bids_revealed' ? REVEAL_PAUSE_MS : TRICK_PAUSE_MS;
  return { at: state.botDueAt, totalMs: state.autoPauseMs ?? fallback };
}

/** Runs everything that is due: bot moves, automatic steps and expired human timers. */
export function tick(state0: RoomState, ctx: Context): RoomState {
  if (state0.status === 'lobby') return pruneLobby(state0, ctx);
  if (state0.status !== 'playing' || !state0.game || state0.pausedAt !== null) return state0;

  const state = structuredClone(state0);
  for (let i = 0; i < MAX_TICKS; i++) {
    const game = state.game as GameState;
    if (state.status !== 'playing' || state.pausedAt !== null) break;
    const humanDue = state.humanDeadline !== null && ctx.now >= state.humanDeadline;
    const botDue = state.botDueAt !== null && ctx.now >= state.botDueAt;
    if (!humanDue && !botDue) break;

    if (humanDue) {
      timeoutStep(state, game, ctx);
    } else {
      botStep(state, game, ctx);
    }
  }
  return state;
}

function botStep(state: RoomState, game: GameState, ctx: Context): void {
  switch (game.phase) {
    case 'bidding': {
      const bot = game.players.find((p) => p.bot && game.bids[p.id] === null);
      if (!bot) break;
      const amount = chooseBotBid(viewFor(game, bot.id));
      if (!step(state, { type: 'bid', playerId: bot.id, amount }, ctx)) return;
      break;
    }
    case 'bids_revealed':
    case 'trick_done':
      if (!step(state, { type: 'advance' }, ctx)) return;
      break;
    case 'playing': {
      const turn = turnPlayer(game);
      if (!turn.bot) break;
      const move = chooseBotPlay(viewFor(game, turn.id), ctx.random);
      if (!step(state, { type: 'play_card', playerId: turn.id, ...move }, ctx)) return;
      break;
    }
    case 'power': {
      const owner = game.pendingPower?.playerId;
      if (!owner) break;
      const choice = chooseBotPower(viewFor(game, owner), ctx.random);
      if (!step(state, { type: 'use_power', playerId: owner, ...choice }, ctx)) return;
      break;
    }
    default:
      break;
  }
  // Nothing could be done: do not spin on the same due time.
  state.botDueAt = null;
}

/** A human ran out of time: the server decides for them with the bot's logic. */
function timeoutStep(state: RoomState, game: GameState, ctx: Context): void {
  if (game.phase === 'bidding') {
    const late = game.players.filter((p) => !p.bot && game.bids[p.id] === null);
    for (const p of late) {
      const current = state.game as GameState;
      step(
        state,
        { type: 'bid', playerId: p.id, amount: chooseBotBid(viewFor(current, p.id)) },
        ctx,
      );
      addLog(state, ctx.now, 'info', `Se acabó el tiempo: apuesta automática para ${p.name}.`);
    }
  } else if (game.phase === 'playing') {
    const turn = turnPlayer(game);
    const move = chooseBotPlay(viewFor(game, turn.id), ctx.random);
    step(state, { type: 'play_card', playerId: turn.id, ...move }, ctx);
    addLog(state, ctx.now, 'info', `Se acabó el tiempo: jugada automática para ${turn.name}.`);
  } else if (game.phase === 'power' && game.pendingPower) {
    // Out of time: renounce the power, or finish a started Bendt with the bot's choice.
    const owner = game.pendingPower.playerId;
    const discarding = game.pendingPower.stage === 'discard';
    const choice = discarding ? chooseBotPower(viewFor(game, owner), ctx.random) : { skip: true };
    step(state, { type: 'use_power', playerId: owner, ...choice }, ctx);
    addLog(
      state,
      ctx.now,
      'info',
      discarding
        ? `Se acabó el tiempo: descarte automático para ${seatName(state, owner)}.`
        : `Se acabó el tiempo: ${seatName(state, owner)} renuncia al poder.`,
    );
  } else if (game.phase === 'round_scored') {
    addLog(state, ctx.now, 'info', 'Se acabó el tiempo de la hoja de puntos: la partida sigue.');
    step(state, { type: 'advance' }, ctx);
  } else {
    state.humanDeadline = null;
  }
}

/** In the lobby, a seat that stayed disconnected for a minute is released. */
function pruneLobby(state0: RoomState, ctx: Context): RoomState {
  const stale = state0.seats.filter(
    (s) =>
      !s.bot &&
      !s.connected &&
      s.disconnectedAt !== null &&
      ctx.now - s.disconnectedAt >= LOBBY_GRACE_MS,
  );
  if (stale.length === 0) return state0;
  const state = structuredClone(state0);
  const staleIds = new Set(stale.map((s) => s.id));
  state.seats = state.seats.filter((s) => !staleIds.has(s.id));
  if (staleIds.has(state.hostId)) {
    const heir = humans(state).find((s) => s.connected) ?? humans(state)[0];
    if (heir) state.hostId = heir.id;
  }
  return state;
}

export function isExpired(state: RoomState, now: number): boolean {
  return now - state.lastActivity >= ROOM_TTL_MS;
}

/** Epoch ms of the next alarm the Durable Object must set, or null. */
export function nextAlarm(state: RoomState): number | null {
  const times: number[] = [state.lastActivity + ROOM_TTL_MS];
  if (state.pausedAt === null) {
    if (state.botDueAt !== null) times.push(state.botDueAt);
    if (state.humanDeadline !== null) times.push(state.humanDeadline);
  }
  if (state.status === 'lobby') {
    for (const s of state.seats) {
      if (!s.bot && !s.connected && s.disconnectedAt !== null)
        times.push(s.disconnectedAt + LOBBY_GRACE_MS);
    }
  }
  return Math.min(...times);
}

// ---------------------------------------------------------------------------- views

export function publicInfo(state: RoomState): {
  code: string;
  status: RoomState['status'];
  playerCount: number;
  joinable: boolean;
} {
  const count = humans(state).length;
  return {
    code: state.code,
    status: state.status,
    playerCount: count,
    joinable: state.status === 'lobby' && count < MAX_SEATS,
  };
}

export function roomViewFor(state: RoomState, playerId: string, now: number): RoomView {
  const seats: SeatView[] = state.seats.map((s) => ({
    id: s.id,
    name: s.name,
    bot: s.bot,
    connected: s.connected,
    ready: s.ready,
    host: s.id === state.hostId,
  }));
  const inGame = state.game?.players.some((p) => p.id === playerId);
  const missing = state.pausedAt !== null ? missingHumans(state).map((s) => s.id) : [];
  return {
    code: state.code,
    status: state.status,
    you: playerId,
    hostId: state.hostId,
    seats,
    config: state.config,
    minSeats: MIN_SEATS,
    maxSeats: MAX_SEATS,
    paused:
      state.pausedAt === null
        ? null
        : {
            playerIds: missing,
            since: state.pausedAt,
            canEndAt: state.pausedAt + DISCONNECT_END_AFTER_MS,
          },
    deadline: state.pausedAt === null ? state.humanDeadline : null,
    autoAdvance: autoAdvanceOf(state),
    now,
    game: state.game && inGame ? viewFor(state.game, playerId) : null,
    log: state.log.slice(-60),
  };
}
