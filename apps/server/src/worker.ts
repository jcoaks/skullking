import { createRoomBodySchema, roomCodeSchema } from '@skullking/protocol';
import { randomRoomCode } from './crypto';

export { Room } from './room';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const notFound = () => json({ error: 'room_not_found', message: 'No encontramos esa sala' }, 404);

function roomStub(env: Env, code: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_message', message: 'Petición inválida' }, 400);
  }
  const parsed = createRoomBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: 'bad_name', message: 'Revisa tu nombre' }, 400);

  // Codes are random; on the rare collision with a live room, draw another.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomRoomCode();
    const result = await roomStub(env, code).create(code, parsed.data.name);
    if (result.ok) {
      return json({ code, playerId: result.playerId, seatToken: result.seatToken }, 201);
    }
    if (result.code !== 'room_exists') {
      return json({ error: result.code, message: result.message }, 400);
    }
  }
  return json({ error: 'busy', message: 'No se pudo crear la sala, inténtalo de nuevo' }, 503);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/rooms') {
      if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
      return createRoom(request, env);
    }

    const match = url.pathname.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
    if (match) {
      const code = roomCodeSchema.safeParse(decodeURIComponent(match[1] ?? ''));
      if (!code.success) return notFound();
      const stub = roomStub(env, code.data);

      if (match[2]) {
        // Only accept WebSockets opened from this site (or from tools that send no Origin).
        const origin = request.headers.get('Origin');
        if (origin && new URL(origin).host !== url.host && !isLocalDev(url, origin)) {
          return json({ error: 'forbidden', message: 'Origen no permitido' }, 403);
        }
        return stub.fetch(request);
      }

      if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
      const info = await stub.info();
      return info ? json(info) : notFound();
    }

    if (url.pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

/** The Vite dev server (another port) may talk to a Worker that also runs locally. */
function isLocalDev(url: URL, origin: string): boolean {
  const local = (host: string) => host === 'localhost' || host === '127.0.0.1';
  return local(url.hostname) && local(new URL(origin).hostname);
}
