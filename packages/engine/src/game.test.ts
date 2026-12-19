import { describe, expect, it } from 'vitest';
import { buildDeck } from './cards';
import { applyAction, createGame, legalFor } from './game';
import { seededRandom } from './random';
import { makePlayers, must, nextStep } from './test-helpers';

const random = seededRandom(7);

describe('buildDeck', () => {
  it('has 70 base cards, all with different ids', () => {
    const deck = buildDeck();
    expect(deck).toHaveLength(70);
    expect(new Set(deck.map((c) => c.id)).size).toBe(70);
  });

  it('adds 2 cards per module', () => {
    expect(buildDeck(['kraken_whale'])).toHaveLength(72);
    expect(buildDeck(['loot'])).toHaveLength(72);
    expect(buildDeck(['kraken_whale', 'loot'])).toHaveLength(74);
  });
});

describe('createGame', () => {
  it('rejects fewer than 3 or more than 8 players', () => {
    expect(() => createGame(makePlayers(2), {}, random)).toThrow(RangeError);
    expect(() => createGame(makePlayers(9), {}, random)).toThrow(RangeError);
  });

  it('deals one card to each player in round 1 and keeps the rest back', () => {
    const state = createGame(makePlayers(4), {}, seededRandom(1));
    expect(state.phase).toBe('bidding');
    expect(state.round).toBe(1);
    expect(state.cardsInRound).toBe(1);
    for (const p of state.players) expect(state.hands[p.id]).toHaveLength(1);
    expect(state.leftover).toHaveLength(66);
  });

  it('is reproducible with the same seed', () => {
    const a = createGame(makePlayers(5), {}, seededRandom(99));
    const b = createGame(makePlayers(5), {}, seededRandom(99));
    expect(a).toEqual(b);
  });

  it('the player to the left of the dealer opens', () => {
    const state = createGame(makePlayers(5), {}, seededRandom(3));
    expect(state.leaderIndex).toBe((state.dealerIndex + 1) % 5);
    expect(state.turnIndex).toBe(state.leaderIndex);
  });
});

describe('bidding', () => {
  const start = () => createGame(makePlayers(3), {}, seededRandom(5));

  it('reveals the bids once everybody has bid', () => {
    let state = start();
    state = must(state, { type: 'bid', playerId: 'p1', amount: 1 }, random);
    state = must(state, { type: 'bid', playerId: 'p2', amount: 0 }, random);
    expect(state.phase).toBe('bidding');
    state = must(state, { type: 'bid', playerId: 'p3', amount: 1 }, random);
    expect(state.phase).toBe('bids_revealed');
  });

  it('rejects out of range, repeated and badly timed bids', () => {
    const state = start();
    const bad = (amount: number) =>
      applyAction(state, { type: 'bid', playerId: 'p1', amount }, random);
    expect(bad(2)).toMatchObject({ ok: false, error: { code: 'invalid_bid' } });
    expect(bad(-1)).toMatchObject({ ok: false, error: { code: 'invalid_bid' } });
    expect(bad(0.5)).toMatchObject({ ok: false, error: { code: 'invalid_bid' } });
    const once = must(state, { type: 'bid', playerId: 'p1', amount: 1 }, random);
    expect(applyAction(once, { type: 'bid', playerId: 'p1', amount: 0 }, random)).toMatchObject({
      ok: false,
      error: { code: 'already_bid' },
    });
    expect(
      applyAction(state, { type: 'play_card', playerId: 'p1', cardId: 'x' }, random),
    ).toMatchObject({ ok: false, error: { code: 'wrong_phase' } });
  });

  it('does not mutate the previous state', () => {
    const state = start();
    const snapshot = structuredClone(state);
    must(state, { type: 'bid', playerId: 'p1', amount: 1 }, random);
    expect(state).toEqual(snapshot);
  });
});

describe('playing', () => {
  function toPlaying() {
    let state = createGame(makePlayers(3), {}, seededRandom(11));
    for (const p of state.players)
      state = must(state, { type: 'bid', playerId: p.id, amount: 0 }, random);
    return must(state, { type: 'advance' }, random);
  }

  it('only the player in turn can play, and only a card they hold', () => {
    const state = toPlaying();
    const turn = state.players[state.turnIndex]?.id as string;
    const other = state.players.find((p) => p.id !== turn)?.id as string;
    const card = state.hands[turn]?.[0]?.id as string;
    expect(
      applyAction(state, { type: 'play_card', playerId: other, cardId: card }, random),
    ).toMatchObject({ ok: false, error: { code: 'not_your_turn' } });
    expect(
      applyAction(state, { type: 'play_card', playerId: turn, cardId: 'parrot-99' }, random),
    ).toMatchObject({ ok: false, error: { code: 'card_not_in_hand' } });
  });

  it('asks for the Tigress choice', () => {
    const state = toPlaying();
    const turn = state.players[state.turnIndex]?.id as string;
    state.hands[turn] = [{ id: 'tigress', kind: 'tigress' }];
    expect(legalFor(state, turn)).toEqual(['tigress']);
    expect(
      applyAction(state, { type: 'play_card', playerId: turn, cardId: 'tigress' }, random),
    ).toMatchObject({ ok: false, error: { code: 'tigress_choice_required' } });
    const played = must(
      state,
      { type: 'play_card', playerId: turn, cardId: 'tigress', tigressAs: 'escape' },
      random,
    );
    expect(played.trick[0]).toMatchObject({ playerId: turn, tigressAs: 'escape' });
  });

  it('rejects an illegal card', () => {
    const state = toPlaying();
    const [first, second] = [
      state.players[state.turnIndex],
      state.players[(state.turnIndex + 1) % 3],
    ];
    state.hands[first?.id as string] = [{ id: 'parrot-5', kind: 'suit', suit: 'parrot', rank: 5 }];
    state.hands[second?.id as string] = [
      { id: 'parrot-3', kind: 'suit', suit: 'parrot', rank: 3 },
      { id: 'chest-9', kind: 'suit', suit: 'chest', rank: 9 },
    ];
    const afterFirst = must(
      state,
      { type: 'play_card', playerId: first?.id as string, cardId: 'parrot-5' },
      random,
    );
    expect(
      applyAction(
        afterFirst,
        { type: 'play_card', playerId: second?.id as string, cardId: 'chest-9' },
        random,
      ),
    ).toMatchObject({ ok: false, error: { code: 'illegal_card' } });
  });
});

describe('a full round', () => {
  it('scores the round, then waits for the humans before dealing the next one', () => {
    const rnd = seededRandom(21);
    let state = createGame(makePlayers(3, 1), {}, rnd);
    while (state.phase !== 'round_scored') state = must(state, nextStep(state, rnd), rnd);

    expect(state.history).toHaveLength(1);
    const row = state.history[0]?.rows[0];
    expect(row?.total).toBe(state.scores[row?.playerId as string]);

    state = must(state, { type: 'ack_round', playerId: 'p1' }, rnd);
    expect(state.phase).toBe('round_scored');
    state = must(state, { type: 'ack_round', playerId: 'p2' }, rnd);
    expect(state.phase).toBe('bidding');
    expect(state.round).toBe(2);
    expect(state.cardsInRound).toBe(2);
    // Dealer rotates to the left.
    expect(state.leaderIndex).toBe((state.dealerIndex + 1) % 3);
  });

  it('ends the game after the last round with the highest score as winner', () => {
    const rnd = seededRandom(31);
    let state = createGame(makePlayers(4), { rounds: 3 }, rnd);
    while (state.phase !== 'game_over') state = must(state, nextStep(state, rnd), rnd);
    expect(state.history).toHaveLength(3);
    const best = Math.max(...Object.values(state.scores));
    expect(state.winners.length).toBeGreaterThan(0);
    for (const id of state.winners) expect(state.scores[id]).toBe(best);
    expect(applyAction(state, { type: 'advance' }, rnd)).toMatchObject({
      ok: false,
      error: { code: 'game_over' },
    });
  });
});

describe('Loot alliance', () => {
  /** One-card round: p1 opens with a Loot, p2 wins with a Parrot, p3 escapes. */
  function playLootRound(bids: { p1: number; p2: number }) {
    const rnd = seededRandom(41);
    let state = createGame(makePlayers(3), { modules: ['loot'] }, rnd);
    state.dealerIndex = 2;
    state.leaderIndex = 0;
    state.turnIndex = 0;
    state.hands = {
      p1: [{ id: 'loot-1', kind: 'loot' }],
      p2: [{ id: 'parrot-4', kind: 'suit', suit: 'parrot', rank: 4 }],
      p3: [{ id: 'escape-1', kind: 'escape' }],
    };
    state = must(state, { type: 'bid', playerId: 'p1', amount: bids.p1 }, rnd);
    state = must(state, { type: 'bid', playerId: 'p2', amount: bids.p2 }, rnd);
    state = must(state, { type: 'bid', playerId: 'p3', amount: 0 }, rnd);
    state = must(state, { type: 'advance' }, rnd);
    state = must(state, { type: 'play_card', playerId: 'p1', cardId: 'loot-1' }, rnd);
    state = must(state, { type: 'play_card', playerId: 'p2', cardId: 'parrot-4' }, rnd);
    state = must(state, { type: 'play_card', playerId: 'p3', cardId: 'escape-1' }, rnd);
    expect(state.alliances).toEqual([{ lootPlayerId: 'p1', winnerId: 'p2' }]);
    state = must(state, { type: 'advance' }, rnd);
    return (id: string) => state.history[0]?.rows.find((r) => r.playerId === id);
  }

  it('pays +20 to both partners when both meet their bid, also with a zero bid', () => {
    const row = playLootRound({ p1: 0, p2: 1 });
    expect(row('p2')).toMatchObject({ allianceBonus: 20, delta: 40 });
    expect(row('p1')).toMatchObject({ allianceBonus: 20, delta: 30 });
    expect(row('p3')).toMatchObject({ allianceBonus: 0, delta: 10 });
  });

  it('pays nobody when either partner misses the bid', () => {
    const winnerMissed = playLootRound({ p1: 0, p2: 0 });
    expect(winnerMissed('p1')).toMatchObject({ allianceBonus: 0, delta: 10 });
    expect(winnerMissed('p2')).toMatchObject({ allianceBonus: 0, delta: -10 });
    const lootMissed = playLootRound({ p1: 1, p2: 1 });
    expect(lootMissed('p1')).toMatchObject({ allianceBonus: 0, delta: -10 });
    expect(lootMissed('p2')).toMatchObject({ allianceBonus: 0, delta: 20 });
  });
});
