import type { PlayerView } from '@skullking/engine';
import { z } from 'zod';

export const NAME_MIN = 2;
export const NAME_MAX = 20;
export const MAX_MESSAGE_BYTES = 2048;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export const BID_TIMERS = [null, 30, 60, 90] as const;
export const TURN_TIMERS = [null, 20, 30, 60] as const;
export const ROUND_OPTIONS = [5, 10] as const;
export const DISCONNECT_END_AFTER_MS = 120_000;

/** WebSocket close codes the server uses (4000-4999 are free for applications). */
export const CLOSE_CODES = {
  replaced: 4000,
  kicked: 4001,
  left: 4002,
  roomClosed: 4003,
  badJoin: 4004,
} as const;

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));

/**
 * Characters that render as nothing or rearrange text: format and bidi controls (zero-width
 * spaces and joiners, RTL/LTR marks and overrides, BOM, soft hyphen), blank-looking fillers
 * (Hangul fillers, braille blank, combining grapheme joiner) and line/paragraph separators.
 * Without them "Ana" and "Ana" + U+200B would be two different players that look the same.
 */
const INVISIBLE = /[\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]|\u034F/gu;
/** More than two stacked combining marks on one letter ("zalgo" text) is noise. */
const STACKED_MARKS = /(\p{M}{2})\p{M}+/gu;

/** Strips control and invisible characters and angle brackets, collapses spaces. */
export function cleanName(raw: string): string {
  let out = '';
  for (const ch of raw.normalize('NFC').replace(INVISIBLE, '').replace(STACKED_MARKS, '$1')) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f || ch === '<' || ch === '>') {
      if (code === 0x09 || code === 0x0a) out += ' ';
      continue;
    }
    out += ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

export const nameSchema = z
  .string()
  .max(NAME_MAX * 2)
  .transform(cleanName)
  .pipe(z.string().min(NAME_MIN).max(NAME_MAX));

const tokenSchema = z.string().regex(/^[0-9a-f]{32}$/);

const bidTimerSchema = z.union([z.null(), z.literal(30), z.literal(60), z.literal(90)]);
const turnTimerSchema = z.union([z.null(), z.literal(20), z.literal(30), z.literal(60)]);

export const configSchema = z.object({
  modules: z.array(z.enum(['kraken_whale', 'loot', 'pirate_powers'])).max(3),
  bidTimer: bidTimerSchema,
  turnTimer: turnTimerSchema,
  rounds: z.union([z.literal(5), z.literal(10)]),
  bots: z.number().int().min(0).max(7),
});
export type RoomConfig = z.infer<typeof configSchema>;

export const gameActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bid'), amount: z.number().int().min(0).max(20) }),
  z.object({
    type: z.literal('play_card'),
    cardId: z.string().min(1).max(32),
    tigressAs: z.enum(['pirate', 'escape']).optional(),
  }),
  z.object({ type: z.literal('ack_round') }),
  z.object({
    type: z.literal('use_power'),
    skip: z.boolean().optional(),
    target: z.string().min(1).max(16).optional(),
    discard: z.array(z.string().min(1).max(32)).max(2).optional(),
    wager: z.number().int().min(0).max(20).optional(),
    delta: z.number().int().min(-1).max(1).optional(),
  }),
]);
export type GameActionMessage = z.infer<typeof gameActionSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('join'),
    name: nameSchema.optional(),
    seatToken: tokenSchema.optional(),
  }),
  z.object({ type: z.literal('set_ready'), ready: z.boolean() }),
  z.object({ type: z.literal('configure'), config: configSchema.partial() }),
  z.object({ type: z.literal('kick'), playerId: z.string().min(1).max(16) }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('action'), action: gameActionSchema }),
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('end_game') }),
  z.object({ type: z.literal('new_game') }),
  z.object({ type: z.literal('ping') }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type RoomStatus = 'lobby' | 'playing' | 'game_over';

export interface SeatView {
  id: string;
  name: string;
  bot: boolean;
  connected: boolean;
  ready: boolean;
  host: boolean;
}

export interface PauseView {
  /** Players whose connection dropped. */
  playerIds: string[];
  since: number;
  /** The host may end the game once this time has passed. */
  canEndAt: number;
}

export interface LogEntry {
  id: number;
  at: number;
  kind: 'info' | 'play' | 'trick' | 'round' | 'bot';
  text: string;
}

export interface RoomView {
  code: string;
  status: RoomStatus;
  you: string;
  hostId: string;
  seats: SeatView[];
  config: RoomConfig;
  /** Seats needed to start (humans + bots), and the most allowed. */
  minSeats: number;
  maxSeats: number;
  paused: PauseView | null;
  /** Epoch ms at which the bid, turn or score-sheet timer runs out, if there is one. */
  deadline: number | null;
  /**
   * When the table moves on by itself after the revealed bids or a closed trick: epoch ms and
   * the pause's full length, to draw a countdown. Null otherwise.
   */
  autoAdvance?: { at: number; totalMs: number } | null;
  /** Server clock when this view was built, to correct clock drift. */
  now: number;
  game: PlayerView | null;
  log: LogEntry[];
}

export const ERROR_CODES = [
  'bad_message',
  'rate_limited',
  'not_joined',
  'room_full',
  'game_started',
  'name_taken',
  'bad_name',
  'bad_token',
  'not_host',
  'wrong_state',
  'not_enough_players',
  'too_many_players',
  'cannot_end_yet',
  'game_error',
] as const;
export type RoomErrorCode = (typeof ERROR_CODES)[number];

export type ServerMessage =
  | { type: 'welcome'; code: string; playerId: string; seatToken: string }
  | { type: 'room'; view: RoomView }
  | { type: 'error'; code: RoomErrorCode | string; message: string }
  | { type: 'kicked' }
  | { type: 'pong' };

export interface PublicRoomInfo {
  code: string;
  status: RoomStatus;
  playerCount: number;
  joinable: boolean;
}

export const createRoomBodySchema = z.object({ name: nameSchema });
export type CreateRoomResponse = { code: string; playerId: string; seatToken: string };

/** Parses a raw WebSocket frame. Returns null for anything malformed or oversized. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > MAX_MESSAGE_BYTES) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = clientMessageSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export const DEFAULT_CONFIG: RoomConfig = {
  modules: [],
  bidTimer: null,
  turnTimer: null,
  rounds: 10,
  bots: 0,
};
