import {
  chooseBotBid,
  chooseBotPlay,
  chooseBotPower,
  seededRandom,
  viewFor,
} from '@skullking/engine';
import { describe, expect, it } from 'vitest';
import {
  BOT_BID_MS,
  type Context,
  createRoom,
  FAST_TIMING,
  handleCommand,
  isExpired,
  joinRoom,
  nextAlarm,
  publicInfo,
  ROOM_TTL_MS,
  ROUND_ACK_MS,
  type RoomCommand,
  type RoomState,
  roomViewFor,
  setConnected,
  tick,
} from './room-core';

let counter = 0;
function makeCtx(now: number, seed = 1): Context {
  const random = seededRandom(seed);
  return {
    now,
    random,
    token: () => (++counter).toString(16).padStart(32, '0'),
  };
}

function room(hostName = 'Ana', now = 1000): RoomState {
  const created = createRoom('K7MQ4X', hostName, makeCtx(now));
  if (!created.ok) throw new Error(created.message);
  return created.state;
}

function join(
  state: RoomState,
  name: string,
  now = 1000,
): { state: RoomState; id: string; token: string } {
  const joined = joinRoom(state, { name }, makeCtx(now));
  if (!joined.ok) throw new Error(joined.message);
  return { state: joined.state, id: joined.seat.id, token: joined.seat.token };
}

function run(state: RoomState, playerId: string, command: RoomCommand, now: number) {
  const result = handleCommand(state, playerId, command, makeCtx(now, now));
  if (!result.ok) throw new Error(`${command.type}: ${result.code}`);
  return result.state;
}

/** One human acts when it is their turn to bid/play/ack; the clock runs the rest. */
function humanMove(state: RoomState, id: string, now: number): RoomState | null {
  const game = state.game;
  if (!game) return null;
  const view = viewFor(game, id);
  const rnd = seededRandom(now);
  if (game.phase === 'bidding' && game.bids[id] === null) {
    return run(
      state,
      id,
      { type: 'action', action: { type: 'bid', amount: chooseBotBid(view) } },
      now,
    );
  }
  if (game.phase === 'playing' && view.legalCardIds.length > 0) {
    const move = chooseBotPlay(view, rnd);
    return run(state, id, { type: 'action', action: { type: 'play_card', ...move } }, now);
  }
  if (game.phase === 'power' && game.pendingPower?.playerId === id) {
    const choice = chooseBotPower(view, rnd);
    return run(state, id, { type: 'action', action: { type: 'use_power', ...choice } }, now);
  }
  if (game.phase === 'round_scored' && !game.ackedBy.includes(id)) {
    return run(state, id, { type: 'action', action: { type: 'ack_round' } }, now);
  }
  return null;
}

describe('creating and joining', () => {
  it('creates a lobby with the host', () => {
    const state = room();
    expect(state.status).toBe('lobby');
    expect(state.hostId).toBe('p1');
    expect(publicInfo(state)).toEqual({
      code: 'K7MQ4X',
      status: 'lobby',
      playerCount: 1,
      joinable: true,
    });
  });

  it('rejects bad and repeated names', () => {
    const state = room('Ana');
    expect(joinRoom(state, { name: 'A' }, makeCtx(1))).toMatchObject({
      ok: false,
      code: 'bad_name',
    });
    expect(joinRoom(state, { name: ' ana ' }, makeCtx(1))).toMatchObject({
      ok: false,
      code: 'name_taken',
    });
    expect(createRoom('AAAAAA', '', makeCtx(1))).toMatchObject({ ok: false, code: 'bad_name' });
    // The same name with a zero-width space or a bidi mark is still the same name.
    expect(joinRoom(state, { name: 'An\u200Ba' }, makeCtx(1))).toMatchObject({
      ok: false,
      code: 'name_taken',
    });
    expect(joinRoom(state, { name: '\u200E\u200B' }, makeCtx(1))).toMatchObject({
      ok: false,
      code: 'bad_name',
    });
  });

  it('fills up at 8 humans', () => {
    let state = room('Jugador 1');
    for (let i = 2; i <= 8; i++) state = join(state, `Jugador ${i}`).state;
    expect(joinRoom(state, { name: 'Jugador 9' }, makeCtx(1))).toMatchObject({
      ok: false,
      code: 'room_full',
    });
    expect(publicInfo(state).joinable).toBe(false);
  });

  it('bots make room for new humans', () => {
    let state = room('Ana');
    state = run(state, 'p1', { type: 'configure', config: { bots: 7 } }, 1);
    state = join(state, 'Beto').state;
    expect(state.config.bots).toBe(6);
  });

  it('reconnects with the seat token and rejects a wrong one', () => {
    const { state, id, token } = join(room(), 'Beto');
    const away = setConnected(state, id, false, makeCtx(2000));
    expect(away.seats.find((s) => s.id === id)?.connected).toBe(false);
    const back = joinRoom(away, { seatToken: token }, makeCtx(3000));
    expect(back).toMatchObject({ ok: true, reconnected: true });
    expect(joinRoom(away, { seatToken: 'f'.repeat(32) }, makeCtx(3000))).toMatchObject({
      ok: false,
      code: 'bad_token',
    });
  });

  it('releases a lobby seat that stays disconnected for a minute', () => {
    const { state, id } = join(room(), 'Beto');
    const away = setConnected(state, id, false, makeCtx(2000));
    expect(nextAlarm(away)).toBe(2000 + 60_000);
    expect(tick(away, makeCtx(30_000)).seats).toHaveLength(2);
    expect(tick(away, makeCtx(62_000)).seats).toHaveLength(1);
  });
});

describe('lobby commands', () => {
  it('only the host configures, kicks and starts', () => {
    const { state, id } = join(room(), 'Beto');
    const asGuest = (command: RoomCommand) => handleCommand(state, id, command, makeCtx(1));
    expect(asGuest({ type: 'configure', config: { bots: 2 } })).toMatchObject({
      ok: false,
      code: 'not_host',
    });
    expect(asGuest({ type: 'kick', playerId: 'p1' })).toMatchObject({
      ok: false,
      code: 'not_host',
    });
    expect(asGuest({ type: 'start' })).toMatchObject({ ok: false, code: 'not_host' });
  });

  it('needs three seats and no more than eight', () => {
    let state = join(room(), 'Beto').state;
    expect(handleCommand(state, 'p1', { type: 'start' }, makeCtx(1))).toMatchObject({
      ok: false,
      code: 'not_enough_players',
    });
    expect(
      handleCommand(state, 'p1', { type: 'configure', config: { bots: 7 } }, makeCtx(1)),
    ).toMatchObject({ ok: false, code: 'too_many_players' });
    state = run(state, 'p1', { type: 'configure', config: { bots: 1 } }, 1);
    expect(run(state, 'p1', { type: 'start' }, 1).status).toBe('playing');
  });

  it('kicks a guest', () => {
    const { state, id } = join(room(), 'Beto');
    const result = handleCommand(state, 'p1', { type: 'kick', playerId: id }, makeCtx(1));
    expect(result).toMatchObject({ ok: true, kicked: id });
    expect(result.ok && result.state.seats).toHaveLength(1);
  });

  it('hands the host role over when the host leaves', () => {
    const { state } = join(room(), 'Beto');
    const after = run(state, 'p1', { type: 'leave' }, 1);
    expect(after.hostId).toBe('p2');
  });
});

describe('host edge cases', () => {
  it('the first player to join an emptied room becomes its host', () => {
    let state = room('Ana');
    state = run(state, 'p1', { type: 'leave' }, 10);
    const joined = join(state, 'Beto', 20);
    expect(joined.state.hostId).toBe(joined.id);
    const configured = run(joined.state, joined.id, { type: 'configure', config: { bots: 2 } }, 30);
    expect(configured.config.bots).toBe(2);
  });

  it('another player may end a paused game when the host is the one who dropped', () => {
    let state = room('Ana');
    state = join(state, 'Beto').state;
    state = run(state, 'p1', { type: 'configure', config: { bots: 1, rounds: 5 } }, 1000);
    state = run(state, 'p1', { type: 'start' }, 1000);
    state = setConnected(state, 'p1', false, makeCtx(2000));
    expect(handleCommand(state, 'p2', { type: 'end_game' }, makeCtx(30_000))).toMatchObject({
      ok: false,
      code: 'cannot_end_yet',
    });
    const ended = handleCommand(state, 'p2', { type: 'end_game' }, makeCtx(2000 + 120_000));
    expect(ended).toMatchObject({ ok: true });
    // A guest still cannot end a game while the host is connected.
    let live = room('Ana');
    live = join(live, 'Beto').state;
    live = run(live, 'p1', { type: 'configure', config: { bots: 1 } }, 1000);
    live = run(live, 'p1', { type: 'start' }, 1000);
    expect(handleCommand(live, 'p2', { type: 'end_game' }, makeCtx(5000))).toMatchObject({
      ok: false,
      code: 'not_host',
    });
  });
});

describe('a game with bots', () => {
  function started(seed = 5, config = { bots: 2 }) {
    let state = room('Ana');
    state = run(state, 'p1', { type: 'configure', config: { ...config, rounds: 5 } }, 1000);
    const created = handleCommand(state, 'p1', { type: 'start' }, makeCtx(1000, seed));
    if (!created.ok) throw new Error(created.code);
    return created.state;
  }

  it('is played to the end by one human and the room clock', () => {
    let state = started();
    let now = 1000;
    for (let i = 0; i < 4000 && state.status !== 'game_over'; i++) {
      state = humanMove(state, 'p1', now) ?? state;
      now += 700;
      state = tick(state, makeCtx(now, i));
    }
    expect(state.status).toBe('game_over');
    expect(state.game?.history).toHaveLength(5);
    expect(state.log.some((l) => l.text.startsWith('Fin de la partida'))).toBe(true);
    expect(state.log.length).toBeLessThanOrEqual(150);
    // The host can start over from the lobby.
    const again = run(state, 'p1', { type: 'new_game' }, now);
    expect(again.status).toBe('lobby');
    expect(again.seats.every((s) => !s.bot)).toBe(true);
  });

  it('plays whole games with the pirate powers module', () => {
    let sawPower = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let state = room('Ana');
      state = run(
        state,
        'p1',
        {
          type: 'configure',
          config: { bots: 2, rounds: 5, modules: ['pirate_powers', 'loot', 'kraken_whale'] },
        },
        1000,
      );
      const started = handleCommand(state, 'p1', { type: 'start' }, makeCtx(1000, seed));
      if (!started.ok) throw new Error(started.code);
      state = started.state;
      let now = 1000;
      let seen = false;
      for (let i = 0; i < 6000 && state.status !== 'game_over'; i++) {
        seen ||= state.game?.phase === 'power';
        state = humanMove(state, 'p1', now) ?? state;
        now += 700;
        state = tick(state, makeCtx(now, now + i));
        seen ||= state.game?.phase === 'power';
      }
      expect(state.status).toBe('game_over');
      if (seen) {
        sawPower++;
        expect(state.log.some((l) => l.text.includes('puede usar su poder'))).toBe(true);
      }
    }
    expect(sawPower).toBeGreaterThan(0);
  });

  it('never leaks tokens or other hands in a view', () => {
    const state = started();
    const view = roomViewFor(state, 'p1', 2000);
    const json = JSON.stringify(view);
    for (const seat of state.seats) if (seat.token) expect(json).not.toContain(seat.token);
    const other = state.game?.players.find((p) => p.id !== 'p1')?.id as string;
    const otherCard = state.game?.hands[other]?.[0]?.id as string;
    expect(json).not.toContain(`"${otherCard}"`);
    expect(view.game?.hand).toHaveLength(1);
  });

  it('pauses when a human disconnects and resumes when they return', () => {
    let state = started();
    const dueBefore = state.botDueAt;
    state = setConnected(state, 'p1', false, makeCtx(5000));
    expect(state.pausedAt).toBe(5000);
    expect(roomViewFor(state, 'p1', 5000).paused?.playerIds).toEqual(['p1']);
    // Nothing advances, whatever the clock says.
    expect(tick(state, makeCtx(999_999))).toBe(state);
    expect(
      handleCommand(
        state,
        'p1',
        { type: 'action', action: { type: 'bid', amount: 0 } },
        makeCtx(6000),
      ),
    ).toMatchObject({ ok: false, code: 'wrong_state' });
    // Only the host may end it, and only after 120 s.
    expect(handleCommand(state, 'p1', { type: 'end_game' }, makeCtx(60_000))).toMatchObject({
      ok: false,
      code: 'cannot_end_yet',
    });

    state = setConnected(state, 'p1', true, makeCtx(7000));
    expect(state.pausedAt).toBeNull();
    expect(state.botDueAt).toBeGreaterThan(7000);
    expect(dueBefore).not.toBeNull();
  });

  it('lets the host end a paused game after two minutes', () => {
    let state = started();
    state = setConnected(state, 'p1', false, makeCtx(5000));
    const host = state.hostId;
    expect(host).toBe('p1');
    const ended = handleCommand(state, 'p1', { type: 'end_game' }, makeCtx(5000 + 120_000));
    expect(ended).toMatchObject({ ok: true });
    expect(ended.ok && ended.state.status).toBe('lobby');
  });

  it('plays for a human whose bid timer ran out', () => {
    let state = room('Ana');
    state = run(
      state,
      'p1',
      { type: 'configure', config: { bots: 2, bidTimer: 30, rounds: 5 } },
      1000,
    );
    state = run(state, 'p1', { type: 'start' }, 1000);
    expect(state.humanDeadline).toBe(31_000);
    expect(roomViewFor(state, 'p1', 1000).deadline).toBe(31_000);
    state = tick(state, makeCtx(31_001));
    expect(state.game?.bids.p1).not.toBeNull();
    expect(state.log.some((l) => l.text.includes('apuesta automática'))).toBe(true);
  });

  it('plays a card for a human whose turn timer ran out', () => {
    let state = room('Ana');
    state = run(
      state,
      'p1',
      { type: 'configure', config: { bots: 2, turnTimer: 20, rounds: 5 } },
      1000,
    );
    state = run(state, 'p1', { type: 'start' }, 1000);
    let now = 1000;
    for (let i = 0; i < 400 && state.game?.phase !== 'playing'; i++) {
      state = humanMove(state, 'p1', now) ?? state;
      now += 1000;
      state = tick(state, makeCtx(now, i));
    }
    // Run the clock until the human is the one to play and do nothing.
    for (let i = 0; i < 400; i++) {
      const turn = state.game?.players[state.game.turnIndex]?.id;
      if (state.game?.phase === 'playing' && turn === 'p1') break;
      now += 1300;
      state = tick(state, makeCtx(now, i));
    }
    expect(state.humanDeadline).not.toBeNull();
    const handBefore = state.game?.hands.p1?.length as number;
    state = tick(state, makeCtx((state.humanDeadline as number) + 1));
    expect(state.game?.hands.p1?.length).toBe(handBefore - 1);
  });

  it('names bots without a prefix and never like a person at the table', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let state = room('morgan');
      state = run(state, 'p1', { type: 'configure', config: { bots: 7 } }, seed);
      state = run(state, 'p1', { type: 'start' }, seed);
      const names = state.seats.map((s) => s.name.toLowerCase());
      expect(new Set(names).size).toBe(8);
      expect(names.some((n) => n.startsWith('bot '))).toBe(false);
    }
  });

  it('turns a leaving player into a bot and keeps playing', () => {
    let state = room('Ana');
    state = join(state, 'Beto').state;
    state = run(state, 'p1', { type: 'configure', config: { bots: 1, rounds: 5 } }, 1000);
    state = run(state, 'p1', { type: 'start' }, 1000);
    state = run(state, 'p2', { type: 'leave' }, 2000);
    const beto = state.seats.find((s) => s.id === 'p2');
    expect(beto?.bot).toBe(true);
    expect(state.game?.players.find((p) => p.id === 'p2')?.bot).toBe(true);
    expect(state.pausedAt).toBeNull();
  });

  it('is cleaned up after six idle hours', () => {
    const state = room('Ana', 1000);
    expect(isExpired(state, 1000 + ROOM_TTL_MS - 1)).toBe(false);
    expect(isExpired(state, 1000 + ROOM_TTL_MS)).toBe(true);
    expect(nextAlarm(state)).toBe(1000 + ROOM_TTL_MS);
  });
});

describe('timers that cannot be gamed', () => {
  function twoHumans(config: Parameters<typeof run>[2] & { type: 'configure' }): RoomState {
    let state = room('Ana');
    state = join(state, 'Beto').state;
    state = run(state, 'p1', config, 1000);
    return run(state, 'p1', { type: 'start' }, 1000);
  }

  it('moves on from the score sheet after a minute even without timers', () => {
    let state = twoHumans({ type: 'configure', config: { bots: 1, rounds: 5 } });
    let now = 1000;
    for (let i = 0; i < 400 && state.game?.phase !== 'round_scored'; i++) {
      for (const id of ['p1', 'p2']) {
        if (state.game?.phase !== 'round_scored') state = humanMove(state, id, now) ?? state;
      }
      now += 1300;
      state = tick(state, makeCtx(now, i));
    }
    expect(state.game?.phase).toBe('round_scored');
    // Ana reads the sheet; Beto stays idle.
    state = run(state, 'p1', { type: 'action', action: { type: 'ack_round' } }, now);
    expect(state.humanDeadline).toBeGreaterThan(now);
    expect(state.humanDeadline).toBeLessThanOrEqual(now + ROUND_ACK_MS);
    expect(nextAlarm(state)).toBe(state.humanDeadline);
    state = tick(state, makeCtx((state.humanDeadline as number) - 1));
    expect(state.game?.round).toBe(1);
    state = tick(state, makeCtx(state.humanDeadline as number));
    expect(state.game?.round).toBe(2);
    expect(state.game?.phase).toBe('bidding');
  });

  it('gives back only the time that was left after a reconnection', () => {
    let state = twoHumans({ type: 'configure', config: { bots: 1, rounds: 5, bidTimer: 30 } });
    const deadline = state.humanDeadline as number;
    expect(deadline).toBe(1000 + 30_000);
    // Beto drops with 5 s left and comes back a minute later.
    state = setConnected(state, 'p2', false, makeCtx(deadline - 5000));
    expect(state.humanDeadline).toBeNull();
    state = setConnected(state, 'p2', true, makeCtx(deadline + 60_000));
    expect(state.pausedAt).toBeNull();
    expect(state.humanDeadline).toBe(deadline + 60_000 + 5000);
  });
});

describe('timing', () => {
  it('uses the real pauses by default and the short ones only when asked', () => {
    const start = (timing?: typeof FAST_TIMING) => {
      let state = room('Ana');
      state = join(state, 'Beto').state;
      state = run(state, 'p1', { type: 'configure', config: { bots: 1 } }, 1000);
      const result = handleCommand(state, 'p1', { type: 'start' }, { ...makeCtx(1000), timing });
      if (!result.ok) throw new Error(result.code);
      return result.state;
    };
    expect(start().botDueAt).toBe(1000 + BOT_BID_MS);
    expect(start(FAST_TIMING).botDueAt).toBe(1000 + FAST_TIMING.botBidMs);
  });
});
