import type { PlayerView, RoundRow } from '@skullking/engine';
import type { RoomView } from '@skullking/protocol';
import { Avatar, clock } from '../components/ui';
import { seatIndex, seatName } from '../lib/game';
import { useServerNow } from '../lib/useNow';
import { useRoom } from '../store/room';

const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

function detail(row: RoundRow): string {
  const parts = [`Apostó ${row.bid} · ganó ${row.won}`];
  const hit = row.bid === row.won;
  if (row.bonus > 0) parts.push(hit ? `bonos +${row.bonus}` : `sin bonos (+${row.bonus} perdidos)`);
  if (row.allianceBonus > 0) parts.push(`alianza +${row.allianceBonus}`);
  if (row.wager !== 0) parts.push(`apuesta lateral de Rascal ${sign(row.wager)}`);
  const base = row.delta - row.wager;
  if (row.bid !== row.won) parts.push(`falló por ${Math.abs(row.bid - row.won)}: ${sign(base)}`);
  return parts.join(' · ');
}

export function HistoryTable({ view, game }: { view: RoomView; game: PlayerView }) {
  const players = game.players;
  return (
    <div className="tabla">
      <table style={{ minWidth: 120 + players.length * 110 }}>
        <thead>
          <tr>
            <th scope="col">Ronda</th>
            {players.map((p) => (
              <th scope="col" key={p.id}>
                {seatName(view, p.id)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {game.history.map((round) => (
            <tr key={round.round}>
              <th scope="row">Ronda {round.round}</th>
              {players.map((p) => {
                const row = round.rows.find((r) => r.playerId === p.id);
                return (
                  <td key={p.id} className={row && row.delta >= 0 ? 'mas' : 'menos'}>
                    {row ? (
                      <>
                        {sign(row.delta)}
                        <small
                          style={{ display: 'block', fontWeight: 400, color: 'var(--apagado)' }}
                        >
                          apostó {row.bid} · ganó {row.won}
                        </small>
                        <small style={{ display: 'block', fontWeight: 700, color: 'var(--tinta)' }}>
                          acumulado {row.total}
                        </small>
                      </>
                    ) : (
                      '–'
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {players.map((p) => (
              <td key={p.id}>{p.score}</td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Score sheet after each round. Everybody acknowledges to move on. */
export function ScoreSheet({ view, game }: { view: RoomView; game: PlayerView }) {
  const send = useRoom((s) => s.send);
  const last = game.history.at(-1);
  const rows = last?.rows ?? [];
  const acked = game.ackedBy.includes(game.me);
  const pending = game.players.filter((p) => !p.bot && !game.ackedBy.includes(p.id));
  const isLast = game.round >= game.rounds;
  const now = useServerNow();
  const left = view.deadline ? view.deadline - now : null;

  return (
    <div>
      <div className="cabecera-puntos">
        <div>
          <h2>Fin de la ronda {game.round}</h2>
          <p className="nota">
            {isLast
              ? 'Era la última ronda.'
              : `Siguiente: ronda ${game.round + 1} de ${game.rounds}.`}
            {left !== null && <span role="timer"> Sigue sola en {clock(left)}.</span>}
          </p>
        </div>
        <button
          type="button"
          className="btn"
          disabled={acked}
          onClick={() => send({ type: 'action', action: { type: 'ack_round' } })}
        >
          {acked ? 'Esperando a los demás…' : isLast ? 'Ver resultados' : 'Siguiente ronda'}
        </button>
      </div>
      {acked && pending.length > 0 && (
        <p className="nota" role="status" style={{ marginBottom: 14 }}>
          Faltan por seguir: {pending.map((p) => seatName(view, p.id)).join(', ')}.
        </p>
      )}

      <div className="res">
        {rows.map((row) => {
          const hit = row.delta > 0;
          return (
            <div className={`r${row.bid === row.won ? ' ok' : ''}`} key={row.playerId}>
              <div className="cab">
                <Avatar
                  name={seatName(view, row.playerId)}
                  index={seatIndex(game, row.playerId)}
                  playerId={row.playerId}
                  bot={game.players.find((p) => p.id === row.playerId)?.bot}
                />
                <div>
                  <div className="nom">
                    {row.playerId === game.me ? 'Tú' : seatName(view, row.playerId)}
                  </div>
                  <div className="det">{detail(row)}</div>
                </div>
              </div>
              <div className="pie">
                <div className={`d ${hit ? 'mas' : 'menos'}`}>{sign(row.delta)}</div>
                <div className="tot">
                  Total <b>{row.total}</b>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <HistoryTable view={view} game={game} />
    </div>
  );
}

export function Final({ view, game }: { view: RoomView; game: PlayerView }) {
  const send = useRoom((s) => s.send);
  const ranked = [...game.players].sort((a, b) => b.score - a.score);
  const names = game.winners.map((id) => seatName(view, id));
  const isHost = view.hostId === view.you;
  const hits = (id: string) =>
    game.history.filter((h) => h.rows.find((r) => r.playerId === id && r.bid === r.won)).length;
  const bestRound = game.history
    .flatMap((h) => h.rows.map((r) => ({ ...r, round: h.round })))
    .sort((a, b) => b.delta - a.delta)[0];
  const mostHits = [...game.players].sort((a, b) => hits(b.id) - hits(a.id))[0];

  return (
    <div>
      <div className="cabecera-puntos">
        <img className="trofeo" src="/art/estados/trofeo.png" alt="" aria-hidden="true" />
        <div style={{ flex: 1 }}>
          <h2>Fin de la partida</h2>
          <p className="nota" role="status" style={{ fontSize: 20, fontStyle: 'normal' }}>
            {names.length > 1 ? 'Ganan ' : 'Gana '}
            <strong>{names.join(' y ')}</strong> con {ranked[0]?.score} puntos.
          </p>
        </div>
        {isHost ? (
          <button type="button" className="btn" onClick={() => send({ type: 'new_game' })}>
            Jugar otra partida
          </button>
        ) : (
          <p className="nota">Esperando al anfitrión para otra partida…</p>
        )}
      </div>

      <ol className="podio" style={{ listStyle: 'none', padding: 0 }}>
        {ranked.map((p, i) => (
          <li key={p.id} className={`fila-p${game.winners.includes(p.id) ? ' gana' : ''}`}>
            <span className="pos">{i + 1}</span>
            <Avatar name={p.name} index={seatIndex(game, p.id)} playerId={p.id} bot={p.bot} />
            <span className="n">{p.id === game.me ? `${p.name} (tú)` : p.name}</span>
            <span className="s">{p.score}</span>
          </li>
        ))}
      </ol>

      {bestRound && mostHits && (
        <p className="nota" style={{ marginBottom: 16 }}>
          Mejor ronda: {seatName(view, bestRound.playerId)} con {sign(bestRound.delta)} en la ronda{' '}
          {bestRound.round}. Más apuestas exactas: {mostHits.name} ({hits(mostHits.id)}).
        </p>
      )}
      <HistoryTable view={view} game={game} />
    </div>
  );
}
