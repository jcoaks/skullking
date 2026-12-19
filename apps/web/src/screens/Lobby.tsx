import type { RoomConfig, RoomView } from '@skullking/protocol';
import { useState } from 'react';
import { Avatar } from '../components/ui';
import { useRoom } from '../store/room';

const BID_TIMERS: (number | null)[] = [null, 30, 60, 90];
const TURN_TIMERS: (number | null)[] = [null, 20, 30, 60];
const timerLabel = (v: number | null) => (v === null ? 'Sin tiempo' : `${v} s`);

export function Lobby({ view }: { view: RoomView }) {
  const send = useRoom((s) => s.send);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const isHost = view.hostId === view.you;
  const me = view.seats.find((s) => s.id === view.you);
  const humans = view.seats.filter((s) => !s.bot);
  const total = humans.length + view.config.bots;
  const canStart = total >= view.minSeats && total <= view.maxSeats;

  const configure = (config: Partial<RoomConfig>) => send({ type: 'configure', config });

  async function copy(kind: 'code' | 'link') {
    const text = kind === 'code' ? view.code : `${location.origin}/sala/${view.code}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be blocked; the code is still visible on screen.
    }
    setCopied(kind);
    setTimeout(() => setCopied(null), 2000);
  }

  const empty = Math.max(0, view.minSeats - total);

  return (
    <div>
      <div className="sala-grid">
        <div className="izq">
          <div className="pila" style={{ gap: 6 }}>
            <h1 style={{ fontWeight: 900, fontSize: 56, lineHeight: 1 }}>Sala de espera</h1>
            <p className="nota" style={{ fontStyle: 'normal' }}>
              Comparte el código con tu tripulación. Los bots completan la mesa hasta{' '}
              {view.maxSeats} asientos.
            </p>
          </div>

          <div className="codigo-caja">
            <div>
              <div className="eti">Código de la sala</div>
              <div className="cod">
                <span className="sr-only">Código {view.code.split('').join(' ')}. </span>
                {view.code}
              </div>
            </div>
            <div className="fila">
              <button type="button" className="btn sec peq" onClick={() => copy('code')}>
                {copied === 'code' ? 'Código copiado' : 'Copiar código'}
              </button>
              <button type="button" className="btn sec peq" onClick={() => copy('link')}>
                {copied === 'link' ? 'Enlace copiado' : 'Copiar enlace'}
              </button>
            </div>
          </div>

          <div className="pila" style={{ gap: 12 }}>
            <div className="eti">
              Jugadores · {total} de {view.maxSeats}
            </div>
            {humans.map((seat, i) => (
              <div className="asiento" key={seat.id}>
                <Avatar name={seat.name} index={i} playerId={seat.id} bot={false} />
                <div className="nom">
                  {seat.name}
                  {seat.id === view.you && <span className="nota"> (tú)</span>}
                </div>
                {!seat.connected ? (
                  <span className="tag off">Desconectado</span>
                ) : seat.host ? (
                  <span className="tag host">Anfitrión</span>
                ) : seat.ready ? (
                  <span className="tag">Listo</span>
                ) : (
                  <span className="tag off">Esperando</span>
                )}
                {isHost && !seat.host && (
                  <button
                    type="button"
                    className="btn sec peq"
                    onClick={() => send({ type: 'kick', playerId: seat.id })}
                    aria-label={`Expulsar a ${seat.name}`}
                  >
                    Expulsar
                  </button>
                )}
              </div>
            ))}
            {Array.from({ length: view.config.bots }, (_, i) => (
              // Bots only get a seat when the game starts; here they are a counter.
              <div className="asiento" key={`bot-${i + 1}`}>
                <Avatar name="Bot" index={humans.length + i} bot />
                <div className="nom">Bot</div>
                <span className="tag">Listo</span>
              </div>
            ))}
            {Array.from({ length: empty }, (_, i) => (
              <div className="asiento vacio" key={`vacio-${i + 1}`}>
                <span className="dob" style={{ borderStyle: 'dashed', boxShadow: 'none' }} />
                <div className="nom">Esperando jugador…</div>
              </div>
            ))}
          </div>
        </div>

        <aside className="panel">
          <h2>Ajustes de la partida</h2>

          <Setting label="Número de rondas">
            <div className="opciones">
              {([5, 10] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  className="opcion"
                  aria-pressed={view.config.rounds === n}
                  disabled={!isHost}
                  onClick={() => configure({ rounds: n })}
                >
                  {n === 5 ? '5 · rápida' : '10 · clásica'}
                </button>
              ))}
            </div>
          </Setting>

          <Setting label="Bots en la mesa">
            <div className="fila">
              <button
                type="button"
                className="btn sec peq"
                disabled={!isHost || view.config.bots <= 0}
                aria-label="Quitar un bot"
                onClick={() => configure({ bots: view.config.bots - 1 })}
              >
                −
              </button>
              <strong style={{ fontFamily: 'var(--numeros)', fontSize: 28 }}>
                {view.config.bots}
              </strong>
              <button
                type="button"
                className="btn sec peq"
                disabled={!isHost || humans.length + view.config.bots >= view.maxSeats}
                aria-label="Añadir un bot"
                onClick={() => configure({ bots: view.config.bots + 1 })}
              >
                +
              </button>
            </div>
          </Setting>

          <Setting label="Tiempo para apostar">
            <div className="opciones">
              {BID_TIMERS.map((t) => (
                <button
                  key={String(t)}
                  type="button"
                  className="opcion"
                  aria-pressed={view.config.bidTimer === t}
                  disabled={!isHost}
                  onClick={() => configure({ bidTimer: t as RoomConfig['bidTimer'] })}
                >
                  {timerLabel(t)}
                </button>
              ))}
            </div>
          </Setting>

          <Setting label="Tiempo por jugada">
            <div className="opciones">
              {TURN_TIMERS.map((t) => (
                <button
                  key={String(t)}
                  type="button"
                  className="opcion"
                  aria-pressed={view.config.turnTimer === t}
                  disabled={!isHost}
                  onClick={() => configure({ turnTimer: t as RoomConfig['turnTimer'] })}
                >
                  {timerLabel(t)}
                </button>
              ))}
            </div>
          </Setting>

          <Setting label="Módulos">
            <div className="opciones">
              {(
                [
                  ['kraken_whale', 'Kraken y Ballena'],
                  ['loot', 'Botín'],
                  ['pirate_powers', 'Poderes de piratas'],
                ] as const
              ).map(([id, label]) => {
                const on = view.config.modules.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    className="opcion"
                    aria-pressed={on}
                    disabled={!isHost}
                    onClick={() =>
                      configure({
                        modules: on
                          ? view.config.modules.filter((m) => m !== id)
                          : [...view.config.modules, id],
                      })
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </Setting>

          {!isHost && <p className="nota">Solo el anfitrión cambia los ajustes.</p>}

          <div className="pila" style={{ marginTop: 18 }}>
            {isHost ? (
              <button
                type="button"
                className="btn"
                disabled={!canStart}
                onClick={() => send({ type: 'start' })}
              >
                {canStart ? 'Empezar partida' : 'Esperando jugadores…'}
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                aria-pressed={me?.ready ?? false}
                onClick={() => send({ type: 'set_ready', ready: !me?.ready })}
              >
                {me?.ready ? 'Ya estoy listo' : 'Estoy listo'}
              </button>
            )}
            {isHost && !canStart && (
              <p className="nota">Hacen falta {view.minSeats} asientos: suma jugadores o bots.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Setting({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ajuste">
      <div className="eti">{label}</div>
      {children}
    </div>
  );
}
