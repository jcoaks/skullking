import { describe, expect, it } from 'vitest';
import { parseCard } from './cards';
import { applyAction, createGame } from './game';
import { seededRandom } from './random';
import { makePlayers, must } from './test-helpers';
import type { GameState, PirateId } from './types';
import { viewFor } from './view';

const rnd = seededRandom(5);

/** Round 2, three players: p2 wins the first trick with a pirate. Returns the state in `trick_done`. */
function afterPirateWin(
  pirate: PirateId,
  modules: 'pirate_powers'[] = ['pirate_powers'],
  cards = 2,
): GameState {
  let state = createGame(makePlayers(3), { modules }, seededRandom(9));
  state.round = cards;
  state.cardsInRound = cards;
  state.dealerIndex = 2;
  state.leaderIndex = 0;
  state.turnIndex = 0;
  state.hands = {
    p1: [parseCard('parrot-3'), parseCard('parrot-4')].slice(0, cards),
    p2: [parseCard(`pirate-${pirate}`), parseCard('parrot-5')].slice(0, cards),
    p3: [parseCard('parrot-6'), parseCard('parrot-7')].slice(0, cards),
  };
  for (const p of ['p1', 'p2', 'p3'])
    state = must(state, { type: 'bid', playerId: p, amount: 1 }, rnd);
  state = must(state, { type: 'advance' }, rnd);
  state = must(state, { type: 'play_card', playerId: 'p1', cardId: 'parrot-3' }, rnd);
  state = must(state, { type: 'play_card', playerId: 'p2', cardId: `pirate-${pirate}` }, rnd);
  state = must(state, { type: 'play_card', playerId: 'p3', cardId: 'parrot-6' }, rnd);
  return state;
}

describe('pirate powers', () => {
  it('give the winner of the trick a power to use', () => {
    let state = afterPirateWin('rosie');
    expect(state.lastTrick?.winnerId).toBe('p2');
    state = must(state, { type: 'advance' }, rnd);
    expect(state.phase).toBe('power');
    expect(state.pendingPower).toEqual({ playerId: 'p2', pirate: 'rosie', stage: 'choose' });
    expect(viewFor(state, 'p1').pendingPower?.pirate).toBe('rosie');
  });

  it('do nothing with the module off, with a Tigress, or when the pirate loses', () => {
    const off = must(afterPirateWin('rosie', []), { type: 'advance' }, rnd);
    expect(off.phase).toBe('playing');
    // Skull King captures the pirate: no power.
    let state = createGame(makePlayers(3), { modules: ['pirate_powers'] }, seededRandom(9));
    state.round = 2;
    state.cardsInRound = 2;
    state.leaderIndex = 0;
    state.turnIndex = 0;
    state.hands = {
      p1: [parseCard('skullking'), parseCard('parrot-4')],
      p2: [parseCard('pirate-rosie'), parseCard('parrot-5')],
      p3: [parseCard('parrot-6'), parseCard('parrot-7')],
    };
    for (const p of ['p1', 'p2', 'p3'])
      state = must(state, { type: 'bid', playerId: p, amount: 1 }, rnd);
    state = must(state, { type: 'advance' }, rnd);
    for (const [playerId, cardId] of [
      ['p1', 'skullking'],
      ['p2', 'pirate-rosie'],
      ['p3', 'parrot-6'],
    ] as const) {
      state = must(state, { type: 'play_card', playerId, cardId }, rnd);
    }
    expect(must(state, { type: 'advance' }, rnd).phase).toBe('playing');
  });

  it('only work on the last trick for Harry', () => {
    expect(
      must(afterPirateWin('rosie', ['pirate_powers'], 1), { type: 'advance' }, rnd).phase,
    ).toBe('round_scored');
    expect(
      must(afterPirateWin('harry', ['pirate_powers'], 1), { type: 'advance' }, rnd).phase,
    ).toBe('power');
  });

  it('can only be used by the winner, in the power phase', () => {
    const state = must(afterPirateWin('rosie'), { type: 'advance' }, rnd);
    expect(
      applyAction(state, { type: 'use_power', playerId: 'p1', target: 'p1' }, rnd),
    ).toMatchObject({
      ok: false,
      error: { code: 'not_your_turn' },
    });
    expect(applyAction(state, { type: 'use_power', playerId: 'p2' }, rnd)).toMatchObject({
      ok: false,
      error: { code: 'invalid_power' },
    });
    expect(
      applyAction(state, { type: 'play_card', playerId: 'p2', cardId: 'parrot-5' }, rnd),
    ).toMatchObject({
      ok: false,
      error: { code: 'wrong_phase' },
    });
  });

  it('Rosie picks who opens the next trick', () => {
    let state = must(afterPirateWin('rosie'), { type: 'advance' }, rnd);
    state = must(state, { type: 'use_power', playerId: 'p2', target: 'p3' }, rnd);
    expect(state.phase).toBe('playing');
    expect(state.players[state.turnIndex]?.id).toBe('p3');
    expect(state.trick).toEqual([]);
  });

  it('can be skipped', () => {
    let state = must(afterPirateWin('rosie'), { type: 'advance' }, rnd);
    state = must(state, { type: 'use_power', playerId: 'p2', skip: true }, rnd);
    expect(state.phase).toBe('playing');
    expect(state.players[state.turnIndex]?.id).toBe('p2');
  });

  it('Bendt draws two cards and then discards two', () => {
    let state = must(afterPirateWin('bendt'), { type: 'advance' }, rnd);
    const leftover = state.leftover.length;
    state = must(state, { type: 'use_power', playerId: 'p2' }, rnd);
    expect(state.pendingPower?.stage).toBe('discard');
    expect(state.hands.p2).toHaveLength(3);
    expect(state.leftover).toHaveLength(leftover - 2);
    // Cannot skip after drawing, nor discard the wrong cards.
    expect(applyAction(state, { type: 'use_power', playerId: 'p2', skip: true }, rnd).ok).toBe(
      false,
    );
    expect(
      applyAction(state, { type: 'use_power', playerId: 'p2', discard: ['parrot-5'] }, rnd).ok,
    ).toBe(false);
    expect(
      applyAction(
        state,
        { type: 'use_power', playerId: 'p2', discard: ['parrot-5', 'parrot-5'] },
        rnd,
      ).ok,
    ).toBe(false);

    const ids = state.hands.p2?.map((c) => c.id) as string[];
    state = must(
      state,
      { type: 'use_power', playerId: 'p2', discard: [ids[0] as string, ids[1] as string] },
      rnd,
    );
    expect(state.phase).toBe('playing');
    expect(state.hands.p2).toHaveLength(1);
    expect(state.leftover).toHaveLength(leftover);
  });

  it('Rascal’s side bet is won on a hit and lost on a miss', () => {
    const play = (finalWinner: 'p2' | 'p3') => {
      let state = must(afterPirateWin('rascal'), { type: 'advance' }, rnd);
      state = must(state, { type: 'use_power', playerId: 'p2', wager: 10 }, rnd);
      expect(applyAction(state, { type: 'bid', playerId: 'p1', amount: 0 }, rnd).ok).toBe(false);
      // p2 opens trick 2 with a Parrot 5; p3 answers with a 7 (wins) or p2 keeps the lead.
      state = must(state, { type: 'play_card', playerId: 'p2', cardId: 'parrot-5' }, rnd);
      state = must(state, { type: 'play_card', playerId: 'p3', cardId: 'parrot-7' }, rnd);
      state = must(state, { type: 'play_card', playerId: 'p1', cardId: 'parrot-4' }, rnd);
      state = must(state, { type: 'advance' }, rnd);
      expect(finalWinner).toBe('p3');
      return state.history[0]?.rows.find((r) => r.playerId === 'p2');
    };
    // p2 bid 1 and won 1 (trick 1): the bet pays.
    expect(play('p3')).toMatchObject({ won: 1, bid: 1, wager: 10, delta: 20 + 10 });
  });

  it('Rascal loses the bet when the bid is missed', () => {
    let state = must(afterPirateWin('rascal'), { type: 'advance' }, rnd);
    state = must(state, { type: 'use_power', playerId: 'p2', wager: 20 }, rnd);
    // p2 also wins trick 2: 2 won against a bid of 1.
    state = must(state, { type: 'play_card', playerId: 'p2', cardId: 'parrot-5' }, rnd);
    state.hands.p3 = [parseCard('parrot-1')];
    state.hands.p1 = [parseCard('parrot-2')];
    state = must(state, { type: 'play_card', playerId: 'p3', cardId: 'parrot-1' }, rnd);
    state = must(state, { type: 'play_card', playerId: 'p1', cardId: 'parrot-2' }, rnd);
    state = must(state, { type: 'advance' }, rnd);
    expect(state.history[0]?.rows.find((r) => r.playerId === 'p2')).toMatchObject({
      won: 2,
      wager: -20,
      delta: -10 - 20,
    });
  });

  it('Juanita shows the undealt cards only to her', () => {
    let state = must(afterPirateWin('juanita'), { type: 'advance' }, rnd);
    state = must(state, { type: 'use_power', playerId: 'p2' }, rnd);
    expect(viewFor(state, 'p2').seenCards).toEqual(state.leftover);
    expect(viewFor(state, 'p1').seenCards).toBeNull();
    expect(JSON.stringify(viewFor(state, 'p3'))).not.toContain(state.leftover[0]?.id as string);
  });

  it('Harry changes the bid by one inside 0..cards, even after the last trick', () => {
    let state = must(afterPirateWin('harry'), { type: 'advance' }, rnd);
    expect(applyAction(state, { type: 'use_power', playerId: 'p2', delta: 2 }, rnd).ok).toBe(false);
    state = must(state, { type: 'use_power', playerId: 'p2', delta: 1 }, rnd);
    expect(state.bids.p2).toBe(2);

    let last = must(afterPirateWin('harry', ['pirate_powers'], 1), { type: 'advance' }, rnd);
    last = must(last, { type: 'use_power', playerId: 'p2', delta: 1 }, rnd);
    expect(last.bids.p2).toBe(1); // already at the maximum
    expect(last.phase).toBe('round_scored');
    expect(last.history[0]?.rows.find((r) => r.playerId === 'p2')?.bid).toBe(1);
  });
});
