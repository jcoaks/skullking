import { parseCard } from '@skullking/engine';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Card } from './components/Card';
import { Drawer } from './components/Panels';
import { renderMarkdown } from './lib/markdown';
import { clearSeat, loadSeat, saveSeat } from './lib/session';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { HandPowers, PowerPanel } from './screens/Power';
import { Deck } from './screens/Rules';
import { Final, ScoreSheet } from './screens/Scores';
import { LogList, Table } from './screens/Table';
import { reduceServerMessage, useRoom } from './store/room';
import { makeGame, makeView } from './test-fixtures';

const send = vi.fn(() => true);

beforeEach(() => {
  send.mockClear();
  useRoom.setState({ send, link: 'connected', notice: null });
});

describe('store', () => {
  it('reduces server messages', () => {
    const view = makeView(makeGame());
    expect(
      reduceServerMessage(
        { link: 'connecting' },
        { type: 'welcome', code: 'A', playerId: 'p1', seatToken: 't' },
        0,
      ),
    ).toMatchObject({
      link: 'connected',
      playerId: 'p1',
    });
    const patch = reduceServerMessage(
      { link: 'connected' },
      { type: 'room', view: { ...view, now: 5000 } },
      1000,
    );
    expect(patch.clockOffset).toBe(4000);
    expect(
      reduceServerMessage({ link: 'connected' }, { type: 'error', code: 'x', message: 'Mal' }, 1),
    ).toMatchObject({
      notice: { message: 'Mal' },
    });
    expect(
      reduceServerMessage(
        { link: 'connecting' },
        { type: 'error', code: 'name_taken', message: 'Repetido' },
        1,
      ),
    ).toMatchObject({
      rejection: { code: 'name_taken' },
    });
    expect(reduceServerMessage({ link: 'connected' }, { type: 'kicked' }, 1)).toMatchObject({
      closed: 'kicked',
    });
  });

  it('remembers the seat per room', () => {
    saveSeat('K7MQ4X', { playerId: 'p2', seatToken: 'a'.repeat(32) });
    expect(loadSeat('K7MQ4X')).toEqual({ playerId: 'p2', seatToken: 'a'.repeat(32) });
    clearSeat('K7MQ4X');
    expect(loadSeat('K7MQ4X')).toBeNull();
  });
});

describe('Card', () => {
  it('has an accessible name', () => {
    render(<Card card={parseCard('parrot-7')} />);
    expect(screen.getByRole('img', { name: 'Loros 7' })).toBeInTheDocument();
    render(<Card card={parseCard('tigress')} tigressAs="pirate" />);
    expect(screen.getByRole('img', { name: 'Tigresa, como Pirata' })).toBeInTheDocument();
  });

  it('turns the Tigress white only when played as an Escape', () => {
    render(<Card card={parseCard('tigress')} tigressAs="escape" />);
    expect(screen.getByRole('img', { name: 'Tigresa, como Huida' })).toHaveClass('k-escape');
    render(<Card card={parseCard('tigress')} tigressAs="pirate" />);
    expect(screen.getByRole('img', { name: 'Tigresa, como Pirata' })).toHaveClass('k-tigress');
    render(<Card card={parseCard('tigress')} />);
    expect(screen.getByRole('img', { name: 'Tigresa' })).toHaveClass('k-tigress');
  });
});

describe('markdown', () => {
  it('renders headings, lists and tables', () => {
    render(
      <div>
        {renderMarkdown(
          '# Título\n\nUn **texto** con `código`.\n\n- uno\n- dos\n\n| A | B |\n| - | - |\n| 1 | 2 |',
        )}
      </div>,
    );
    expect(screen.getByRole('heading', { name: 'Título' })).toBeInTheDocument();
    expect(screen.getByText('texto').tagName).toBe('STRONG');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});

describe('Home', () => {
  it('keeps only valid room code characters', async () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    );
    const input = screen.getByLabelText('Código de la sala');
    await userEvent.type(input, 'k0o1i7mq4xz');
    // 0, O, 1 and I are ambiguous and never part of a code.
    expect(input).toHaveValue('K7MQ4X');
  });
});

describe('Deck', () => {
  it('shows all 74 cards plus the two ways to play the Tigress, and opens one big', async () => {
    const { container } = render(
      <MemoryRouter>
        <Deck />
      </MemoryRouter>,
    );
    expect(container.querySelectorAll('.mazo-cartas .carta')).toHaveLength(76);
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Ver la carta en grande' })[0] as HTMLElement,
    );
    expect(container.querySelector('.zoom-carta .carta')).not.toBeNull();
  });
});

describe('Lobby', () => {
  const lobby = (overrides = {}) =>
    makeView(makeGame(), {
      status: 'lobby',
      game: null,
      seats: [{ id: 'p1', name: 'Ana', bot: false, connected: true, ready: false, host: true }],
      config: { modules: [], bidTimer: null, turnTimer: null, rounds: 10, bots: 0 },
      ...overrides,
    });

  it('the host cannot start without three seats and can add bots', async () => {
    render(<Lobby view={lobby()} />);
    expect(screen.getByRole('button', { name: 'Esperando jugadores…' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Añadir un bot' }));
    expect(send).toHaveBeenCalledWith({ type: 'configure', config: { bots: 1 } });
  });

  it('the host starts when the table is complete', async () => {
    render(
      <Lobby
        view={lobby({
          config: { modules: [], bidTimer: null, turnTimer: null, rounds: 10, bots: 2 },
        })}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Empezar partida' }));
    expect(send).toHaveBeenCalledWith({ type: 'start' });
  });

  it('guests only see the settings and can mark themselves ready', async () => {
    const view = lobby({
      you: 'p2',
      hostId: 'p1',
      seats: [
        { id: 'p1', name: 'Ana', bot: false, connected: true, ready: false, host: true },
        { id: 'p2', name: 'Beto', bot: false, connected: true, ready: false, host: false },
      ],
    });
    render(<Lobby view={view} />);
    expect(screen.getByRole('button', { name: '5 · rápida' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Empezar partida' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Estoy listo' }));
    expect(send).toHaveBeenCalledWith({ type: 'set_ready', ready: true });
  });
});

describe('Table', () => {
  it('lets me bid and then waits for the others', async () => {
    const game = makeGame('bidding');
    const view = makeView(game);
    render(<Table view={view} game={view.game as NonNullable<typeof view.game>} />);
    const confirm = screen.getByRole('button', { name: 'Elige tu apuesta' });
    expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar apuesta: 1' }));
    expect(send).toHaveBeenCalledWith({ type: 'action', action: { type: 'bid', amount: 1 } });
  });

  it('opens the undealt cards at once when Juanita’s power is used', async () => {
    const game = makeGame('playing');
    const view = makeView(game);
    const pv = view.game as NonNullable<typeof view.game>;
    const { rerender } = render(<Table view={view} game={pv} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    const seen = [parseCard('chest-3'), parseCard('parrot-11')];
    rerender(<Table view={view} game={{ ...pv, seenCards: seen }} />);
    const dialog = screen.getByRole('dialog', { name: /Juanita te muestra/ });
    expect(within(dialog).getAllByRole('img')).toHaveLength(2);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/te mostró Juanita \(2\)/)).toBeInTheDocument();
  });

  it('shows who opens and the play order before anyone bids', () => {
    const game = makeGame('bidding');
    const view = makeView(game);
    const pv = view.game as NonNullable<typeof view.game>;
    render(<Table view={view} game={pv} />);
    const leader = pv.players.find((p) => p.id === pv.leaderId);
    const opens = screen.getByText('Abre la primera baza:', { exact: false });
    expect(opens).toHaveTextContent(pv.leaderId === pv.me ? 'tú' : (leader?.name ?? '?'));
    // The route lists every seat, me included, from the one who opens: 1º, 2º, 3º.
    const route = [...document.querySelectorAll('.ruta-juego li')];
    expect(route.map((li) => li.querySelector('.n-ruta')?.textContent)).toEqual(['1º', '2º', '3º']);
    expect(route[0]).toHaveAttribute('data-testid', `rival-${pv.leaderId}`);
    const chips = [...document.querySelectorAll('.quien .n-orden')].map((el) => el.textContent);
    expect(chips).toEqual(['1º', '2º', '3º']);
  });

  it('keeps the closed trick order on the route until the next trick starts', () => {
    const game = makeGame('playing');
    const view = makeView(game);
    const pv = view.game as NonNullable<typeof view.game>;
    pv.phase = 'trick_done';
    pv.lastTrick = {
      plays: [
        { playerId: 'p3', card: parseCard('parrot-3') },
        { playerId: 'p1', card: parseCard('parrot-9') },
        { playerId: 'p2', card: parseCard('parrot-5') },
      ],
      winnerId: 'p1',
      destroyed: false,
      bonus: 0,
      bonusItems: [],
    };
    pv.leaderId = 'p1'; // the winner opens the next one, but the route waits
    render(<Table view={view} game={pv} />);
    const ids = [...document.querySelectorAll('.ruta-juego li')].map((li) =>
      li.getAttribute('data-testid'),
    );
    expect(ids).toEqual(['rival-p3', 'rival-p1', 'rival-p2']);
  });

  it('the side drawer is not modal and closes with Escape', async () => {
    const game = makeGame('playing');
    const view = makeView(game);
    const onClose = vi.fn();
    render(
      <Drawer title="Bitácora" onClose={onClose}>
        <LogList view={view} />
      </Drawer>,
    );
    const drawer = screen.getByRole('complementary', { name: 'Bitácora' });
    expect(drawer).not.toHaveAttribute('aria-modal');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(drawer).getByRole('log')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('plays a legal card on my turn and rejects the illegal ones', async () => {
    const game = makeGame('playing');
    game.turnIndex = 0;
    game.trick = [];
    game.hands.p1 = [parseCard('parrot-5'), parseCard('chest-9')];
    game.trick = [{ playerId: 'p3', card: parseCard('parrot-12') }];
    const view = makeView(game);
    const gv = view.game as NonNullable<typeof view.game>;
    gv.turnId = 'p1';
    gv.legalCardIds = ['parrot-5'];
    gv.hand = [parseCard('parrot-5'), parseCard('chest-9')];
    gv.trick = game.trick;
    render(<Table view={view} game={gv} />);

    expect(screen.getByText('Tu turno · sigue Loros si puedes')).toBeInTheDocument();
    const cofres = screen.getByRole('button', { name: 'Cofres 9' });
    expect(cofres).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(cofres);
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText(/Tienes Loros: debes seguir el palo/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Loros 5, jugable' }));
    expect(send).toHaveBeenCalledWith({
      type: 'action',
      action: { type: 'play_card', cardId: 'parrot-5' },
    });
  });

  it('asks how to play the Tigress', async () => {
    const game = makeGame('playing');
    const view = makeView(game);
    const gv = view.game as NonNullable<typeof view.game>;
    gv.turnId = 'p1';
    gv.trick = [];
    gv.hand = [parseCard('tigress')];
    gv.legalCardIds = ['tigress'];
    render(<Table view={view} game={gv} />);
    await userEvent.click(screen.getByRole('button', { name: 'Tigresa, jugable' }));
    expect(send).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Pirata' }));
    expect(send).toHaveBeenCalledWith({
      type: 'action',
      action: { type: 'play_card', cardId: 'tigress', tigressAs: 'pirate' },
    });
  });

  it('never shows other players’ cards', () => {
    const view = makeView(makeGame('playing'));
    render(<Table view={view} game={view.game as NonNullable<typeof view.game>} />);
    expect(screen.getByTestId('rival-p2')).toHaveTextContent(/1 carta en mano|Jugando/);
  });
});

describe('Score sheet and final', () => {
  it('acknowledges the round', async () => {
    const game = makeGame('round_scored');
    const view = makeView(game);
    render(<ScoreSheet view={view} game={view.game as NonNullable<typeof view.game>} />);
    expect(screen.getByRole('heading', { name: 'Fin de la ronda 1' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente ronda' }));
    expect(send).toHaveBeenCalledWith({ type: 'action', action: { type: 'ack_round' } });
  });

  it('shows the winner and lets the host start over', async () => {
    const game = makeGame('round_scored');
    game.phase = 'game_over';
    game.winners = ['p2'];
    const view = makeView(game, { status: 'game_over' });
    render(<Final view={view} game={view.game as NonNullable<typeof view.game>} />);
    expect(screen.getByRole('status')).toHaveTextContent('Gana Calico');
    await userEvent.click(screen.getByRole('button', { name: 'Jugar otra partida' }));
    expect(send).toHaveBeenCalledWith({ type: 'new_game' });
  });
});

describe('PowerPanel', () => {
  function powerView(
    pirate: 'rosie' | 'bendt' | 'harry' | 'rascal',
    stage: 'choose' | 'discard' = 'choose',
    owner = 'p1',
  ) {
    const game = makeGame('playing');
    const view = makeView(game);
    const gv = view.game as NonNullable<typeof view.game>;
    gv.phase = 'power';
    gv.cardsInRound = 3;
    gv.pendingPower = { playerId: owner, pirate, stage };
    return { view, gv };
  }

  it('shows only a notice to the other players', () => {
    const { view, gv } = powerView('rosie', 'choose', 'p2');
    render(<PowerPanel view={view} game={gv} />);
    expect(screen.getByRole('status')).toHaveTextContent('Calico decide el poder de Rosie');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('Rosie chooses who opens and can be skipped', async () => {
    const { view, gv } = powerView('rosie');
    render(<PowerPanel view={view} game={gv} />);
    await userEvent.click(screen.getByRole('button', { name: 'Abre Vane' }));
    expect(send).toHaveBeenCalledWith({
      type: 'action',
      action: { type: 'use_power', target: 'p3' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Renunciar al poder' }));
    expect(send).toHaveBeenCalledWith({
      type: 'action',
      action: { type: 'use_power', skip: true },
    });
  });

  it('Bendt needs exactly two cards to discard', async () => {
    const { view, gv } = powerView('bendt', 'discard');
    gv.hand = [parseCard('parrot-1'), parseCard('parrot-2'), parseCard('parrot-3')];
    render(<PowerPanel view={view} game={gv} />);
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Renunciar al poder' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Descartar Loros 1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Descartar Loros 3' }));
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(send).toHaveBeenCalledWith({
      type: 'action',
      action: { type: 'use_power', discard: ['parrot-1', 'parrot-3'] },
    });
  });

  it('Harry changes the bid inside the allowed range', async () => {
    const { view, gv } = powerView('harry');
    const me = gv.players.find((p) => p.id === 'p1');
    if (me) me.bid = 0;
    render(<PowerPanel view={view} game={gv} />);
    expect(screen.getByRole('button', { name: 'Apuesta 0' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Apuesta 1' }));
    expect(send).toHaveBeenCalledWith({ type: 'action', action: { type: 'use_power', delta: 1 } });
  });
});

describe('HandPowers', () => {
  function handView(hand: string[], fields: Partial<{ trickNumber: number; modules: [] }> = {}) {
    const gv = makeView(makeGame('playing')).game;
    if (!gv) throw new Error('no game');
    return Object.assign(gv, {
      modules: ['pirate_powers'],
      cardsInRound: 3,
      trickNumber: 1,
      hand: hand.map(parseCard),
      ...fields,
    });
  }

  it('explains the power of each pirate in hand', () => {
    render(<HandPowers game={handView(['pirate-rosie', 'parrot-2', 'pirate-harry'])} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Elige quién abre la siguiente baza');
    expect(items[1]).toHaveTextContent('Sube o baja tu apuesta en 1');
    expect(screen.queryByText(/No se activa/)).toBeNull();
  });

  it('warns in the last trick, except for Harry', () => {
    const game = handView(['pirate-rosie', 'pirate-harry'], { trickNumber: 3 });
    render(<HandPowers game={game} />);
    const [rosie, harry] = screen.getAllByRole('listitem');
    expect(rosie).toHaveTextContent('No se activa en la última baza');
    expect(harry).not.toHaveTextContent('No se activa');
  });

  it('shows nothing without pirates or without the module', () => {
    const { container, rerender } = render(<HandPowers game={handView(['parrot-2', 'tigress'])} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<HandPowers game={handView(['pirate-rosie'], { modules: [] })} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('renderMarkdown', () => {
  it('keeps fenced lines apart and never prints <sub> tags', async () => {
    const { renderMarkdown } = await import('./lib/markdown');
    const { container } = render(
      <div>
        {renderMarkdown('## Ref\n\n```\nlínea uno\nlínea dos\n```\n\n<sub>Nota **fan**.</sub>')}
      </div>,
    );
    expect(container.querySelector('pre')?.textContent).toBe('línea uno\nlínea dos');
    expect(container.textContent).not.toContain('```');
    expect(container.textContent).not.toContain('<sub>');
    expect(container.querySelector('small strong')?.textContent).toBe('fan');
    const { container: rule } = render(<div>{renderMarkdown('Texto\n\n---\n\n## Más')}</div>);
    expect(rule.querySelector('hr')).not.toBeNull();
    expect(rule.textContent).not.toContain('---');
  });
});
