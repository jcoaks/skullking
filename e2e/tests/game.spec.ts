import { expect, test } from '@playwright/test';
import { browserStep, createRoomInBrowser, pause, WsPlayer, waitUntil } from '../helpers';

/** Plays the whole game in the browser, reloading the page once in the middle of a round. */
async function playWithReload(
  page: import('@playwright/test').Page,
  rounds: number,
): Promise<void> {
  let reloaded = false;
  const start = Date.now();
  for (;;) {
    if (Date.now() - start > 330_000) throw new Error('La partida no terminó a tiempo');
    const round = await page
      .locator('.chip.inv')
      .first()
      .textContent()
      .catch(() => '');
    const inRound = /Ronda (\d+)/.exec(round ?? '')?.[1];
    // Reload during round 2 while cards are on the table.
    if (!reloaded && inRound === '2' && (await page.locator('.jugadas .jug').count()) > 0) {
      reloaded = true;
      await page.reload();
      await expect(page.locator('.chip.inv').first()).toContainText('Ronda 2', { timeout: 15_000 });
      await expect(page.getByRole('region', { name: 'Tu mano' })).toBeVisible();
      continue;
    }
    const step = await browserStep(page);
    if (step === 'done') break;
    await pause(step === 'wait' ? 150 : 60);
  }
  expect(reloaded).toBe(true);
  await expect(page.getByRole('heading', { name: 'Fin de la partida' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /Gan(a|an) / })).toBeVisible();
  expect(await page.locator('tbody tr').count()).toBe(rounds);
}

test('partida de 3 con bots, con recarga a mitad de ronda', async ({ page }) => {
  await createRoomInBrowser(page, 'Ana');
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: '5 · rápida' }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await expect(page.getByRole('heading', { name: '¿Cuántas bazas vas a ganar?' })).toBeVisible();
  await playWithReload(page, 5);
});

test('partida de 8 (1 navegador, 5 jugadores por WebSocket y 2 bots), con recarga', async ({
  page,
}) => {
  const code = await createRoomInBrowser(page, 'Ana');
  const guests: WsPlayer[] = [];
  for (const name of ['Beto', 'Carla', 'Dani', 'Eva', 'Fito']) {
    guests.push(await new WsPlayer(name, code).connect());
  }
  await expect(page.getByText('Jugadores · 6 de 8')).toBeVisible();
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: '5 · rápida' }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await waitUntil(
    () => guests.every((g) => g.view?.status === 'playing'),
    'el inicio de la partida',
  );

  let running = true;
  const driver = (async () => {
    while (running) {
      for (const g of guests) g.act();
      await pause(25);
    }
  })();
  try {
    await playWithReload(page, 5);
  } finally {
    running = false;
    await driver;
    for (const g of guests) g.close();
  }
});

test('un jugador desconectado pausa la partida y al volver se reanuda', async ({
  page,
  browser,
}) => {
  const code = await createRoomInBrowser(page, 'Ana');
  const guest = await new WsPlayer('Beto', code).connect();
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await waitUntil(() => guest.view?.status === 'playing', 'el inicio');
  guest.close();
  await expect(page.getByText(/Partida en pausa: Beto/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Terminar partida' })).toBeDisabled();
  await guest.connect();
  await expect(page.getByText(/Partida en pausa/)).toBeHidden();
  guest.close();
  void browser;
});

test('entrar con un código inexistente y con un enlace de invitación', async ({
  page,
  browser,
}) => {
  await page.goto('/sala/AAAAAA');
  await expect(page.getByRole('heading', { name: 'No encontramos esa sala' })).toBeVisible();

  const code = await createRoomInBrowser(page, 'Ana');
  const guestPage = await (await browser.newContext()).newPage();
  await guestPage.goto(`/sala/${code}`);
  await guestPage.getByLabel('Tu nombre en la mesa').fill('Beto');
  await guestPage.getByRole('button', { name: 'Entrar a la mesa' }).click();
  await expect(guestPage.getByText('Beto (tú)')).toBeVisible();
  await expect(page.getByText('Jugadores · 2 de 8')).toBeVisible();
  await guestPage.getByRole('button', { name: 'Estoy listo' }).click();
  await expect(page.getByText('Listo', { exact: true })).toBeVisible();
});

test('partida con todos los módulos (Kraken, Ballena, Botín y poderes de piratas)', async ({
  page,
}) => {
  await createRoomInBrowser(page, 'Ana');
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: 'Añadir un bot' }).click();
  await page.getByRole('button', { name: '5 · rápida' }).click();
  for (const label of ['Kraken y Ballena', 'Botín', 'Poderes de piratas']) {
    await page.getByRole('button', { name: label }).click();
  }
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await expect(page.getByRole('heading', { name: '¿Cuántas bazas vas a ganar?' })).toBeVisible();
  await playWithReload(page, 5);
  await expect(page.getByText('Ana (tú)')).toBeVisible();
});
