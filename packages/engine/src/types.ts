export type PlayerId = string;

export type SuitId = 'parrot' | 'chest' | 'map' | 'jolly';
export type PirateId = 'rosie' | 'bendt' | 'rascal' | 'juanita' | 'harry';
export type TigressChoice = 'pirate' | 'escape';
export type ModuleId = 'kraken_whale' | 'loot' | 'pirate_powers';

export interface SuitCard {
  id: string;
  kind: 'suit';
  suit: SuitId;
  rank: number;
}

export interface PirateCard {
  id: string;
  kind: 'pirate';
  pirate: PirateId;
}

export interface SpecialCard {
  id: string;
  kind: 'tigress' | 'skullking' | 'mermaid' | 'escape' | 'loot' | 'kraken' | 'whale';
}

export type Card = SuitCard | PirateCard | SpecialCard;
export type CardKind = Card['kind'];

/** What a card counts as inside a trick (the Tigress becomes a pirate or an escape). */
export type EffectiveKind = Exclude<CardKind, 'tigress'>;

/** A card as it sits in a trick. `tigressAs` is mandatory when the card is the Tigress. */
export interface TrickCard {
  card: Card;
  tigressAs?: TigressChoice;
}

export interface TrickPlay extends TrickCard {
  playerId: PlayerId;
}

export interface Alliance {
  /** Seat index (inside the trick) of the Loot card's owner, or a player id when stored in state. */
  loot: number;
  winner: number;
}

/** Where a trick's bonus points come from. They are paid only if the winner meets their bid. */
export type BonusItem =
  /** A 14 in the trick, whoever played it: +10 (+20 for the Jolly Roger 14). */
  | { type: 'high_card'; suit: SuitId; points: number }
  /** A Pirate (or Tigress as Pirate) wins: +20 per Mermaid in the trick. */
  | { type: 'pirate_captures_mermaid'; count: number; points: number }
  /** The Skull King wins: +30 per Pirate in the trick. */
  | { type: 'skullking_captures_pirate'; count: number; points: number }
  /** A Mermaid wins over the Skull King: +40. */
  | { type: 'mermaid_captures_skullking'; points: number };

export interface TrickResolution {
  /** Index into the trick's plays, or null when the trick is destroyed. */
  winner: number | null;
  /** Index into the trick's plays of whoever opens the next trick. */
  nextLeader: number;
  destroyed: boolean;
  /** Bonus points the winner earns if they meet their bid. */
  bonus: number;
  /** The same bonus, item by item. */
  bonusItems: BonusItem[];
  alliances: Alliance[];
}

export interface Player {
  id: PlayerId;
  name: string;
  bot: boolean;
}

export type Phase =
  'bidding' | 'bids_revealed' | 'playing' | 'trick_done' | 'power' | 'round_scored' | 'game_over';

/** A pirate power waiting for the winner of the trick. Bendt needs two steps (draw, then discard). */
export interface PendingPower {
  playerId: PlayerId;
  pirate: PirateId;
  stage: 'choose' | 'discard';
}

export interface GameOptions {
  /** Number of rounds, 10 by default. */
  rounds?: number;
  modules?: ModuleId[];
}

export interface ClosedTrick {
  plays: TrickPlay[];
  winnerId: PlayerId | null;
  destroyed: boolean;
  /** Bonus points the winner collects if they meet their bid. */
  bonus: number;
  /** Where that bonus comes from. Absent in tricks stored before it existed. */
  bonusItems?: BonusItem[];
}

export interface LootAlliance {
  lootPlayerId: PlayerId;
  winnerId: PlayerId;
}

export interface RoundRow {
  playerId: PlayerId;
  bid: number;
  won: number;
  /** Bonus points from the tricks won (14s, captures). Lost when the bid is missed. */
  bonus: number;
  /** Bonus from Loot alliances (both partners met their bid). */
  allianceBonus: number;
  /** Rascal's side bet, already signed: gained when the bid was met, lost otherwise. */
  wager: number;
  delta: number;
  total: number;
}

export interface RoundResult {
  round: number;
  rows: RoundRow[];
}

export interface GameState {
  players: Player[];
  rounds: number;
  modules: ModuleId[];
  deckSize: number;
  phase: Phase;
  /** 1-based number of the current round. */
  round: number;
  cardsInRound: number;
  dealerIndex: number;
  leaderIndex: number;
  turnIndex: number;
  trickNumber: number;
  hands: Record<PlayerId, Card[]>;
  /** Cards that were not dealt this round. Never leaves the server. */
  leftover: Card[];
  bids: Record<PlayerId, number | null>;
  tricksWon: Record<PlayerId, number>;
  roundBonus: Record<PlayerId, number>;
  alliances: LootAlliance[];
  /** Side bets of Bribón de Roatán this round (0, 10 or 20). */
  wagers: Record<PlayerId, number>;
  /** What Juanita Jade saw this round. Private to that player. */
  peeked: Record<PlayerId, Card[]>;
  pendingPower: PendingPower | null;
  trick: TrickPlay[];
  /** The trick that was just resolved (phase `trick_done`). */
  lastTrick: ClosedTrick | null;
  /** Tricks closed so far this round. */
  closedTricks: ClosedTrick[];
  scores: Record<PlayerId, number>;
  history: RoundResult[];
  ackedBy: PlayerId[];
  winners: PlayerId[];
}

export type Action =
  | { type: 'bid'; playerId: PlayerId; amount: number }
  | { type: 'play_card'; playerId: PlayerId; cardId: string; tigressAs?: TigressChoice }
  | { type: 'ack_round'; playerId: PlayerId }
  /** Pirate power of the trick winner. `skip` renounces it; the rest depends on the pirate. */
  | {
      type: 'use_power';
      playerId: PlayerId;
      skip?: boolean;
      /** Rosie: who opens the next trick. */
      target?: PlayerId;
      /** Bendt, second step: the two cards to discard. */
      discard?: string[];
      /** Rascal: 0, 10 or 20. */
      wager?: number;
      /** Harry: -1, 0 or +1. */
      delta?: number;
    }
  /** Timer-driven step (room alarm): reveal pause, trick pause, or forcing the next round. */
  | { type: 'advance' };

export type ErrorCode =
  | 'game_over'
  | 'unknown_player'
  | 'wrong_phase'
  | 'not_your_turn'
  | 'card_not_in_hand'
  | 'illegal_card'
  | 'tigress_choice_required'
  | 'invalid_bid'
  | 'already_bid'
  | 'invalid_power';

export interface GameError {
  code: ErrorCode;
  message: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: GameError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}
