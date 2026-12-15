// Prueba de humo contra un Worker en marcha (por defecto `wrangler dev` en :8787).
// Crea una sala, sienta 3 humanos por WebSocket y 1 bot, juega una partida de 5 rondas con
// jugadas legales al azar y comprueba: privacidad de las vistas, token falso, nombre repetido,
// pausa por desconexión y reanudación con el token.
//
//   pnpm --filter @skullking/server smoke
//   BASE=https://skullking.<cuenta>.workers.dev pnpm --filter @skullking/server smoke

const BASE = process.env.BASE ?? 'http://localhost:8787';
const WS_BASE = BASE.replace(/^http/, 'ws');
const NAMES = ['Ana', 'Beto', 'Carla'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (items) => items[Math.floor(Math.random() * items.length)];

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

class Client {
  constructor(name, code) {
    this.name = name;
    this.code = code;
    this.view = null;
    this.errors = [];
  }

  connect(join) {
    this.view = null;
    this.lastKey = null;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_BASE}/api/rooms/${this.code}/ws`);
      this.ws = ws;
      ws.onopen = () => ws.send(JSON.stringify({ type: 'join', ...join }));
      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'welcome') {
          this.id = msg.playerId;
          this.token = msg.seatToken;
          resolve(this);
        } else if (msg.type === 'room') {
          this.view = msg.view;
        } else if (msg.type === 'error') {
          this.errors.push(
            `${this.name}:${msg.code}:${msg.message}@${this.view?.game?.phase ?? '-'}`,
          );
          if (!this.id) reject(new Error(msg.code));
        }
      };
      ws.onerror = () => reject(new Error(`${this.name}: error de conexión`));
    });
  }

  send(message) {
    this.ws.send(JSON.stringify(message));
  }

  /** Una jugada legal al azar si le toca, a partir de su propia vista. */
  act() {
    const v = this.view;
    const game = v?.game;
    if (!game || v.paused) return;
    const key = JSON.stringify([
      game.phase,
      game.round,
      game.trickNumber,
      game.trick.length,
      game.ackedBy.length,
    ]);
    if (key === this.lastKey) return;
    const me = game.players.find((p) => p.id === this.id);
    let action = null;
    if (game.phase === 'bidding' && !me.hasBid) {
      action = { type: 'bid', amount: Math.floor(Math.random() * (game.cardsInRound + 1)) };
    } else if (game.phase === 'playing' && game.legalCardIds.length > 0) {
      const cardId = pick(game.legalCardIds);
      action = { type: 'play_card', cardId };
      if (cardId === 'tigress') action.tigressAs = pick(['pirate', 'escape']);
    } else if (
      game.phase === 'round_scored' &&
      !game.ackedBy.includes(this.id) &&
      this.ackedRound !== game.round
    ) {
      // Con latencia llegan vistas viejas: un solo ack por ronda.
      this.ackedRound = game.round;
      action = { type: 'ack_round' };
    }
    if (action) {
      this.lastKey = key;
      this.send({ type: 'action', action });
    }
  }
}

async function waitFor(predicate, label, timeout = 15_000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) fail(`tiempo agotado esperando: ${label}`);
    await sleep(20);
  }
}

// 1. Crear la sala por HTTP.
const created = await fetch(`${BASE}/api/rooms`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: NAMES[0] }),
});
if (created.status !== 201) fail(`crear sala devolvió ${created.status}`);
const { code, seatToken } = await created.json();
console.log(`✓ sala creada ${code}`);

const info = await (await fetch(`${BASE}/api/rooms/${code.toLowerCase()}`)).json();
if (info.playerCount !== 1 || !info.joinable)
  fail(`información inesperada ${JSON.stringify(info)}`);
if ((await fetch(`${BASE}/api/rooms/AAAAAA`)).status !== 404)
  fail('una sala inexistente debería dar 404');
if ((await fetch(`${BASE}/api/rooms/K0K0K0`)).status !== 404)
  fail('un código con 0 debería dar 404');
console.log('✓ información de sala y 404');

// 2. Sentar a todos: el anfitrión recupera su asiento con el token, el resto entra con su nombre.
const clients = [await new Client(NAMES[0], code).connect({ seatToken })];
for (const name of NAMES.slice(1)) clients.push(await new Client(name, code).connect({ name }));
await new Client('Intruso', code).connect({ seatToken: '0'.repeat(32) }).then(
  () => fail('un token falso no debería entrar'),
  (e) => e.message === 'bad_token' || fail(`error inesperado ${e.message}`),
);
await new Client('ana', code).connect({ name: 'ANA' }).then(
  () => fail('un nombre repetido no debería entrar'),
  (e) => e.message === 'name_taken' || fail(`error inesperado ${e.message}`),
);
console.log('✓ 3 jugadores sentados; token falso y nombre repetido rechazados');

// 3. Configurar y empezar.
const [host, , third] = clients;
clients[1].send({ type: 'configure', config: { bots: 1 } });
await waitFor(
  () => clients[1].errors.some((e) => e.includes(':not_host:')),
  'rechazo a un no anfitrión',
);
host.send({ type: 'configure', config: { bots: 1, rounds: 5 } });
await waitFor(() => host.view?.config.bots === 1, 'la configuración');
host.send({ type: 'start' });
await waitFor(() => clients.every((c) => c.view?.status === 'playing'), 'el inicio de la partida');
const handJson = JSON.stringify(host.view.game.hand);
if (host.view.game.hand.length !== 1) fail('la ronda 1 debería repartir 1 carta');
if (JSON.stringify(host.view).includes('leftover')) fail('se filtró el mazo sobrante');
if (
  JSON.stringify(third.view).includes(handJson) &&
  handJson !== JSON.stringify(third.view.game.hand)
) {
  fail('se filtró la mano de otro jugador');
}
console.log('✓ partida empezada con 3 humanos y 1 bot');

// 4. Jugar hasta el final, soltando y recuperando a un jugador tras la primera ronda.
let reconnected = false;
const startedAt = Date.now();
while (host.view.status === 'playing') {
  if (Date.now() - startedAt > 240_000) fail('la partida no terminó en 4 minutos');
  if (!reconnected && host.view.game.round === 2) {
    reconnected = true;
    third.ws.close();
    await waitFor(() => host.view.paused?.playerIds.includes(third.id), 'la pausa por desconexión');
    console.log('✓ la desconexión de un jugador pausa la partida');
    await third.connect({ seatToken: third.token });
    await waitFor(() => host.view.paused === null, 'que se reanude la partida');
    console.log('✓ el jugador recupera su asiento con su token y la partida sigue');
  }
  for (const c of clients) c.act();
  await sleep(25);
}

await waitFor(() => clients.every((c) => c.view.status === 'game_over'), 'que todos vean el final');
const game = host.view.game;
if (game.history.length !== 5) fail(`se esperaban 5 rondas y hay ${game.history.length}`);
if (game.winners.length === 0) fail('no hay ganador');
const unexpected = clients.flatMap((c) => c.errors).filter((e) => !e.includes(':not_host:'));
if (unexpected.length) fail(`errores inesperados durante la partida: ${unexpected.join(', ')}`);
const names = game.players
  .filter((p) => game.winners.includes(p.id))
  .map((p) => `${p.name} (${p.score})`);
console.log(`✓ partida terminada: gana ${names.join(' y ')} tras ${game.history.length} rondas`);

for (const c of clients) c.ws.close();
console.log('✓ prueba de humo completa');
process.exit(0);
