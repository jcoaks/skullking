import type { Page } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:8799';
const WS_BASE = BASE.replace(/^http/, 'ws');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)] as T;

interface RoomViewLite {
  status: string;
  paused: unknown;
  game: null | {
    phase: string;
    round: number;
    trickNumber: number;
    trick: unknown[];
    cardsInRound: number;
    legalCardIds: string[];
    ackedBy: string[];
    players: { id: string; hasBid: boolean }[];
  };
}

/** A human player that talks to the Worker directly and plays random legal moves. */
export class WsPlayer {
  view: RoomViewLite | null = null;
  id = '';
  token = '';
  private ws: WebSocket | null = null;
  private lastKey = '';

  constructor(
    readonly name: string,
    readonly code: string,
  ) {}

  connect(): Promise<this> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_BASE}/api/rooms/${this.code}/ws`);
      this.ws = ws;
      ws.onopen = () =>
        ws.send(
          JSON.stringify(
            this.token
              ? { type: 'join', seatToken: this.token }
              : { type: 'join', name: this.name },
          ),
        );
      ws.onmessage = (event) => {
        const msg = JSON.parse(String(event.data));
        if (msg.type === 'welcome') {
          this.id = msg.playerId;
          this.token = msg.seatToken;
          resolve(this);
        } else if (msg.type === 'room') this.view = msg.view;
        else if (msg.type === 'error') {
          if (!this.id) reject(new Error(msg.code));
          // Rejected (e.g. the game was paused while the move was on its way): try again.
          this.lastKey = '';
        }
      };
      ws.onerror = () => reject(new Error(`${this.name}: sin conexión`));
    });
  }

  close(): void {
    this.ws?.close();
  }

  /** One random legal move if it is this player's turn, judged only from its own view. */
  act(): void {
    const game = this.view?.game;
    if (!game || this.view?.paused || !this.ws) return;
    const key = JSON.stringify([
      game.phase,
      game.round,
      game.trickNumber,
      game.trick.length,
      game.ackedBy.length,
    ]);
    if (key === this.lastKey) return;
    let action: Record<string, unknown> | null = null;
    const me = game.players.find((p) => p.id === this.id);
    if (game.phase === 'bidding' && me && !me.hasBid) {
      action = { type: 'bid', amount: Math.floor(Math.random() * (game.cardsInRound + 1)) };
    } else if (game.phase === 'playing' && game.legalCardIds.length > 0) {
      const cardId = pick(game.legalCardIds);
      action = {
        type: 'play_card',
        cardId,
        ...(cardId === 'tigress' ? { tigressAs: pick(['pirate', 'escape']) } : {}),
      };
    } else if (game.phase === 'round_scored' && !game.ackedBy.includes(this.id)) {
      action = { type: 'ack_round' };
    }
    if (action) {
      this.lastKey = key;
      this.ws.send(JSON.stringify({ type: 'action', action }));
    }
  }
}

export async function waitUntil(
  predicate: () => boolean,
  label: string,
  timeout = 20_000,
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error(`Tiempo agotado: ${label}`);
    await sleep(25);
  }
}

export const pause = sleep;

/** Creates a room through the UI and returns its code. */
export async function createRoomInBrowser(page: Page, name: string): Promise<string> {
  await page.goto('/');
  await page.getByLabel('Tu nombre en la mesa').fill(name);
  await page.getByRole('button', { name: 'Crear sala nueva' }).click();
  await page.waitForURL(/\/sala\/[A-Z0-9]{6}$/);
  return page.url().split('/').pop() as string;
}

/** One step of the browser player: bid, play a legal card or acknowledge. Returns what it did. */
export async function browserStep(page: Page): Promise<string> {
  return page.evaluate(() => {
    const text = document.body.textContent ?? '';
    if (text.includes('Fin de la partida')) return 'done';
    const buttons = [...document.querySelectorAll('button')];
    const next = buttons.find(
      (b) => /Siguiente ronda|Ver resultados/.test(b.textContent ?? '') && !b.disabled,
    );
    if (next) {
      next.click();
      return 'ack';
    }
    const options = buttons.filter(
      (b) => /^[0-9]+$/.test((b.textContent ?? '').trim()) && b.closest('.nums'),
    );
    const confirm = buttons.find((b) => /Confirmar apuesta/.test(b.textContent ?? ''));
    if (confirm && !confirm.disabled) {
      confirm.click();
      return 'bid';
    }
    if (options.length > 0) {
      options[Math.floor(Math.random() * options.length)]?.click();
      return 'pick';
    }
    const power = document.querySelector('.apuesta-in');
    if (power && /Poder de/.test(power.textContent ?? '')) {
      const pickCards = [
        ...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Descartar "]'),
      ];
      if (pickCards.length > 0) {
        const chosen = pickCards.filter((b) => b.getAttribute('aria-pressed') === 'true');
        if (chosen.length < 2) {
          pickCards.find((b) => b.getAttribute('aria-pressed') !== 'true')?.click();
          return 'discard';
        }
        buttons.find((b) => b.textContent?.trim() === 'Descartar' && !b.disabled)?.click();
        return 'discard';
      }
      const actions = [...power.querySelectorAll<HTMLButtonElement>('button.btn.t')].filter(
        (b) => !b.disabled,
      );
      const choice = actions[Math.floor(Math.random() * actions.length)];
      if (choice) {
        choice.click();
        return 'power';
      }
      [...power.querySelectorAll('button')]
        .find((b) => /Renunciar/.test(b.textContent ?? ''))
        ?.click();
      return 'power';
    }
    const dialog = document.querySelector('[role=dialog]');
    if (dialog) {
      [...dialog.querySelectorAll('button')]
        .find((b) => b.textContent?.trim() === 'Huida')
        ?.click();
      return 'tigress';
    }
    const card = document.querySelector<HTMLButtonElement>('button.slot.si');
    if (card) {
      card.click();
      return 'card';
    }
    return 'wait';
  });
}
