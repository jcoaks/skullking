import type { CreateRoomResponse, PublicRoomInfo } from '@skullking/protocol';

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function createRoom(name: string): Promise<CreateRoomResponse> {
  let response: Response;
  try {
    response = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    });
  } catch {
    throw new ApiError('network', 'No hay conexión con el servidor');
  }
  const body = (await response.json().catch(() => ({}))) as Partial<CreateRoomResponse> & {
    error?: string;
    message?: string;
  };
  if (!response.ok || !body.code || !body.seatToken || !body.playerId) {
    throw new ApiError(body.error ?? 'error', body.message ?? 'No se pudo crear la sala');
  }
  return { code: body.code, playerId: body.playerId, seatToken: body.seatToken };
}

/** Public info for a room, or null when it does not exist. */
export async function fetchRoomInfo(code: string): Promise<PublicRoomInfo | null> {
  let response: Response;
  try {
    response = await fetch(`/api/rooms/${code}`);
  } catch {
    throw new ApiError('network', 'No hay conexión con el servidor');
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new ApiError('error', 'No se pudo consultar la sala');
  return (await response.json()) as PublicRoomInfo;
}
