import {
  type Card as CardData,
  cardLabel,
  leadSuit,
  type PlayerView,
  sortHand,
  suitLabel,
  type TigressChoice,
} from '@skullking/engine';
import type { RoomView } from '@skullking/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '../components/Card';
import { CardFlight, type Flight } from '../components/Flight';
import { GATHER_LEAD_MS, type Lying, TrickGather } from '../components/Gather';
import { preloadArms, SINK_LEAD_MS, TrickSink } from '../components/Sink';
import { Avatar, clock, Dialog, Rosa } from '../components/ui';
import {
  bonusLabel,
  illegalReason,
  inPlayOrder,
  playOrder,
  seatIndex,
  seatName,
  statusText,
} from '../lib/game';
import { useServerNow } from '../lib/useNow';
import { serverNow, useRoom } from '../store/room';
import { HandPowers, PowerPanel } from './Power';

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function Table({ view, game }: { view: RoomView; game: PlayerView }) {
  const [flight, setFlight] = useState<Flight | null>(null);
  const landed = useCallback(() => setFlight(null), []);
  const kraken = game.modules.includes('kraken_whale');
  useEffect(() => {
    if (kraken) preloadArms();
  }, [kraken]);

  // The closed trick is carried off to its winner just before the next one starts.
  const closed = game.phase === 'trick_done' ? game.lastTrick : null;
  const closedKey = closed?.plays[0] ? `${game.round}-${closed.plays[0].card.id}` : null;
  const last = game.lastTrick?.plays[0];
  const lastKey = last ? `${game.round}-${last.card.id}` : null;
  const at = view.autoAdvance?.at;
  const [arrived, setArrived] = useState<string | null>(null);
  const [gather, setGather] = useState<{
    key: string;
    cards: Lying[];
    target: DOMRect | null;
    pile: DOMRect;
    /** Only for a destroyed trick: the table that swallows it. */
    sea: { table: DOMRect; centre: { x: number; y: number }; arms: boolean } | null;
  } | null>(null);
  const closedRef = useRef(closed);
  closedRef.current = closed;
  useEffect(() => {
    if (!closedKey || !at || arrived === closedKey) return;
    const lead = closedRef.current?.destroyed ? SINK_LEAD_MS : GATHER_LEAD_MS;
    const wait = at - serverNow() - lead;
    // The sinking is longer, so it needs most of its time; the sweep can start late.
    if (wait < (closedRef.current?.destroyed ? -300 : 400 - lead)) {
      setArrived(closedKey); // Too late to show it: just count the trick.
      return;
    }
    const timer = setTimeout(
      () => {
        const trick = closedRef.current;
        const felt = document.querySelector('.jugadas');
        const cards: Lying[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('.jugadas [data-jugada]')) {
          const play = trick?.plays.find((p) => p.card.id === el.dataset.jugada);
          const r = el.querySelector('.carta')?.getBoundingClientRect();
          if (play && r) cards.push({ card: play.card, tigressAs: play.tigressAs, rect: r });
        }
        if (!trick || !felt || cards.length === 0) {
          setArrived(closedKey);
          return;
        }
        const winner = trick.destroyed ? null : trick.winnerId;
        const spot =
          winner === game.me
            ? document.querySelector('.mano .dato-ganadas b')
            : winner
              ? document.querySelector(`[data-testid="rival-${winner}"] .cuenta`)
              : null;
        const table = felt.closest('.tapete')?.getBoundingClientRect();
        const giant = trick.plays.findLast(
          (p) => p.card.kind === 'kraken' || p.card.kind === 'whale',
        );
        const mid = (from: number, to: number) => (from + to) / 2;
        setGather({
          key: closedKey,
          sea:
            trick.destroyed && table
              ? {
                  table,
                  centre: {
                    x: mid(table.left, table.right),
                    y: mid(
                      Math.min(...cards.map((c) => c.rect.top)),
                      Math.max(...cards.map((c) => c.rect.top + c.rect.height)),
                    ),
                  },
                  arms: giant?.card.kind === 'kraken',
                }
              : null,
          cards,
          target: spot?.getBoundingClientRect() ?? null,
          pile: felt.getBoundingClientRect(),
        });
      },
      Math.max(0, wait),
    );
    return () => clearTimeout(timer);
  }, [closedKey, at, arrived, game.me]);
  const gathered = useCallback(() => {
    setGather((g) => {
      if (g) setArrived(g.key);
      return null;
    });
  }, []);
  // Until the cards get there, the winner's count does not show this trick yet.
  const pendingWin =
    closed && !closed.destroyed && at && arrived !== closedKey ? closed.winnerId : null;

  return (
    <div className="mesa-grid">
      <div className={`col fase-${game.phase}`}>
        <Route view={view} game={game} pendingWin={pendingWin} />
        <Felt
          view={view}
          game={game}
          flying={flight?.card.id}
          // Once carried off, the trick stays off the felt, also while its cards leave the DOM
          // as the next trick starts.
          gathered={
            (!!gather && gather.key === closedKey) ||
            (!!lastKey &&
              arrived === lastKey &&
              (game.phase === 'trick_done' || game.trick.length === 0))
          }
        />
        <Hand
          view={view}
          game={game}
          onLaunch={setFlight}
          flying={flight?.card.id}
          pendingWin={pendingWin}
        />
      </div>
      <Side view={view} game={game} />
      {flight && <CardFlight key={flight.card.id} flight={flight} onDone={landed} />}
      {gather?.sea && (
        <TrickSink key={gather.key} cards={gather.cards} {...gather.sea} onDone={gathered} />
      )}
      {gather && !gather.sea && (
        <TrickGather
          key={gather.key}
          cards={gather.cards}
          target={gather.target}
          pile={gather.pile}
          onDone={gathered}
        />
      )}
    </div>
  );
}

/** Every seat, you included, in the order they play this trick: the "sea route" of the chart. */
function Route({
  view,
  game,
  pendingWin,
}: {
  view: RoomView;
  game: PlayerView;
  /** Winner of the trick still on its way to them: their count waits for the cards. */
  pendingWin: string | null;
}) {
  const pausedIds = view.paused?.playerIds ?? [];
  const revealed = game.phase !== 'bidding';
  return (
    <section className="ruta-juego" aria-label="Orden de juego">
      <ol>
        {inPlayOrder(game, game.players).map((p, i) => {
          const me = p.id === game.me;
          const turn =
            (game.phase === 'playing' && game.turnId === p.id) ||
            (game.phase === 'power' && game.pendingPower?.playerId === p.id);
          const seat = view.seats.find((s) => s.id === p.id);
          const away = pausedIds.includes(p.id) || seat?.connected === false;
          const note = away
            ? 'Desconectado'
            : game.phase === 'bidding'
              ? p.hasBid
                ? me
                  ? 'Ya apostaste'
                  : 'Ya apostó'
                : me
                  ? 'Te toca apostar'
                  : 'Pensando su apuesta…'
              : turn
                ? me
                  ? 'Te toca'
                  : 'Jugando…'
                : `${p.cardsInHand} ${p.cardsInHand === 1 ? 'carta' : 'cartas'} en mano`;
          return (
            <li
              key={p.id}
              className={`asiento-ruta${me ? ' yo' : ''}${turn ? ' turno' : ''}${away ? ' fuera' : ''}`}
              data-testid={`rival-${p.id}`}
            >
              <span className="n-ruta" title={`Juega en ${i + 1}º lugar`}>
                {i + 1}º
              </span>
              <Avatar
                name={p.name}
                index={seatIndex(game, p.id)}
                playerId={p.id}
                bot={p.bot}
                small
              />
              <span className="inf">
                <span className="nom">
                  <span className="nom-txt">{me ? 'Tú' : p.name}</span>
                  {leads(game, p.id) && (
                    <span className="abre" title="Abre la baza">
                      Abre
                    </span>
                  )}
                </span>
                <span className="pis">{note}</span>
              </span>
              <span className="cuenta" title="Bazas ganadas / apuesta">
                {revealed ? (
                  <>
                    <Won n={p.tricksWon - (pendingWin === p.id ? 1 : 0)} />/{p.bid ?? 0}
                  </>
                ) : (
                  '–'
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Columns for the bid buttons: all in one row up to `max`, else two balanced rows. */
const bidCols = (count: number, max: number) => (count <= max ? count : Math.ceil(count / 2));

/** A trick count that pops when it goes up. */
function Won({ n }: { n: number }) {
  const prev = useRef(n);
  const up = n > prev.current;
  useEffect(() => {
    prev.current = n;
  }, [n]);
  return (
    <span key={n} className={up ? 'sube' : undefined}>
      {n}
    </span>
  );
}

/** Countdown for the automatic pauses (revealed bids, closed trick). */
function Pause({ view, label }: { view: RoomView; label: string }) {
  const now = useServerNow(200);
  const auto = view.autoAdvance;
  if (!auto) return <p className="pausa-auto">{label}</p>;
  const left = Math.max(0, auto.at - now);
  const share = Math.min(1, left / auto.totalMs);
  return (
    <div className="pausa-auto">
      <span className="barra" aria-hidden="true">
        <span style={{ width: `${share * 100}%` }} />
      </span>
      <span>
        {label} en {Math.ceil(left / 1000)} s
      </span>
    </div>
  );
}

function Felt({
  view,
  game,
  flying,
  gathered = false,
}: {
  view: RoomView;
  game: PlayerView;
  /** Your card still in the air: its spot on the table waits, empty, for it to land. */
  flying?: string;
  /** The closed trick has been picked up (its copies are flying to the winner). */
  gathered?: boolean;
}) {
  const now = useServerNow();
  const left = view.deadline ? view.deadline - now : null;
  const lead =
    game.phase === 'playing' || game.phase === 'trick_done' ? leadSuit(game.trick) : null;
  const status = statusText(view, game);
  const resolved = game.phase === 'trick_done' || game.phase === 'power';
  const winnerId = resolved ? game.lastTrick?.winnerId : null;
  const destroyed = resolved && !!game.lastTrick?.destroyed;
  // While the next trick is played, the previous one can be looked at again.
  const previous = game.phase === 'playing' && game.trickNumber > 1 ? game.lastTrick : null;

  return (
    <section className="tapete" aria-label="Mesa">
      <Rosa />
      {game.phase === 'bidding' ? (
        <BidPanel view={view} game={game} left={left} />
      ) : (
        <>
          <div className="fila datos-baza">
            {lead && (
              <span className="chip">
                Palo de salida · <b>{suitLabel(lead)}</b>
              </span>
            )}
            {left !== null && (
              <span className="chip" role="timer">
                Tiempo · <b>{clock(left)}</b>
              </span>
            )}
          </div>
          <div className={`cartel${status.hot ? ' lacre' : ''}`} role="status">
            {status.text}
          </div>
          {game.phase === 'bids_revealed' && <BidsReveal view={view} game={game} />}
          <div
            hidden={game.phase === 'bids_revealed'}
            className={`jugadas${resolved ? ' resuelta' : ''}${destroyed ? ' destruida' : ''}${gathered ? ' recogida' : ''}`}
          >
            <AnimatePresence initial={false} custom={gathered}>
              {game.trick.map((play) => (
                <motion.div
                  key={`${game.round}-${game.trickNumber}-${play.card.id}`}
                  data-jugada={play.card.id}
                  className={`jug${winnerId === play.playerId ? ' gana' : ''}`}
                  style={flying === play.card.id ? { visibility: 'hidden' } : undefined}
                  initial={
                    play.playerId === game.me
                      ? { opacity: 1, y: 0, scale: 1 }
                      : { opacity: 0, y: -24, scale: 0.9 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  variants={{
                    // A trick already carried to its winner just goes, without showing again.
                    out: (gone: boolean) =>
                      gone
                        ? { opacity: 0, transition: { duration: 0 } }
                        : { opacity: 0, scale: 0.9 },
                  }}
                  exit="out"
                  transition={{ duration: 0.22 }}
                >
                  {winnerId === play.playerId && <span className="sello-gana">Gana</span>}
                  <div className="marco">
                    <Card card={play.card} tigressAs={play.tigressAs} />
                  </div>
                  <div className="q">
                    {play.playerId === game.me ? 'Tú' : seatName(view, play.playerId)}
                    {play.tigressAs && (
                      <>
                        <br />
                        como {play.tigressAs === 'pirate' ? 'Pirata' : 'Huida'}
                      </>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            {game.trick.length === 0 && (
              <div className="hueco">
                {game.phase === 'playing'
                  ? game.leaderId === game.me
                    ? 'Abres tú'
                    : `Abre ${seatName(view, game.leaderId)}`
                  : 'Mesa vacía'}
              </div>
            )}
          </div>
          {resolved && !destroyed && game.lastTrick?.bonusItems?.length ? (
            <p className="bonos-baza" role="status">
              {game.lastTrick.winnerId === game.me
                ? 'Te llevas'
                : `${seatName(view, game.lastTrick.winnerId)} se lleva`}{' '}
              {game.lastTrick.bonusItems.map((item, i) => (
                <span key={`${item.type}-${i}`}>
                  <b>+{item.points}</b> {bonusLabel(item)}
                </span>
              ))}{' '}
              <i>si cumple su apuesta</i>
            </p>
          ) : null}
          {game.phase === 'trick_done' && (
            <Pause
              view={view}
              label={
                game.trickNumber >= game.cardsInRound
                  ? 'Puntos de la ronda'
                  : game.leaderId === game.me
                    ? 'Abres tú la siguiente'
                    : `Abre ${seatName(view, game.leaderId)} la siguiente`
              }
            />
          )}
          {previous && <PreviousTrick view={view} game={game} trick={previous} />}
          {game.phase === 'power' && <PowerPanel view={view} game={game} />}
        </>
      )}
    </section>
  );
}

/** Whether this player opens the trick being played (or the first one, from the deal on). */
function leads(game: PlayerView, id: string): boolean {
  return (
    (game.phase === 'playing' || game.phase === 'bids_revealed' || game.phase === 'bidding') &&
    game.trick.length < game.players.length &&
    game.leaderId === id
  );
}

/** "1º", "2º"…: where this player plays in the current trick (or the next one, between tricks). */
function OrderBadge({ game, id }: { game: PlayerView; id: string }) {
  if (game.phase === 'round_scored' || game.phase === 'game_over') return null;
  const n = playOrder(game, id);
  return (
    <span
      className={`orden${n === 1 ? ' primero' : ''}`}
      title={`Juega en ${n}º lugar de ${game.players.length}`}
    >
      <span aria-hidden="true">{n}º</span>
      <span className="sr-only">
        Turno {n} de {game.players.length}
      </span>
    </span>
  );
}

function totalBid(game: PlayerView): number {
  return game.players.reduce((sum, p) => sum + (p.bid ?? 0), 0);
}

/** Every bid at once, right after the reveal: who bid what and how the total compares to the tricks. */
function BidsReveal({ view, game }: { view: RoomView; game: PlayerView }) {
  const total = totalBid(game);
  const tricks = game.cardsInRound;
  const verdict =
    total > tricks
      ? `Hay ${total - tricks} más de las que se pueden ganar: alguien fallará.`
      : total < tricks
        ? `Sobran ${tricks - total}: alguien ganará más de lo que apostó.`
        : 'Cuadran justo con las bazas de la ronda.';
  return (
    <div className="revelacion" role="status">
      <h2>Apuestas de la ronda {game.round}</h2>
      <ul className="apuestas">
        {inPlayOrder(game, game.players).map((p) => (
          <li key={p.id} className={p.id === game.me ? 'yo' : undefined}>
            <OrderBadge game={game} id={p.id} />
            <Avatar name={p.name} index={seatIndex(game, p.id)} playerId={p.id} bot={p.bot} small />
            <span className="n">{p.id === game.me ? 'Tú' : seatName(view, p.id)}</span>
            <b>{p.bid ?? 0}</b>
          </li>
        ))}
      </ul>
      <p>
        Se apostaron <b>{total}</b> de {tricks} {tricks === 1 ? 'baza' : 'bazas'}. {verdict}
      </p>
      <Pause
        view={view}
        label={game.leaderId === game.me ? 'Abres tú' : `Abre ${seatName(view, game.leaderId)}`}
      />
    </div>
  );
}

function PreviousTrick({
  view,
  game,
  trick,
}: {
  view: RoomView;
  game: PlayerView;
  trick: NonNullable<PlayerView['lastTrick']>;
}) {
  const who = (id: string | null) => (id === game.me ? 'Tú' : seatName(view, id));
  const win = trick.plays.find((p) => p.playerId === trick.winnerId);
  const withCard = win ? ` con ${cardLabel(win.card)}` : '';
  const summary = trick.destroyed
    ? 'nadie la ganó: se destruyó'
    : trick.winnerId === game.me
      ? `la ganaste tú${withCard}`
      : `ganó ${who(trick.winnerId)}${withCard}`;
  return (
    <details className="baza-anterior">
      <summary>
        Ver la baza anterior · <b>{summary}</b>
      </summary>
      <div className="fila">
        {trick.plays.map((play) => (
          <div
            key={play.card.id}
            className={`jug mini${play.playerId === trick.winnerId ? ' gana' : ''}`}
          >
            <Card card={play.card} tigressAs={play.tigressAs} small />
            <div className="q">{who(play.playerId)}</div>
          </div>
        ))}
      </div>
    </details>
  );
}

function BidPanel({ view, game, left }: { view: RoomView; game: PlayerView; left: number | null }) {
  const send = useRoom((s) => s.send);
  const [pick, setPick] = useState<number | null>(null);
  const me = game.players.find((p) => p.id === game.me);
  const waiting = game.players.filter((p) => !p.hasBid);
  const done = me?.hasBid ?? false;

  return (
    <div className="apuesta-in">
      <h2>¿Cuántas bazas vas a ganar?</h2>
      <p>
        Ronda {game.round}: mira tu mano y apuesta. Si aciertas ganas 20 puntos por baza; si fallas
        pierdes 10 por cada baza de diferencia.
      </p>
      {!done ? (
        <>
          <fieldset
            className="nums"
            // Balanced rows: one row while it fits, else two of (almost) equal length.
            style={{
              ['--cols' as string]: bidCols(game.cardsInRound + 1, 8),
              ['--cols-m' as string]: bidCols(game.cardsInRound + 1, 6),
            }}
          >
            <legend className="sr-only">Tu apuesta</legend>
            {Array.from({ length: game.cardsInRound + 1 }, (_, n) => (
              <button key={n} type="button" aria-pressed={pick === n} onClick={() => setPick(n)}>
                {n}
              </button>
            ))}
          </fieldset>
          <button
            type="button"
            className="btn t"
            disabled={pick === null}
            onClick={() =>
              pick !== null && send({ type: 'action', action: { type: 'bid', amount: pick } })
            }
          >
            {pick === null ? 'Elige tu apuesta' : `Confirmar apuesta: ${pick}`}
          </button>
        </>
      ) : (
        <p role="status">
          <strong>Apostaste {me?.bid}.</strong> Esperando a los demás…
        </p>
      )}
      <p className="abre-ronda">
        Abre la primera baza:{' '}
        <b>{game.leaderId === game.me ? 'tú' : seatName(view, game.leaderId)}</b>
      </p>
      <div className="quien">
        <span className="sr-only">Orden de juego y quién ya apostó:</span>
        {inPlayOrder(game, game.players).map((p) => (
          <span className="chip" key={p.id}>
            <b className="n-orden">{playOrder(game, p.id)}º</b>{' '}
            {p.id === game.me ? 'Tú' : seatName(view, p.id)} {p.hasBid ? '✓' : '· pensando…'}
          </span>
        ))}
        {left !== null && waiting.length > 0 && (
          <span className="chip" role="timer">
            Cuenta atrás {clock(left)}
          </span>
        )}
      </div>
    </div>
  );
}

function Hand({
  view,
  game,
  onLaunch,
  flying,
  pendingWin,
}: {
  view: RoomView;
  game: PlayerView;
  /** Starts the card's flight to the table from where it sits in the hand. */
  onLaunch: (flight: Flight) => void;
  flying?: string;
  pendingWin: string | null;
}) {
  const hand = useRef<HTMLDivElement>(null);
  const send = useRoom((s) => s.send);
  const [tigress, setTigress] = useState<CardData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  // Juanita's power: the undealt cards open at once when you use it (not on a reload).
  const [showSeen, setShowSeen] = useState(false);
  const hadSeen = useRef(game.seenCards !== null);
  useEffect(() => {
    if (game.seenCards && !hadSeen.current) setShowSeen(true);
    if (!game.seenCards) setShowSeen(false);
    hadSeen.current = game.seenCards !== null;
  }, [game.seenCards]);
  const me = game.players.find((p) => p.id === game.me);
  const myTurn = game.phase === 'playing' && game.turnId === game.me;

  // A new trick or turn clears any pending selection.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on every turn change on purpose
  useEffect(() => {
    setSelected(null);
    setReason('');
  }, [game.trickNumber, game.trick.length, game.phase]);

  function play(card: CardData, tigressAs?: TigressChoice) {
    setSelected(null);
    const el = hand.current?.querySelector(`[data-carta="${CSS.escape(card.id)}"] .carta`);
    if (el) {
      const r = el.getBoundingClientRect();
      onLaunch({
        card,
        tigressAs,
        from: { left: r.left, top: r.top, width: r.width, height: r.height },
      });
    }
    send({
      type: 'action',
      action: tigressAs
        ? { type: 'play_card', cardId: card.id, tigressAs }
        : { type: 'play_card', cardId: card.id },
    });
  }

  function choose(card: CardData) {
    if (!myTurn) return;
    if (!game.legalCardIds.includes(card.id)) {
      setReason(`${cardLabel(card)}: ${illegalReason(game)}`);
      return;
    }
    // On touch screens the first tap picks the card and the second plays it.
    if (coarse() && selected !== card.id) {
      setSelected(card.id);
      return;
    }
    if (card.kind === 'tigress') setTigress(card);
    else play(card);
  }

  const picked = selected ? game.hand.find((c) => c.id === selected) : undefined;
  const hintText =
    game.phase === 'bidding'
      ? game.cardsInRound === 1
        ? 'Repartida 1 carta'
        : `Repartidas ${game.cardsInRound} cartas`
      : myTurn
        ? 'Elige una carta para jugarla'
        : 'Espera tu turno';

  return (
    <section className={`mano${myTurn ? ' turno' : ''}`} aria-label="Tu mano">
      <div className="mano-h">
        <div className="yo">
          <Avatar
            name={seatName(view, game.me)}
            index={seatIndex(game, game.me)}
            playerId={game.me}
            bot={false}
          />
          <div>
            <div className="nom">
              <OrderBadge game={game} id={game.me} />
              {seatName(view, game.me)} <i>· tu mano</i>
              {leads(game, game.me) && (
                <span className="abre" title="Abres la baza">
                  Abres tú
                </span>
              )}
            </div>
            <div className="pis">{hintText}</div>
          </div>
        </div>
        <div className="datos">
          <div className="dato">
            Apuesta <b>{me?.bid ?? '–'}</b>
          </div>
          <div className="dato dato-ganadas">
            Ganadas{' '}
            <b>
              <Won n={(me?.tricksWon ?? 0) - (pendingWin === game.me ? 1 : 0)} />
            </b>
          </div>
          <div className="dato">
            Puntos <b className="l">{me?.score ?? 0}</b>
          </div>
        </div>
      </div>

      <div className="cartas" ref={hand}>
        {game.hand.map((card) => {
          const legal = myTurn && game.legalCardIds.includes(card.id);
          const cls = !myTurn ? 'ver' : legal ? (selected === card.id ? 'sel' : 'si') : 'no';
          return (
            <button
              key={card.id}
              type="button"
              data-carta={card.id}
              style={flying === card.id ? { visibility: 'hidden' } : undefined}
              className={`slot ${cls}`}
              aria-label={`${cardLabel(card)}${legal ? ', jugable' : ''}`}
              aria-disabled={myTurn && !legal}
              title={myTurn && !legal ? illegalReason(game) : undefined}
              onClick={() => choose(card)}
            >
              <Card card={card} />
            </button>
          );
        })}
      </div>
      <HandPowers game={game} />
      <div className="razon" role="status">
        {reason || (picked ? `Toca otra vez ${cardLabel(picked)} para jugarla.` : '')}
      </div>
      {game.seenCards && (
        <details className="plegable">
          <summary className="eti">
            Cartas sin repartir que te mostró Juanita ({game.seenCards.length})
          </summary>
          <div className="fila" style={{ marginTop: 8 }}>
            {sortHand(game.seenCards).map((card) => (
              <Card key={card.id} card={card} small />
            ))}
          </div>
        </details>
      )}

      {showSeen && game.seenCards && (
        <Dialog
          title={`Juanita te muestra las cartas sin repartir (${game.seenCards.length})`}
          onClose={() => setShowSeen(false)}
          wide
        >
          <p>
            Nadie las tiene en la mano esta ronda. Solo las ves tú; puedes volver a mirarlas debajo
            de tu mano.
          </p>
          <div className="fila cartas-vistas">
            {sortHand(game.seenCards).map((card) => (
              <Card key={card.id} card={card} small />
            ))}
          </div>
          <button type="button" className="btn" onClick={() => setShowSeen(false)}>
            Entendido
          </button>
        </Dialog>
      )}

      {tigress && (
        <Dialog title="Juegas la Tigresa" onClose={() => setTigress(null)}>
          <p>¿Cómo cuenta en esta baza? La elección es pública y no se puede cambiar.</p>
          <div className="fila">
            <Card card={tigress} small />
            <button
              type="button"
              className="btn"
              onClick={() => {
                play(tigress, 'pirate');
                setTigress(null);
              }}
            >
              Pirata
            </button>
            <button
              type="button"
              className="btn sec"
              onClick={() => {
                play(tigress, 'escape');
                setTigress(null);
              }}
            >
              Huida
            </button>
          </div>
          <button type="button" className="enlace" onClick={() => setTigress(null)}>
            Cancelar
          </button>
        </Dialog>
      )}
    </section>
  );
}

const HIERARCHY: [string, string, string][] = [
  ['#3F8796', 'Sirena', 'captura al Skull King.'],
  ['#9A4316', 'Skull King', 'vence a Piratas y a todo lo demás, salvo a la Sirena.'],
  ['#761818', 'Pirata', 'vence a Sirenas y a todos los palos.'],
  ['#761818', 'Tigresa', 'se juega como Pirata o como Huida.'],
  ['#17130F', 'Jolly Roger', 'es el triunfo: vence a los otros palos.'],
  [
    '#3D7A34',
    'Loros, Cofres y Mapas',
    'gana la más alta del palo de salida. Si tienes ese palo, síguelo o juega una especial.',
  ],
  ['#F4E9CC', 'Huida', 'nunca gana: úsala para esquivar una baza.'],
];

function moduleLines(modules: string[]): [string, string, string][] {
  const lines: [string, string, string][] = [];
  if (modules.includes('kraken_whale')) {
    lines.push(
      ['#3A2A55', 'Kraken', 'destruye la baza: nadie la gana y no da bonos.'],
      [
        '#DCE6E4',
        'Ballena Blanca',
        'anula las especiales: gana el número más alto de cualquier palo.',
      ],
    );
  }
  if (modules.includes('loot')) {
    lines.push([
      '#5E3D24',
      'Botín',
      'cuenta como Huida. Quien gane la baza se alía con quien lo jugó: +20 a cada uno si ambos aciertan.',
    ]);
  }
  if (modules.includes('pirate_powers')) {
    lines.push([
      '#761818',
      'Poderes de piratas',
      'el Pirata que gana una baza usa su poder (salvo en la última, excepto Harry).',
    ]);
  }
  return lines;
}

export function Scoreboard({ view, game }: { view: RoomView; game: PlayerView }) {
  const ranked = [...game.players].sort((a, b) => b.score - a.score);
  const revealed = game.phase !== 'bidding';
  return (
    <section className="panel" aria-label="Marcador">
      <h3>Marcador</h3>
      <ol className="marc" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {ranked.map((p, i) => (
          <li key={p.id}>
            <span className="p">{i + 1}</span>
            <Avatar name={p.name} index={seatIndex(game, p.id)} playerId={p.id} bot={p.bot} small />
            <span className="n">{p.id === game.me ? 'Tú' : seatName(view, p.id)}</span>
            <span className="s">{p.score}</span>
          </li>
        ))}
      </ol>
      <p className="marc-pie">
        {revealed ? (
          <>
            Apostado <b>{totalBid(game)}</b> de {game.cardsInRound} · baza{' '}
            <b>{Math.min(game.trickNumber, game.cardsInRound)}</b> de {game.cardsInRound}
          </>
        ) : (
          <>
            Las apuestas se ven al revelarse · <b>{game.cardsInRound}</b>{' '}
            {game.cardsInRound === 1 ? 'baza' : 'bazas'} en juego
          </>
        )}
      </p>
    </section>
  );
}

/** The log, for the drawer the header opens. Follows the newest entry. */
export function LogList({ view }: { view: RoomView }) {
  const box = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when a new entry arrives
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [view.log.length]);
  return (
    <div ref={box} className="bit" role="log" aria-live="polite">
      {view.log.map((entry) => (
        <div key={entry.id} className={entry.kind}>
          {entry.text}
        </div>
      ))}
    </div>
  );
}

function Side({ view, game }: { view: RoomView; game: PlayerView }) {
  const wide = typeof matchMedia === 'function' ? matchMedia('(min-width: 981px)').matches : true;
  return (
    <aside className="lado">
      <Scoreboard view={view} game={game} />
      <details className="panel plegable" open={wide}>
        <summary>
          <h3 style={{ display: 'inline' }}>Qué carta gana</h3>
        </summary>
        <ol className="jer" style={{ marginTop: 10 }}>
          {[...HIERARCHY, ...moduleLines(game.modules)].map(([color, name, text]) => (
            <li key={name}>
              <i style={{ background: color }} />
              <span>
                <strong>{name}</strong> {text}
              </span>
            </li>
          ))}
        </ol>
        <p className="nota" style={{ marginTop: 8 }}>
          Las especiales siempre se pueden jugar, tengas o no el palo.
        </p>
      </details>
    </aside>
  );
}
