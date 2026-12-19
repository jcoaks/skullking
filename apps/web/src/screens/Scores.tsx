import type { PlayerView, RoundRow } from '@skullking/engine';
import type { RoomView } from '@skullking/protocol';
import { Avatar, BotTag, clock } from '../components/ui';
import { bonusLabel, seatIndex, seatName } from '../lib/game';
import { useServerNow } from '../lib/useNow';
import { useRoom } from '../store/room';

const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

interface Line {
  label: string;
  points: number;
  /** A bonus earned but not paid because the bid was missed. */
  lost?: boolean;
}

/** Where every point of a round came from: base, each bonus with its origin, alliance and side bet. */
function breakdown(row: RoundRow, game: PlayerView): Line[] {
  const lines: Line[] = [];
  const hit = row.bid === row.won;
  const tricks = game.closedTricks.filter((t) => t.winnerId === row.playerId && !t.destroyed);
  const items = tricks.flatMap((t) => t.bonusItems ?? []);
  const bonusLines = items.map((item) => ({ label: bonusLabel(item), points: item.points }));
  // Tricks stored before bonuses were itemised: show the rest as one line.
  const itemised = items.reduce((sum, i) => sum + i.points, 0);
  if (row.bonus > itemised) bonusLines.push({ label: 'Otros bonos', points: row.bonus - itemised });

  if (row.bid === 0) {
    const r = game.round;
    lines.push(
      hit
        ? { label: `Apuesta 0 cumplida: 10 × ronda ${r}`, points: 10 * r }
        : { label: `Apuesta 0 fallada: −10 × ronda ${r}`, points: -10 * r },
    );
    for (const b of bonusLines) lines.push({ ...b, lost: true });
  } else if (hit) {
    lines.push({
      label: `${row.won} ${row.won === 1 ? 'baza' : 'bazas'} × 20`,
      points: 20 * row.won,
    });
    lines.push(...bonusLines);
  } else {
    const off = Math.abs(row.bid - row.won);
    lines.push({ label: `Falló por ${off}: −10 × ${off}`, points: -10 * off });
    for (const b of bonusLines) lines.push({ ...b, lost: true });
  }
  // Only paid when both partners met their bid, also to one who bid 0.
  if (row.allianceBonus > 0) lines.push({ label: 'Alianza de Botín', points: row.allianceBonus });
  if (row.wager !== 0) lines.push({ label: 'Apuesta lateral de Bribón', points: row.wager });
  return lines;
}

function Breakdown({ row, game }: { row: RoundRow; game: PlayerView }) {
  const lines = breakdown(row, game);
  return (
    <ul className="desglose">
      {lines.map((line, i) => (
        <li key={`${line.label}-${i}`} className={line.lost ? 'perdido' : undefined}>
          <span>
            {line.label}
            {line.lost && ' (perdido: no cumplió)'}
          </span>
          <b>{sign(line.points)}</b>
        </li>
      ))}
    </ul>
  );
}

export function HistoryTable({
  view,
  game,
  compact = false,
}: {
  view: RoomView;
  game: PlayerView;
  /** For the side drawer: no fixed width, only the round's points and the running total. */
  compact?: boolean;
}) {
  const players = game.players;
  return (
    <div className={`tabla${compact ? ' compacta' : ''}`}>
      <table style={compact ? undefined : { minWidth: 120 + players.length * 110 }}>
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
              <th scope="row">{compact ? round.round : `Ronda ${round.round}`}</th>
              {players.map((p) => {
                const row = round.rows.find((r) => r.playerId === p.id);
                return (
                  <td key={p.id} className={row && row.delta >= 0 ? 'mas' : 'menos'}>
                    {row ? (
                      <>
                        {sign(row.delta)}
                        {!compact && (
                          <small
                            style={{ display: 'block', fontWeight: 400, color: 'var(--apagado)' }}
                          >
                            apostó {row.bid} · ganó {row.won}
                          </small>
                        )}
                        <small style={{ display: 'block', fontWeight: 700, color: 'var(--tinta)' }}>
                          {compact ? row.total : `acumulado ${row.total}`}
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
                    {game.players.find((p) => p.id === row.playerId)?.bot && <BotTag />}
                  </div>
                  <div className="det">
                    Apostó {row.bid} · ganó {row.won}
                  </div>
                </div>
              </div>
              <Breakdown row={row} game={game} />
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
            <span className="n">
              {p.id === game.me ? `${p.name} (tú)` : p.name}
              {p.bot && <BotTag />}
            </span>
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
