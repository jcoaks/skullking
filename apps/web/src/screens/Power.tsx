import { cardLabel, type PirateId, type PlayerView } from '@skullking/engine';
import type { RoomView } from '@skullking/protocol';
import { useState } from 'react';
import { Card } from '../components/Card';
import { seatName } from '../lib/game';
import { useRoom } from '../store/room';

export const POWER_NAMES: Record<PirateId, string> = {
  rosie: 'Rosie D’Laney',
  bendt: 'Bendt el Bandido',
  rascal: 'Bribón de Roatán',
  juanita: 'Juanita Jade',
  harry: 'Harry el Gigante',
};

const POWER_TEXT: Record<PirateId, string> = {
  rosie: 'Elige quién abre la siguiente baza (tú también puedes).',
  bendt: 'Roba 2 cartas del mazo sin repartir y luego descarta 2 de tu mano.',
  rascal:
    'Apuesta lateral de 0, 10 o 20 puntos: si cumples tu apuesta los ganas; si fallas, los pierdes.',
  juanita: 'Mira en privado las cartas que no se repartieron esta ronda.',
  harry: 'Sube o baja tu apuesta en 1.',
};

/** What the Pirates in your hand can do, from the bidding on: it counts for the bid and for when to play them. */
export function HandPowers({ game }: { game: PlayerView }) {
  if (!game.modules.includes('pirate_powers')) return null;
  const pirates = game.hand.flatMap((c) => (c.kind === 'pirate' ? [c.pirate] : []));
  if (pirates.length === 0) return null;
  // Only Harry's power works in the last trick of the round (engine: `pendingPowerFor`).
  const lastTrick =
    game.cardsInRound === 1 || (game.phase === 'playing' && game.trickNumber >= game.cardsInRound);
  return (
    <section className="poderes-mano" aria-label="Poderes de tus piratas">
      <p>
        {pirates.length === 1 ? 'El poder de tu pirata' : 'Los poderes de tus piratas'}, si ganas la
        baza con {pirates.length === 1 ? 'él' : 'ellos'}:
      </p>
      <ul>
        {pirates.map((id) => (
          <li key={id}>
            <b>{POWER_NAMES[id]}.</b> {POWER_TEXT[id]}
            {lastTrick && id !== 'harry' && <i> No se activa en la última baza de la ronda.</i>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The pirate power of the trick winner. Everybody else sees who is deciding. */
export function PowerPanel({ view, game }: { view: RoomView; game: PlayerView }) {
  const send = useRoom((s) => s.send);
  const pending = game.pendingPower;
  const [discard, setDiscard] = useState<string[]>([]);
  if (!pending) return null;
  const name = POWER_NAMES[pending.pirate];
  const mine = pending.playerId === game.me;
  const use = (fields: Record<string, unknown>) =>
    send({ type: 'action', action: { type: 'use_power', ...fields } as never });

  if (!mine) {
    return (
      <p className="nota" style={{ color: 'var(--tapete-suave)' }} role="status">
        {seatName(view, pending.playerId)} decide el poder de {name}…
      </p>
    );
  }

  const me = game.players.find((p) => p.id === game.me);
  const bid = me?.bid ?? 0;

  return (
    <div className="apuesta-in" style={{ gap: 12 }}>
      <h2 style={{ fontSize: 32 }}>Poder de {name}</h2>
      <p>{POWER_TEXT[pending.pirate]}</p>

      {pending.pirate === 'rosie' && (
        <div className="fila" style={{ justifyContent: 'center' }}>
          {game.players.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn t"
              onClick={() => use({ target: p.id })}
            >
              {p.id === game.me ? 'Abro yo' : `Abre ${seatName(view, p.id)}`}
            </button>
          ))}
        </div>
      )}

      {pending.pirate === 'bendt' && pending.stage === 'choose' && (
        <button type="button" className="btn t" onClick={() => use({})}>
          Robar 2 cartas
        </button>
      )}

      {pending.pirate === 'bendt' && pending.stage === 'discard' && (
        <>
          <p>Elige 2 cartas para descartar ({discard.length}/2).</p>
          <div className="fila" style={{ justifyContent: 'center' }}>
            {game.hand.map((card) => {
              const on = discard.includes(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Descartar ${cardLabel(card)}`}
                  style={{
                    padding: 0,
                    border: 0,
                    background: 'none',
                    cursor: 'pointer',
                    transform: on ? 'translateY(-10px)' : undefined,
                    outline: on ? '3px solid var(--laton)' : undefined,
                    borderRadius: 7,
                  }}
                  onClick={() =>
                    setDiscard((d) =>
                      d.includes(card.id)
                        ? d.filter((x) => x !== card.id)
                        : d.length < 2
                          ? [...d, card.id]
                          : d,
                    )
                  }
                >
                  <Card card={card} small />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="btn t"
            disabled={discard.length !== 2}
            onClick={() => {
              use({ discard });
              setDiscard([]);
            }}
          >
            Descartar
          </button>
        </>
      )}

      {pending.pirate === 'rascal' && (
        <div className="fila" style={{ justifyContent: 'center' }}>
          {[0, 10, 20].map((w) => (
            <button key={w} type="button" className="btn t" onClick={() => use({ wager: w })}>
              {w === 0 ? 'Sin apuesta lateral' : `${w} puntos`}
            </button>
          ))}
        </div>
      )}

      {pending.pirate === 'juanita' && (
        <button type="button" className="btn t" onClick={() => use({})}>
          Mirar las cartas sin repartir
        </button>
      )}

      {pending.pirate === 'harry' && (
        <div className="fila" style={{ justifyContent: 'center' }}>
          {[-1, 0, 1].map((d) => {
            const next = Math.max(0, Math.min(game.cardsInRound, bid + d));
            return (
              <button
                key={d}
                type="button"
                className="btn t"
                disabled={d !== 0 && next === bid}
                onClick={() => use({ delta: d })}
              >
                {d === 0 ? `Dejarla en ${bid}` : `Apuesta ${next}`}
              </button>
            );
          })}
        </div>
      )}

      {pending.stage === 'choose' && (
        <button
          type="button"
          className="enlace"
          style={{ color: 'var(--tapete-suave)' }}
          onClick={() => use({ skip: true })}
        >
          Renunciar al poder
        </button>
      )}
    </div>
  );
}
