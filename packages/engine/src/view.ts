import { legalFor } from './game';
import type {
  Card,
  ClosedTrick,
  GameState,
  ModuleId,
  PendingPower,
  Phase,
  PlayerId,
  RoundResult,
  TrickPlay,
} from './types';

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  bot: boolean;
  cardsInHand: number;
  hasBid: boolean;
  /** Your own bid, or everybody's once the bids are revealed. */
  bid: number | null;
  tricksWon: number;
  score: number;
}

/** What one player is allowed to know. Never other hands, the leftover deck or hidden bids. */
export interface PlayerView {
  me: PlayerId;
  phase: Phase;
  modules: ModuleId[];
  round: number;
  rounds: number;
  cardsInRound: number;
  trickNumber: number;
  dealerId: PlayerId;
  leaderId: PlayerId;
  /** Whose turn it is; null outside `playing`. */
  turnId: PlayerId | null;
  players: PublicPlayer[];
  hand: Card[];
  /** Ids of the cards you can play now; empty unless it is your turn. */
  legalCardIds: string[];
  /** The pirate power being resolved, public to everybody. */
  pendingPower: PendingPower | null;
  /** The cards Juanita Jade showed you this round, if any. Only for you. */
  seenCards: Card[] | null;
  /** Your Rascal side bet this round (0 if none). */
  wager: number;
  trick: TrickPlay[];
  lastTrick: ClosedTrick | null;
  closedTricks: ClosedTrick[];
  history: RoundResult[];
  ackedBy: PlayerId[];
  winners: PlayerId[];
}

export function viewFor(state: GameState, playerId: PlayerId): PlayerView {
  const revealed = state.phase !== 'bidding';
  const dealer = state.players[state.dealerIndex];
  const leader = state.players[state.leaderIndex];
  return {
    me: playerId,
    phase: state.phase,
    modules: [...state.modules],
    round: state.round,
    rounds: state.rounds,
    cardsInRound: state.cardsInRound,
    trickNumber: state.trickNumber,
    dealerId: dealer?.id ?? '',
    leaderId: leader?.id ?? '',
    turnId: state.phase === 'playing' ? (state.players[state.turnIndex]?.id ?? null) : null,
    players: state.players.map((p) => {
      const bid = state.bids[p.id] ?? null;
      return {
        id: p.id,
        name: p.name,
        bot: p.bot,
        cardsInHand: state.hands[p.id]?.length ?? 0,
        hasBid: bid !== null,
        bid: revealed || p.id === playerId ? bid : null,
        tricksWon: state.tricksWon[p.id] ?? 0,
        score: state.scores[p.id] ?? 0,
      };
    }),
    hand: structuredClone(state.hands[playerId] ?? []),
    legalCardIds: legalFor(state, playerId),
    pendingPower: state.pendingPower ? { ...state.pendingPower } : null,
    seenCards: state.peeked[playerId] ? structuredClone(state.peeked[playerId]) : null,
    wager: state.wagers[playerId] ?? 0,
    trick: structuredClone(state.trick),
    lastTrick: structuredClone(state.lastTrick),
    closedTricks: structuredClone(state.closedTricks),
    history: structuredClone(state.history),
    ackedBy: [...state.ackedBy],
    winners: [...state.winners],
  };
}
