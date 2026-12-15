import raw from '../../../config/skullking-rules.json';
import type { PirateId, SuitId } from './types';

export const rules = raw;

export const MIN_SEATS: number = raw.players.minSeats;
export const MAX_SEATS: number = raw.players.maxSeats;
export const DEFAULT_ROUNDS: number = raw.rounds.count;

export const SUIT_IDS = raw.deck.suits.map((s) => s.id) as SuitId[];
export const PIRATE_IDS = raw.deck.specials.find((s) => s.id === 'pirate')
  ?.individuals as PirateId[];

const [LOW_RANK = 1, HIGH_RANK = 14] = raw.deck.suits[0]?.ranks ?? [];

export { HIGH_RANK, LOW_RANK };

/** Bonus points for a 14 inside the winner's trick. */
export const HIGH_BONUS: Record<SuitId, number> = {
  parrot: 10,
  chest: 10,
  map: 10,
  jolly: 20,
};

export const CAPTURE_BONUS = {
  pirateCapturesMermaid: 20,
  skullKingCapturesPirate: 30,
  mermaidCapturesSkullKing: 40,
  lootAlliance: 20,
} as const;
