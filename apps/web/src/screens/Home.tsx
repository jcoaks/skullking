import { NAME_MAX, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@skullking/protocol';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Card } from '../components/Card';
import { Shell } from '../components/Shell';
import { ApiError, createRoom } from '../lib/api';
import { loadName, saveName, saveSeat } from '../lib/session';

const FAN = [
  { id: 'mermaid-1', kind: 'mermaid' },
  { id: 'jolly-14', kind: 'suit', suit: 'jolly', rank: 14 },
  { id: 'skullking', kind: 'skullking' },
  { id: 'pirate-rosie', kind: 'pirate', pirate: 'rosie' },
] as const;
const FAN_STYLE = [
  { transform: 'rotate(-16deg) translateY(16px)' },
  { marginLeft: -26, transform: 'rotate(-5deg)' },
  { marginLeft: -26, transform: 'rotate(6deg)' },
  { marginLeft: -26, transform: 'rotate(17deg) translateY(18px)' },
];

/** Hero art; the card fan stays as the fallback when the image cannot load. */
function Cover() {
  const [broken, setBroken] = useState(false);
  if (!broken) {
    return (
      <img
        className="portada"
        src="/art/inicio/portada.webp"
        alt=""
        aria-hidden="true"
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <div className="abanico-inicio" aria-hidden="true">
      {FAN.map((card, i) => (
        <div key={card.id} style={FAN_STYLE[i]}>
          <Card card={card} />
        </div>
      ))}
    </div>
  );
}

export function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cleanName = name.trim();
  const nameOk = cleanName.length >= 2;

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!nameOk) return setError('Escribe tu nombre (2 a 20 caracteres)');
    setBusy(true);
    setError(null);
    try {
      saveName(cleanName);
      const room = await createRoom(cleanName);
      saveSeat(room.code, { playerId: room.playerId, seatToken: room.seatToken });
      navigate(`/sala/${room.code}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo crear la sala');
      setBusy(false);
    }
  }

  function join(event: FormEvent) {
    event.preventDefault();
    if (code.length !== ROOM_CODE_LENGTH) return setError('El código tiene 6 caracteres');
    if (nameOk) saveName(cleanName);
    navigate(`/sala/${code}`);
  }

  return (
    <Shell
      right={
        <Link className="btn sec peq" to="/reglas">
          Reglas
        </Link>
      }
    >
      <main className="principal inicio">
        <div className="inicio-grid">
          <div className="inicio-izq">
            <div className="kick">Juego de bazas en línea</div>
            <h1 className="titulo-grande">Skull King</h1>
            <p className="bajada">
              Apuesta cuántas bazas vas a ganar, cúmplelo al milímetro y quédate con el botín. Crea
              una sala y juega con tu tripulación; los bots completan la mesa.
            </p>

            <div className="panel pila inicio-panel">
              <div className="campo">
                <label className="eti" htmlFor="nombre">
                  Tu nombre en la mesa
                </label>
                <input
                  id="nombre"
                  type="text"
                  maxLength={NAME_MAX}
                  autoComplete="nickname"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <form onSubmit={create}>
                <button className="btn ancho" type="submit" disabled={busy}>
                  Crear sala nueva
                </button>
              </form>
              <div className="o-unete" aria-hidden="true">
                <i />o únete con un código
                <i />
              </div>
              <form className="unir" onSubmit={join}>
                <label className="sr-only" htmlFor="codigo">
                  Código de la sala
                </label>
                <input
                  id="codigo"
                  className="codigo"
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  maxLength={ROOM_CODE_LENGTH}
                  placeholder="Código de sala"
                  value={code}
                  onChange={(e) =>
                    setCode(
                      e.target.value
                        .toUpperCase()
                        .split('')
                        .filter((c) => ROOM_CODE_ALPHABET.includes(c))
                        .join(''),
                    )
                  }
                />
                <button className="btn sec" type="submit">
                  Unirme
                </button>
              </form>
            </div>
          </div>
          <Cover />
        </div>
      </main>
    </Shell>
  );
}
