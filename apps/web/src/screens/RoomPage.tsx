import { roomCodeSchema } from '@skullking/protocol';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Drawer, PanelButton, PanelIcon, type PanelId } from '../components/Panels';
import { Shell } from '../components/Shell';
import { clock, Dialog } from '../components/ui';
import { ApiError, fetchRoomInfo } from '../lib/api';
import { loadName, loadSeat, saveName } from '../lib/session';
import { useServerNow } from '../lib/useNow';
import { useRoom } from '../store/room';
import { Lobby } from './Lobby';
import { Final, HistoryTable, ScoreSheet } from './Scores';
import { LogList, Table } from './Table';

export function RoomPage() {
  const params = useParams();
  const parsed = roomCodeSchema.safeParse(params.code ?? '');
  if (!parsed.success) {
    return <Problem title="Código no válido" text="Un código de sala tiene 6 letras y números." />;
  }
  return <Room code={parsed.data} />;
}

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <Shell>
      <main className="principal">
        <div className="panel pila" style={{ maxWidth: 520 }}>
          <h2>{title}</h2>
          <p>{text}</p>
          <Link className="btn" to="/">
            Volver al inicio
          </Link>
        </div>
      </main>
    </Shell>
  );
}

function Room({ code }: { code: string }) {
  const { link, view, closed, rejection, connect, disconnect } = useRoom();
  const hasSeat = loadSeat(code) !== null;
  const [needName, setNeedName] = useState(!hasSeat);

  // biome-ignore lint/correctness/useExhaustiveDependencies: connect once per room code
  useEffect(() => {
    if (hasSeat) connect(code);
    return () => disconnect();
  }, [code]);

  // The server says our saved seat is gone: ask for a name instead.
  useEffect(() => {
    if (rejection?.code === 'bad_token') {
      disconnect();
      setNeedName(true);
    }
  }, [rejection, disconnect]);

  if (closed === 'kicked') {
    return <Problem title="Te sacaron de la mesa" text="El anfitrión te expulsó de la sala." />;
  }
  if (closed === 'replaced') {
    return (
      <Problem
        title="Sala abierta en otra ventana"
        text="Esta sala se abrió en otra pestaña o dispositivo. Vuelve a entrar aquí si quieres seguir en esta ventana."
      />
    );
  }
  if (closed === 'left') {
    return (
      <Problem title="Saliste de la sala" text="Puedes volver con el código si la partida sigue." />
    );
  }
  if (closed === 'room_closed') {
    return <Problem title="La sala se cerró" text="Esta sala ya no existe." />;
  }
  if (closed === 'rejected' && rejection) {
    return <Problem title="No pudiste entrar" text={rejection.message} />;
  }

  if (needName && !view) {
    return (
      <JoinForm
        code={code}
        onJoin={(name) => {
          setNeedName(false);
          connect(code, name);
        }}
      />
    );
  }

  if (!view) {
    return (
      <Shell>
        <main className="principal">
          <p role="status">Conectando con la mesa…</p>
        </main>
      </Shell>
    );
  }

  return <RoomScreen link={link} />;
}

function JoinForm({ code, onJoin }: { code: string; onJoin: (name: string) => void }) {
  const [name, setName] = useState(loadName);
  const [state, setState] = useState<
    { kind: 'loading' } | { kind: 'ok' } | { kind: 'problem'; title: string; text: string }
  >({ kind: 'loading' });

  useEffect(() => {
    let alive = true;
    fetchRoomInfo(code).then(
      (info) => {
        if (!alive) return;
        if (!info) {
          setState({
            kind: 'problem',
            title: 'No encontramos esa sala',
            text: 'Revisa el código o pide un enlace nuevo al anfitrión.',
          });
        } else if (info.status !== 'lobby') {
          setState({
            kind: 'problem',
            title: 'La partida ya empezó',
            text: 'Solo puedes volver a una partida en curso desde el mismo navegador donde te sentaste.',
          });
        } else if (!info.joinable) {
          setState({ kind: 'problem', title: 'Sala llena', text: 'La mesa ya tiene 8 jugadores.' });
        } else setState({ kind: 'ok' });
      },
      (e) =>
        alive &&
        setState({
          kind: 'problem',
          title: 'Sin conexión',
          text: e instanceof ApiError ? e.message : 'No se pudo consultar la sala',
        }),
    );
    return () => {
      alive = false;
    };
  }, [code]);

  if (state.kind === 'problem') return <Problem title={state.title} text={state.text} />;

  const clean = name.trim();
  function submit(event: FormEvent) {
    event.preventDefault();
    if (clean.length < 2) return;
    saveName(clean);
    onJoin(clean);
  }

  return (
    <Shell>
      <main className="principal">
        <form className="panel pila" style={{ maxWidth: 520 }} onSubmit={submit}>
          <h2>Unirte a la sala {code}</h2>
          <div className="campo">
            <label className="eti" htmlFor="nombre-sala">
              Tu nombre en la mesa
            </label>
            <input
              id="nombre-sala"
              value={name}
              maxLength={20}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <button
            className="btn"
            type="submit"
            disabled={state.kind === 'loading' || clean.length < 2}
          >
            Entrar a la mesa
          </button>
        </form>
      </main>
    </Shell>
  );
}

function RoomScreen({ link }: { link: string }) {
  const view = useRoom((s) => s.view);
  const notice = useRoom((s) => s.notice);
  const dismiss = useRoom((s) => s.dismissNotice);
  const leave = useRoom((s) => s.leave);
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [panel, setPanel] = useState<PanelId | null>(null);
  const toggle = (id: PanelId) => setPanel((open) => (open === id ? null : id));

  useTurnTitle(view);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(dismiss, 5000);
    return () => clearTimeout(id);
  }, [notice, dismiss]);

  if (!view) return null;
  const game = view.game;
  const playing = view.status !== 'lobby';
  const atTable = !!game && playing;

  return (
    <Shell
      compact
      right={
        <>
          <span className="chip solo-ancho">
            Sala <b>{view.code}</b>
          </span>
          {game && view.status !== 'lobby' && (
            <span className="chip inv" title={`Ronda ${game.round} de ${game.rounds}`}>
              Ronda {game.round}/{game.rounds}
            </span>
          )}
          {atTable && (
            <>
              <PanelButton id="puntos" open={panel === 'puntos'} onToggle={toggle}>
                Tabla de puntos
              </PanelButton>
              <PanelButton id="bitacora" open={panel === 'bitacora'} onToggle={toggle}>
                Bitácora <span className="cuantas">({view.log.length})</span>
              </PanelButton>
            </>
          )}
          <a
            className={atTable ? 'btn-panel' : 'btn sec peq'}
            href="/reglas"
            target="_blank"
            rel="noreferrer"
          >
            {atTable && <PanelIcon id="reglas" />}
            Reglas
          </a>
          <button type="button" className="btn sec peq" onClick={() => setConfirm(true)}>
            Salir
          </button>
        </>
      }
    >
      {link === 'reconnecting' && (
        <div className="aviso-red" role="alert">
          Se perdió la conexión. Reconectando…
        </div>
      )}
      <main className="principal">
        {notice && (
          <p className="error" role="alert" style={{ marginBottom: 14 }}>
            {notice.message}
          </p>
        )}
        {view.paused && <PauseNotice view={view} />}
        {view.status === 'lobby' && <Lobby view={view} />}
        {game && view.status === 'playing' && game.phase === 'round_scored' && (
          <ScoreSheet view={view} game={game} />
        )}
        {game && view.status === 'playing' && game.phase !== 'round_scored' && (
          <Table view={view} game={game} />
        )}
        {game && view.status === 'game_over' && <Final view={view} game={game} />}
      </main>

      {atTable && game && panel === 'puntos' && (
        <Drawer
          title="Tabla de puntos"
          wide={game.players.length > 4}
          onClose={() => setPanel(null)}
        >
          {game.history.length === 0 ? (
            <p>Todavía no ha terminado ninguna ronda.</p>
          ) : (
            <HistoryTable view={view} game={game} compact />
          )}
        </Drawer>
      )}
      {atTable && panel === 'bitacora' && (
        <Drawer title="Bitácora" onClose={() => setPanel(null)}>
          <LogList view={view} />
        </Drawer>
      )}
      {atTable && (
        <nav className="barra-movil" aria-label="Secciones de la mesa">
          <button type="button" aria-pressed={panel === null} onClick={() => setPanel(null)}>
            Mesa
          </button>
          <button type="button" aria-pressed={panel === 'puntos'} onClick={() => toggle('puntos')}>
            Puntos
          </button>
          <button
            type="button"
            aria-pressed={panel === 'bitacora'}
            onClick={() => toggle('bitacora')}
          >
            Bitácora
          </button>
          <a href="/reglas" target="_blank" rel="noreferrer">
            Reglas
          </a>
        </nav>
      )}

      {confirm && (
        <Dialog title="¿Salir de la sala?" onClose={() => setConfirm(false)}>
          <p>
            {playing
              ? 'La partida sigue sin ti: un bot ocupará tu asiento y no podrás volver.'
              : 'Dejarás tu asiento en la sala de espera.'}
          </p>
          <div className="fila">
            <button
              type="button"
              className="btn"
              onClick={() => {
                leave();
                navigate('/');
              }}
            >
              Salir
            </button>
            <button type="button" className="btn sec" onClick={() => setConfirm(false)}>
              Seguir jugando
            </button>
          </div>
        </Dialog>
      )}
    </Shell>
  );
}

function PauseNotice({ view }: { view: NonNullable<ReturnType<typeof useRoom.getState>['view']> }) {
  const send = useRoom((s) => s.send);
  const now = useServerNow(1000);
  const paused = view.paused;
  if (!paused) return null;
  const names = paused.playerIds
    .map((id) => view.seats.find((s) => s.id === id)?.name ?? '?')
    .join(', ');
  const left = paused.canEndAt - now;
  // Anyone may end the game when the host is the one who dropped.
  const isHost = view.hostId === view.you || paused.playerIds.includes(view.hostId);
  return (
    <div className="aviso-pausa" role="status">
      <span>
        Partida en pausa: {names} se desconectó. Esperando a que vuelva.
        {left > 0 && isHost && ` Podrás terminarla en ${clock(left)}.`}
      </span>
      {isHost && (
        <button
          type="button"
          className="btn sec peq"
          disabled={left > 0}
          onClick={() => send({ type: 'end_game' })}
        >
          Terminar partida
        </button>
      )}
    </div>
  );
}

const TITLE = 'Skull King Online';

/** Marks the browser tab while the game waits for you, so a player in another tab notices. */
function useTurnTitle(view: ReturnType<typeof useRoom.getState>['view']) {
  const game = view?.status === 'playing' ? view.game : null;
  const me = game?.players.find((p) => p.id === game.me);
  const waitingForMe =
    !!game &&
    !view?.paused &&
    ((game.phase === 'bidding' && !me?.hasBid) ||
      (game.phase === 'playing' && game.turnId === game.me) ||
      (game.phase === 'power' && game.pendingPower?.playerId === game.me) ||
      (game.phase === 'round_scored' && !game.ackedBy.includes(game.me)));
  useEffect(() => {
    document.title = waitingForMe ? `● Te toca · ${TITLE}` : TITLE;
  }, [waitingForMe]);
  useEffect(
    () => () => {
      document.title = TITLE;
    },
    [],
  );
}
