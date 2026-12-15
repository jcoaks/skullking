import { buildDeck, cardsInRound, sortHand } from './cards';
import { type Random, randomInt, shuffle } from './random';
import { CAPTURE_BONUS, DEFAULT_ROUNDS, MAX_SEATS, MIN_SEATS } from './rules';
import { scoreRound } from './scoring';
import { legalCards, resolveTrick } from './trick';
import {
  type Action,
  type ClosedTrick,
  fail,
  type GameOptions,
  type GameState,
  ok,
  type PendingPower,
  type Player,
  type PlayerId,
  type Result,
  type RoundRow,
} from './types';

/** Creates a game and deals round 1. The first dealer is random; the one to their left opens. */
export function createGame(
  players: readonly Player[],
  options: GameOptions,
  random: Random,
): GameState {
  if (players.length < MIN_SEATS || players.length > MAX_SEATS) {
    throw new RangeError(`La partida admite de ${MIN_SEATS} a ${MAX_SEATS} jugadores`);
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new RangeError('Los jugadores necesitan ids distintos');
  }
  const modules = [...(options.modules ?? [])];
  const rounds = options.rounds ?? DEFAULT_ROUNDS;
  if (!Number.isInteger(rounds) || rounds < 1) throw new RangeError('Número de rondas inválido');

  const zero = (): Record<PlayerId, number> =>
    Object.fromEntries(players.map((p) => [p.id, 0])) as Record<PlayerId, number>;

  const state: GameState = {
    players: players.map((p) => ({ ...p })),
    rounds,
    modules,
    deckSize: buildDeck(modules).length,
    phase: 'bidding',
    round: 0,
    cardsInRound: 0,
    dealerIndex: randomInt(random, players.length),
    leaderIndex: 0,
    turnIndex: 0,
    trickNumber: 0,
    hands: {},
    leftover: [],
    bids: {},
    tricksWon: zero(),
    roundBonus: zero(),
    alliances: [],
    wagers: zero(),
    peeked: {},
    pendingPower: null,
    trick: [],
    lastTrick: null,
    closedTricks: [],
    scores: zero(),
    history: [],
    ackedBy: [],
    winners: [],
  };
  dealRound(state, 1, random);
  return state;
}

/** Shuffles the whole deck and deals `round`. Mutates `state` (callers hold a private copy). */
function dealRound(state: GameState, round: number, random: Random): void {
  const n = state.players.length;
  const deck = shuffle(buildDeck(state.modules), random);
  const count = cardsInRound(n, round, state.deckSize);

  state.round = round;
  state.cardsInRound = count;
  if (round > 1) state.dealerIndex = (state.dealerIndex + 1) % n;
  state.leaderIndex = (state.dealerIndex + 1) % n;
  state.turnIndex = state.leaderIndex;
  state.trickNumber = 1;
  state.hands = {};
  state.players.forEach((p, i) => {
    state.hands[p.id] = sortHand(deck.slice(i * count, (i + 1) * count));
  });
  state.leftover = deck.slice(n * count);
  state.bids = Object.fromEntries(state.players.map((p) => [p.id, null]));
  state.tricksWon = Object.fromEntries(state.players.map((p) => [p.id, 0]));
  state.roundBonus = Object.fromEntries(state.players.map((p) => [p.id, 0]));
  state.alliances = [];
  state.wagers = Object.fromEntries(state.players.map((p) => [p.id, 0]));
  state.peeked = {};
  state.pendingPower = null;
  state.trick = [];
  state.lastTrick = null;
  state.closedTricks = [];
  state.ackedBy = [];
  state.phase = 'bidding';
}

export function playerById(state: GameState, id: PlayerId): Player | undefined {
  return state.players.find((p) => p.id === id);
}

export function turnPlayer(state: GameState): Player {
  return state.players[state.turnIndex] as Player;
}

/** Cards the player may play right now (empty when it is not their turn). */
export function legalFor(state: GameState, playerId: PlayerId): string[] {
  if (state.phase !== 'playing' || turnPlayer(state).id !== playerId) return [];
  return legalCards(state.hands[playerId] ?? [], state.trick).map((c) => c.id);
}

/**
 * Applies one action. Pure: returns a new state and never mutates the input.
 * `random` is only used when a new round is dealt.
 */
export function applyAction(state: GameState, action: Action, random: Random): Result<GameState> {
  if (state.phase === 'game_over') return fail('game_over', 'La partida ha terminado');
  if (action.type !== 'advance' && !playerById(state, action.playerId)) {
    return fail('unknown_player', 'Jugador desconocido');
  }

  const next = structuredClone(state);
  switch (action.type) {
    case 'bid':
      return bid(next, action.playerId, action.amount);
    case 'play_card':
      return playCard(next, action.playerId, action.cardId, action.tigressAs);
    case 'ack_round':
      return ackRound(next, action.playerId, random);
    case 'use_power':
      return usePower(next, action);
    case 'advance':
      return advance(next, random);
  }
}

function bid(state: GameState, playerId: PlayerId, amount: number): Result<GameState> {
  if (state.phase !== 'bidding') return fail('wrong_phase', 'No es momento de apostar');
  if (state.bids[playerId] !== null) return fail('already_bid', 'Ya has apostado');
  if (!Number.isInteger(amount) || amount < 0 || amount > state.cardsInRound) {
    return fail('invalid_bid', `La apuesta va de 0 a ${state.cardsInRound}`);
  }
  state.bids[playerId] = amount;
  if (state.players.every((p) => state.bids[p.id] !== null)) state.phase = 'bids_revealed';
  return ok(state);
}

function playCard(
  state: GameState,
  playerId: PlayerId,
  cardId: string,
  tigressAs: 'pirate' | 'escape' | undefined,
): Result<GameState> {
  if (state.phase !== 'playing') return fail('wrong_phase', 'No es momento de jugar una carta');
  if (turnPlayer(state).id !== playerId) return fail('not_your_turn', 'No es tu turno');

  const hand = state.hands[playerId] ?? [];
  const card = hand.find((c) => c.id === cardId);
  if (!card) return fail('card_not_in_hand', 'Esa carta no está en tu mano');
  if (!legalCards(hand, state.trick).some((c) => c.id === cardId)) {
    return fail('illegal_card', 'No puedes jugar esa carta ahora');
  }
  if (card.kind === 'tigress' && tigressAs !== 'pirate' && tigressAs !== 'escape') {
    return fail('tigress_choice_required', 'Elige si la Tigresa es Pirata o Huida');
  }

  state.hands[playerId] = hand.filter((c) => c.id !== cardId);
  state.trick.push(card.kind === 'tigress' ? { playerId, card, tigressAs } : { playerId, card });

  if (state.trick.length < state.players.length) {
    state.turnIndex = (state.turnIndex + 1) % state.players.length;
    return ok(state);
  }
  closeTrick(state);
  return ok(state);
}

/** The last card of a trick was played: resolve it and record the result. */
function closeTrick(state: GameState): void {
  const resolution = resolveTrick(state.trick);
  const winner = resolution.winner === null ? null : state.trick[resolution.winner];

  if (winner) {
    state.tricksWon[winner.playerId] = (state.tricksWon[winner.playerId] ?? 0) + 1;
    state.roundBonus[winner.playerId] = (state.roundBonus[winner.playerId] ?? 0) + resolution.bonus;
    for (const alliance of resolution.alliances) {
      const loot = state.trick[alliance.loot];
      if (loot) state.alliances.push({ lootPlayerId: loot.playerId, winnerId: winner.playerId });
    }
  }
  const closed: ClosedTrick = {
    plays: state.trick,
    winnerId: winner?.playerId ?? null,
    destroyed: resolution.destroyed,
    bonus: resolution.bonus,
    bonusItems: resolution.bonusItems,
  };
  state.lastTrick = closed;
  state.closedTricks.push(closed);

  const nextLeaderId = (state.trick[resolution.nextLeader] as { playerId: PlayerId }).playerId;
  state.leaderIndex = state.players.findIndex((p) => p.id === nextLeaderId);
  state.turnIndex = state.leaderIndex;
  state.phase = 'trick_done';
}

function advance(state: GameState, random: Random): Result<GameState> {
  switch (state.phase) {
    case 'bids_revealed':
      state.phase = 'playing';
      return ok(state);
    case 'trick_done': {
      const power = pendingPowerFor(state);
      if (power) {
        state.pendingPower = power;
        state.phase = 'power';
        return ok(state);
      }
      afterTrick(state);
      return ok(state);
    }
    case 'round_scored':
      return ok(nextRound(state, random));
    default:
      return fail('wrong_phase', 'Nada que avanzar ahora');
  }
}

/** After a trick (and its power, if any): next trick, or score the round. */
function afterTrick(state: GameState): void {
  if (state.trickNumber >= state.cardsInRound) {
    scoreCurrentRound(state);
  } else {
    state.trickNumber += 1;
    state.trick = [];
    state.phase = 'playing';
  }
}

/** The power the winner of the last trick may use, if the module is on and the rules allow it. */
function pendingPowerFor(state: GameState): PendingPower | null {
  if (!state.modules.includes('pirate_powers')) return null;
  const trick = state.lastTrick;
  if (!trick || trick.destroyed || !trick.winnerId) return null;
  const winning = trick.plays.find((p) => p.playerId === trick.winnerId);
  // The Tigress played as a pirate has no individual power.
  if (winning?.card.kind !== 'pirate') return null;
  const pirate = winning.card.pirate;
  const lastTrick = state.trickNumber >= state.cardsInRound;
  if (lastTrick && pirate !== 'harry') return null;
  // Bendt and Juanita work on the undealt cards: a full deck leaves them nothing to use.
  if (pirate === 'bendt' && state.leftover.length < 2) return null;
  if (pirate === 'juanita' && state.leftover.length === 0) return null;
  return { playerId: trick.winnerId, pirate, stage: 'choose' };
}

type PowerAction = Extract<Action, { type: 'use_power' }>;

function usePower(state: GameState, action: PowerAction): Result<GameState> {
  const pending = state.pendingPower;
  if (state.phase !== 'power' || !pending)
    return fail('wrong_phase', 'No hay ningún poder que usar');
  if (pending.playerId !== action.playerId) return fail('not_your_turn', 'No es tu poder');

  const finish = (): Result<GameState> => {
    state.pendingPower = null;
    afterTrick(state);
    return ok(state);
  };
  const { playerId } = action;

  if (action.skip) {
    if (pending.stage === 'discard')
      return fail('invalid_power', 'Ya robaste: debes descartar 2 cartas');
    return finish();
  }

  switch (pending.pirate) {
    case 'rosie': {
      const index = state.players.findIndex((p) => p.id === action.target);
      if (index < 0) return fail('invalid_power', 'Elige a un jugador de la mesa');
      state.leaderIndex = index;
      state.turnIndex = index;
      return finish();
    }
    case 'bendt': {
      const hand = state.hands[playerId] ?? [];
      if (pending.stage === 'choose') {
        if (state.leftover.length < 2) return fail('invalid_power', 'No quedan cartas que robar');
        const drawn = state.leftover.splice(-2, 2);
        state.hands[playerId] = sortHand([...hand, ...drawn]);
        pending.stage = 'discard';
        return ok(state);
      }
      const discard = action.discard ?? [];
      if (
        discard.length !== 2 ||
        new Set(discard).size !== 2 ||
        !discard.every((id) => hand.some((c) => c.id === id))
      ) {
        return fail('invalid_power', 'Descarta exactamente 2 cartas de tu mano');
      }
      state.leftover.push(...hand.filter((c) => discard.includes(c.id)));
      state.hands[playerId] = hand.filter((c) => !discard.includes(c.id));
      return finish();
    }
    case 'rascal': {
      if (action.wager !== 0 && action.wager !== 10 && action.wager !== 20) {
        return fail('invalid_power', 'La apuesta lateral es de 0, 10 o 20 puntos');
      }
      state.wagers[playerId] = action.wager;
      return finish();
    }
    case 'juanita': {
      state.peeked[playerId] = structuredClone(state.leftover);
      return finish();
    }
    case 'harry': {
      if (action.delta !== -1 && action.delta !== 0 && action.delta !== 1) {
        return fail('invalid_power', 'Puedes cambiar tu apuesta en −1, 0 o +1');
      }
      const current = state.bids[playerId] ?? 0;
      state.bids[playerId] = Math.max(0, Math.min(state.cardsInRound, current + action.delta));
      return finish();
    }
  }
}

function ackRound(state: GameState, playerId: PlayerId, random: Random): Result<GameState> {
  if (state.phase !== 'round_scored') return fail('wrong_phase', 'No hay hoja de puntos que leer');
  if (!state.ackedBy.includes(playerId)) state.ackedBy.push(playerId);
  const waiting = state.players.filter((p) => !p.bot && !state.ackedBy.includes(p.id));
  if (waiting.length === 0) return ok(nextRound(state, random));
  return ok(state);
}

function nextRound(state: GameState, random: Random): GameState {
  if (state.round >= state.rounds) {
    finishGame(state);
    return state;
  }
  dealRound(state, state.round + 1, random);
  return state;
}

function finishGame(state: GameState): void {
  const best = Math.max(...state.players.map((p) => state.scores[p.id] ?? 0));
  state.winners = state.players.filter((p) => state.scores[p.id] === best).map((p) => p.id);
  state.phase = 'game_over';
}

function scoreCurrentRound(state: GameState): void {
  const met = (id: PlayerId) => state.bids[id] === state.tricksWon[id];
  const rows: RoundRow[] = state.players.map((p) => {
    const bidValue = state.bids[p.id] ?? 0;
    const won = state.tricksWon[p.id] ?? 0;
    const bonus = state.roundBonus[p.id] ?? 0;
    // A zero bid pays 10 × round and nothing else (plan.md, I-05): its alliance share is not paid,
    // so the row shows 0 instead of a bonus the player never got. The partner still collects.
    const allianceBonus =
      bidValue === 0
        ? 0
        : state.alliances
            .filter((a) => a.lootPlayerId === p.id || a.winnerId === p.id)
            .filter((a) => met(a.lootPlayerId) && met(a.winnerId)).length *
          CAPTURE_BONUS.lootAlliance;
    const wager = state.wagers[p.id] ?? 0;
    const signedWager = wager === 0 ? 0 : met(p.id) ? wager : -wager;
    const delta = scoreRound(state.round, bidValue, won, bonus + allianceBonus) + signedWager;
    state.scores[p.id] = (state.scores[p.id] ?? 0) + delta;
    return {
      playerId: p.id,
      bid: bidValue,
      won,
      bonus,
      allianceBonus,
      wager: signedWager,
      delta,
      total: state.scores[p.id] ?? 0,
    };
  });
  state.history.push({ round: state.round, rows });
  state.phase = 'round_scored';
}
