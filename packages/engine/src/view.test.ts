import { describe, expect, it } from 'vitest';
import { createGame } from './game';
import { seededRandom } from './random';
import { makePlayers, must } from './test-helpers';
import { viewFor } from './view';

describe('viewFor', () => {
  const rnd = seededRandom(13);

  it('shows your hand and nobody else’s', () => {
    const state = createGame(makePlayers(4), {}, rnd);
    const view = viewFor(state, 'p1');
    expect(view.hand).toEqual(state.hands.p1);
    const json = JSON.stringify(view);
    for (const id of ['p2', 'p3', 'p4']) {
      const card = state.hands[id]?.[0]?.id as string;
      expect(json).not.toContain(`"${card}"`);
    }
    expect(view.players.find((p) => p.id === 'p2')?.cardsInHand).toBe(1);
  });

  it('never includes the leftover deck', () => {
    const state = createGame(makePlayers(3), {}, rnd);
    expect(JSON.stringify(viewFor(state, 'p1'))).not.toContain('leftover');
  });

  it('hides other bids until they are revealed', () => {
    let state = createGame(makePlayers(3), {}, rnd);
    state = must(state, { type: 'bid', playerId: 'p2', amount: 1 }, rnd);
    let view = viewFor(state, 'p1');
    expect(view.players.find((p) => p.id === 'p2')).toMatchObject({ hasBid: true, bid: null });
    expect(viewFor(state, 'p2').players.find((p) => p.id === 'p2')?.bid).toBe(1);

    state = must(state, { type: 'bid', playerId: 'p1', amount: 0 }, rnd);
    state = must(state, { type: 'bid', playerId: 'p3', amount: 1 }, rnd);
    view = viewFor(state, 'p1');
    expect(view.players.map((p) => p.bid)).toEqual([0, 1, 1]);
  });

  it('gives legal cards only to the player in turn', () => {
    let state = createGame(makePlayers(3), {}, rnd);
    for (const p of state.players)
      state = must(state, { type: 'bid', playerId: p.id, amount: 0 }, rnd);
    state = must(state, { type: 'advance' }, rnd);
    const turn = state.players[state.turnIndex]?.id as string;
    expect(viewFor(state, turn).legalCardIds).toHaveLength(1);
    expect(viewFor(state, turn).turnId).toBe(turn);
    for (const p of state.players.filter((q) => q.id !== turn)) {
      expect(viewFor(state, p.id).legalCardIds).toEqual([]);
    }
  });
});
