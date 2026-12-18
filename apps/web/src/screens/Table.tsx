import {
  type Card as CardData,
  cardLabel,
  leadSuit,
  type PlayerView,
  suitLabel,
  type TigressChoice,
} from '@skullking/engine';
import type { RoomView } from '@skullking/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Card } from '../components/Card';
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
import { useRoom } from '../store/room';
import { PowerPanel } from './Power';
import { HistoryTable } from './Scores';

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function Table({ view, game }: { view: RoomView; game: PlayerView }) {
  const rivals = game.players.filter((p) => p.id !== game.me);
  const pausedIds = view.paused?.playerIds ?? [];
  return (
    <div className="mesa-grid">
      <div className={`col fase-${game.phase}`}>
        <section className="rivales" aria-label="Rivales">
          {rivals.map((p) => {
            const turn = game.phase === 'playing' && game.turnId === p.id;
            const seat = view.seats.find((s) => s.id === p.id);
            const away = pausedIds.includes(p.id) || seat?.connected === false;
            const revealed = game.phase !== 'bidding';
            const note = away
              ? 'Desconectado'
              : game.phase === 'bidding'
                ? p.hasBid
                  ? 'Ya apostó'
                  : 'Pensando su apuesta…'
                : turn
                  ? 'Jugando…'
                  : `${p.cardsInHand} ${p.cardsInHand === 1 ? 'carta' : 'cartas'} en mano`;
            return (
              <div
                key={p.id}
                className={`rival${turn ? ' turno' : ''}${away ? ' fuera' : ''}`}
                data-testid={`rival-${p.id}`}
              >
                <Avatar name={p.name} index={seatIndex(game, p.id)} playerId={p.id} bot={p.bot} />
                <div className="inf">
                  <div className="nom">
                    <OrderBadge game={game} id={p.id} />
                    <span className="nom-txt">{p.name}</span>
                    {p.id === game.dealerId && (
                      <span className="ins" title="Reparte esta ronda">
                        R
                      </span>
                    )}
                    {p.bot && !p.name.startsWith('Bot ') && <span className="ins">Bot</span>}
                    {leads(game, p.id) && (
                      <span className="abre" title="Abre la baza">
                        Abre
                      </span>
                    )}
                  </div>
                  <div className="pis">{note}</div>
                </div>
                <div className="num" title="Bazas ganadas / apuesta">
                  <b>{revealed ? `${p.tricksWon} / ${p.bid ?? 0}` : '–'}</b>
                  <span>{revealed ? 'ganadas / apuesta' : 'apuesta oculta'}</span>
                </div>
              </div>
            );
          })}
        </section>

        <Felt view={view} game={game} />
        <Hand view={view} game={game} />
      </div>
      <Side view={view} game={game} />
    </div>
  );
}

function Felt({ view, game }: { view: RoomView; game: PlayerView }) {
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
          <div className="fila" style={{ justifyContent: 'center' }}>
            <span className="chip">
              Triunfo · <b>Jolly Roger</b>
            </span>
            {lead && (
              <span className="chip">
                Palo de salida · <b>{suitLabel(lead)}</b>
              </span>
            )}
            {game.phase !== 'bids_revealed' && (
              <span
                className="chip"
                title="Suma de todas las apuestas frente a las bazas de la ronda"
              >
                Apostado · <b>{totalBid(game)}</b> de {game.cardsInRound}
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
            className={`jugadas${resolved ? ' resuelta' : ''}${destroyed ? ' destruida' : ''}`}
          >
            <AnimatePresence initial={false}>
              {game.trick.map((play, index) => (
                <motion.div
                  key={`${game.round}-${game.trickNumber}-${play.card.id}`}
                  className={`jug${winnerId === play.playerId ? ' gana' : ''}`}
                  initial={{ opacity: 0, y: -24, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.22 }}
                >
                  {winnerId === play.playerId && <span className="sello-gana">Gana</span>}
                  <div className="marco">
                    <Card card={play.card} tigressAs={play.tigressAs} />
                  </div>
                  <div className="q">
                    {play.playerId === game.me ? 'Tú' : seatName(view, play.playerId)}
                    {index === 0 && <span className="abrio"> · abrió</span>}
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
          {game.phase === 'trick_done' && game.trickNumber < game.cardsInRound && (
            <p className="siguiente-abre">
              Abre la siguiente:{' '}
              <b>{game.leaderId === game.me ? 'tú' : seatName(view, game.leaderId)}</b>
            </p>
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
      <p>
        Abre la primera baza:{' '}
        <b>{game.leaderId === game.me ? 'tú' : seatName(view, game.leaderId)}</b>
      </p>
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
          <fieldset className="nums">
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

function Hand({ view, game }: { view: RoomView; game: PlayerView }) {
  const send = useRoom((s) => s.send);
  const [tigress, setTigress] = useState<CardData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState('');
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
          <div className="dato">
            Ganadas <b>{me?.tricksWon ?? 0}</b>
          </div>
          <div className="dato">
            Puntos <b className="l">{me?.score ?? 0}</b>
          </div>
        </div>
      </div>

      <div className="cartas">
        {game.hand.map((card) => {
          const legal = myTurn && game.legalCardIds.includes(card.id);
          const cls = !myTurn ? 'ver' : legal ? (selected === card.id ? 'sel' : 'si') : 'no';
          return (
            <button
              key={card.id}
              type="button"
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
      <div className="razon" role="status">
        {reason || (picked ? `Toca otra vez ${cardLabel(picked)} para jugarla.` : '')}
      </div>
      {game.seenCards && (
        <details className="plegable">
          <summary className="eti">
            Cartas sin repartir que te mostró Juanita ({game.seenCards.length})
          </summary>
          <div className="fila" style={{ marginTop: 8 }}>
            {game.seenCards.map((card) => (
              <Card key={card.id} card={card} small />
            ))}
          </div>
        </details>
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
  ['#9CCFC4', 'Sirena', 'captura al Skull King.'],
  ['#C4561A', 'Skull King', 'vence a Piratas y a todo lo demás, salvo a la Sirena.'],
  ['#5E1414', 'Pirata', 'vence a Sirenas y a todos los palos.'],
  [
    'linear-gradient(to bottom right, #5E1414 38%, #F4E9CC 62%)',
    'Tigresa',
    'se juega como Pirata o como Huida.',
  ],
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
      '#E3B84F',
      'Botín',
      'cuenta como Huida. Quien gane la baza se alía con quien lo jugó: +20 a cada uno si ambos aciertan.',
    ]);
  }
  if (modules.includes('pirate_powers')) {
    lines.push([
      '#5E1414',
      'Poderes de piratas',
      'el Pirata que gana una baza usa su poder (salvo en la última, excepto Harry).',
    ]);
  }
  return lines;
}

export function Scoreboard({ view, game }: { view: RoomView; game: PlayerView }) {
  const ranked = [...game.players].sort((a, b) => b.score - a.score);
  const [sheet, setSheet] = useState(false);
  return (
    <section className="panel" aria-label="Marcador">
      <div className="marc-h">
        <h3>Marcador</h3>
        <button type="button" className="enlace" onClick={() => setSheet(true)}>
          Ver tabla de puntos
        </button>
      </div>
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
      {sheet && (
        <Dialog title="Tabla de puntos" wide onClose={() => setSheet(false)}>
          {game.history.length === 0 ? (
            <p>Todavía no ha terminado ninguna ronda.</p>
          ) : (
            <HistoryTable view={view} game={game} />
          )}
          <button type="button" className="btn sec" onClick={() => setSheet(false)}>
            Cerrar
          </button>
        </Dialog>
      )}
    </section>
  );
}

function Side({ view, game }: { view: RoomView; game: PlayerView }) {
  const logBox = useRef<HTMLDivElement>(null);
  const [logOpen, setLogOpen] = useState(false);
  const wide = typeof matchMedia === 'function' ? matchMedia('(min-width: 981px)').matches : true;
  const latest = view.log.at(-1);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when a new entry arrives or it opens
  useEffect(() => {
    const box = logBox.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [view.log.length, logOpen]);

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
      </details>
      {/* Closed by default: the last entry shows under the title. */}
      <details
        className="panel plegable"
        open={logOpen}
        onToggle={(e) => setLogOpen(e.currentTarget.open)}
      >
        <summary>
          <h3 style={{ display: 'inline' }}>Bitácora</h3>{' '}
          <span className="bit-n">({view.log.length})</span>
          {!logOpen && latest && <span className="bit-ultima">{latest.text}</span>}
        </summary>
        <div ref={logBox} className="bit" role="log" aria-live="polite" style={{ marginTop: 10 }}>
          {view.log.map((entry) => (
            <div key={entry.id} className={entry.kind}>
              {entry.text}
            </div>
          ))}
        </div>
      </details>
    </aside>
  );
}
