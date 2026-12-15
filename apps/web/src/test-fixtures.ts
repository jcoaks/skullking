import { applyAction, createGame, type GameState, seededRandom, viewFor } from '@skullking/engine';
import { DEFAULT_CONFIG, type RoomView } from '@skullking/protocol';

export function makeGame(
  phase: 'bidding' | 'playing' | 'round_scored' = 'bidding',
  seed = 3,
): GameState {
  const random = seededRandom(seed);
  let state = createGame(
    [
      { id: 'p1', name: 'Ana', bot: false },
      { id: 'p2', name: 'Bot Calico', bot: true },
      { id: 'p3', name: 'Bot Vane', bot: true },
    ],
    { rounds: 5 },
    random,
  );
  const step = (action: Parameters<typeof applyAction>[1]) => {
    const result = applyAction(state, action, random);
    if (!result.ok) throw new Error(result.error.message);
    state = result.value;
  };
  if (phase === 'bidding') return state;
  for (const id of ['p1', 'p2', 'p3']) step({ type: 'bid', playerId: id, amount: 0 });
  step({ type: 'advance' });
  if (phase === 'playing') return state;
  while (state.phase !== 'round_scored') {
    if (state.phase === 'playing') {
      const id = state.players[state.turnIndex]?.id as string;
      const card = viewFor(state, id).legalCardIds[0] as string;
      const tigressAs = card === 'tigress' ? ('escape' as const) : undefined;
      step({ type: 'play_card', playerId: id, cardId: card, ...(tigressAs ? { tigressAs } : {}) });
    } else step({ type: 'advance' });
  }
  return state;
}

export function makeView(game: GameState, overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: 'K7MQ4X',
    status: 'playing',
    you: 'p1',
    hostId: 'p1',
    seats: game.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      bot: p.bot,
      connected: true,
      ready: false,
      host: i === 0,
    })),
    config: { ...DEFAULT_CONFIG, bots: 2, rounds: 5 },
    minSeats: 3,
    maxSeats: 8,
    paused: null,
    deadline: null,
    now: Date.now(),
    game: viewFor(game, 'p1'),
    log: [{ id: 1, at: 0, kind: 'info', text: '¡Empieza la partida!' }],
    ...overrides,
  };
}
