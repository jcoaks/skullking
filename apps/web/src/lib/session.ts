/** What the browser remembers: the seat token per room and the last name used. */
export interface SavedSeat {
  playerId: string;
  seatToken: string;
}

const seatKey = (code: string) => `sk:seat:${code}`;
const NAME_KEY = 'sk:name';

export function loadSeat(code: string): SavedSeat | null {
  try {
    const raw = localStorage.getItem(seatKey(code));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSeat>;
    return typeof parsed.playerId === 'string' && typeof parsed.seatToken === 'string'
      ? { playerId: parsed.playerId, seatToken: parsed.seatToken }
      : null;
  } catch {
    return null;
  }
}

export function saveSeat(code: string, seat: SavedSeat): void {
  try {
    localStorage.setItem(seatKey(code), JSON.stringify(seat));
  } catch {
    // Private mode: the seat only lives as long as the page.
  }
}

export function clearSeat(code: string): void {
  try {
    localStorage.removeItem(seatKey(code));
  } catch {
    // Nothing to clear.
  }
}

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Not important.
  }
}
