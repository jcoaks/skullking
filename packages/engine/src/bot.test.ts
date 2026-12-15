import { describe, expect, it } from 'vitest';
import { chooseBotBid, chooseBotPlay } from './bot';
import { botEvents, botRemark } from './bot-talk';
import { applyAction, createGame, turnPlayer } from './game';
import { seededRandom } from './random';
import { makePlayers, must } from './test-helpers';
import type { GameState, PlayerId } from './types';
import { viewFor } from './view';

/** Plays a whole game. `smart` seats use the bot; the rest play random legal cards. */
function playGame(players: number, smart: (id: PlayerId) => boolean, seed: number): GameState {
  const rnd = seededRandom(seed);
  let state = createGame(makePlayers(players), {}, rnd);
  let guard = 0;
  while (state.phase !== 'game_over') {
    if (guard++ > 20000) throw new Error('la partida no termina');
    if (state.phase === 'bidding') {
      const p = state.players.find((q) => state.bids[q.id] === null) as { id: PlayerId };
      const view = viewFor(state, p.id);
      const amount = smart(p.id)
        ? chooseBotBid(view)
        : Math.floor(rnd() * (state.cardsInRound + 1));
      state = must(state, { type: 'bid', playerId: p.id, amount }, rnd);
    } else if (state.phase === 'playing') {
      const id = turnPlayer(state).id;
      const view = viewFor(state, id);
      const legal = view.legalCardIds;
      const move = smart(id)
        ? chooseBotPlay(view, rnd)
        : {
            cardId: legal[Math.floor(rnd() * legal.length)] as string,
            tigressAs: 'escape' as const,
          };
      state = must(state, { type: 'play_card', playerId: id, ...move }, rnd);
    } else {
      state = must(state, { type: 'advance' }, rnd);
    }
  }
  return state;
}

describe('bots', () => {
  it('bids inside the allowed range', () => {
    const rnd = seededRandom(3);
    for (let seed = 0; seed < 50; seed++) {
      const state = createGame(makePlayers(4), {}, seededRandom(seed));
      const bid = chooseBotBid(viewFor(state, 'p1'));
      expect(bid).toBeGreaterThanOrEqual(0);
      expect(bid).toBeLessThanOrEqual(state.cardsInRound);
    }
    expect(rnd()).toBeGreaterThanOrEqual(0);
  });

  it('only play legal cards and choose a Tigress side when needed', () => {
    for (let players = 3; players <= 8; players++) {
      const state = playGame(players, () => true, players);
      expect(state.history).toHaveLength(10);
    }
  });

  it('score better than random players over many games', () => {
    let smart = 0;
    let random = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const state = playGame(4, (id) => id === 'p1' || id === 'p2', seed);
      smart += (state.scores.p1 ?? 0) + (state.scores.p2 ?? 0);
      random += (state.scores.p3 ?? 0) + (state.scores.p4 ?? 0);
    }
    expect(smart).toBeGreaterThan(random);
  });

  it('lets a bot say something for events', () => {
    const rnd = seededRandom(9);
    let state = createGame(makePlayers(3, 3), {}, rnd);
    for (const p of state.players) {
      state = must(state, { type: 'bid', playerId: p.id, amount: 0 }, rnd);
    }
    const events = botEvents(state);
    expect(events.every((e) => e.type === 'bid_zero')).toBe(true);
    expect(events).toHaveLength(3);
    expect(botRemark({ type: 'bid_zero', playerId: 'p1' }, rnd).length).toBeGreaterThan(0);
    expect(applyAction(state, { type: 'advance' }, rnd).ok).toBe(true);
  });
});
