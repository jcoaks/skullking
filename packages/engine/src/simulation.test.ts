import { describe, expect, it } from 'vitest';
import { cardsInRound } from './cards';
import { applyAction, createGame, legalFor } from './game';
import { seededRandom } from './random';
import { makePlayers, must, nextStep } from './test-helpers';
import type { GameState, ModuleId } from './types';
import { viewFor } from './view';

const MODULE_SETS: ModuleId[][] = [
  [],
  ['kraken_whale'],
  ['loot'],
  ['kraken_whale', 'loot', 'pirate_powers'],
  ['pirate_powers'],
];
const GAMES_PER_CASE = 12;

function checkInvariants(state: GameState): void {
  const n = state.players.length;
  // Cards: hands + leftover + trick + closed tricks never exceed the deck.
  const inHands = state.players.reduce((sum, p) => sum + (state.hands[p.id]?.length ?? 0), 0);
  const inClosed = state.closedTricks.reduce((sum, t) => sum + t.plays.length, 0);
  const inTrick = state.phase === 'playing' ? state.trick.length : 0;
  expect(inHands + state.leftover.length + inClosed + inTrick).toBe(state.deckSize);
  expect(state.cardsInRound * n).toBeLessThanOrEqual(state.deckSize);

  const won = state.players.reduce((sum, p) => sum + (state.tricksWon[p.id] ?? 0), 0);
  expect(won).toBeLessThanOrEqual(state.cardsInRound);
  if (!state.modules.includes('kraken_whale')) {
    expect(won).toBe(state.closedTricks.length);
  }
  for (const t of state.closedTricks) {
    expect(t.plays).toHaveLength(n);
    expect(t.destroyed).toBe(t.winnerId === null);
  }

  if (state.phase === 'playing') {
    const turn = state.players[state.turnIndex]?.id as string;
    expect(legalFor(state, turn).length).toBeGreaterThan(0);
  }
}

function playGame(playerCount: number, modules: ModuleId[], seed: number): GameState {
  const rnd = seededRandom(seed);
  let state = createGame(makePlayers(playerCount), { modules }, rnd);
  const deckSize = state.deckSize;
  let guard = 0;
  while (state.phase !== 'game_over') {
    expect(guard++).toBeLessThan(20000);
    expect(state.cardsInRound).toBe(cardsInRound(playerCount, state.round, deckSize));
    state = must(state, nextStep(state, rnd), rnd);
    checkInvariants(state);
    // Every view must be safe to build, from any seat.
    if (state.phase === 'round_scored') viewFor(state, 'p1');
  }
  return state;
}

describe('simulation', () => {
  for (let players = 3; players <= 8; players++) {
    for (const modules of MODULE_SETS) {
      it(`${players} jugadores, módulos [${modules.join(', ') || 'ninguno'}]`, () => {
        for (let g = 0; g < GAMES_PER_CASE; g++) {
          const state = playGame(players, modules, players * 1000 + g);
          expect(state.history).toHaveLength(10);

          // Total score = sum of the round deltas.
          for (const p of state.players) {
            const sum = state.history.reduce(
              (acc, r) => acc + (r.rows.find((row) => row.playerId === p.id)?.delta ?? 0),
              0,
            );
            expect(state.scores[p.id]).toBe(sum);
          }
          const best = Math.max(...Object.values(state.scores));
          expect(state.winners.every((id) => state.scores[id] === best)).toBe(true);
        }
      });
    }
  }

  it('nobody can play out of turn at any point of a game', () => {
    const rnd = seededRandom(77);
    let state = createGame(makePlayers(5), {}, rnd);
    while (state.phase !== 'game_over') {
      if (state.phase === 'playing') {
        const turn = state.players[state.turnIndex]?.id;
        const other = state.players.find((p) => p.id !== turn)?.id as string;
        const cardId = state.hands[other]?.[0]?.id as string;
        expect(
          applyAction(state, { type: 'play_card', playerId: other, cardId }, rnd),
        ).toMatchObject({ ok: false });
      }
      state = must(state, nextStep(state, rnd), rnd);
    }
  });
});
