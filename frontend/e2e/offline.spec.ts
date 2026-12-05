import { expect, test } from '@playwright/test';
import { answerFor, enterUsername, waitForAnswering } from './helpers';

const SERVER = 'http://localhost:4300';

/**
 * §3.13 #2: load online, run setup, go offline, reload, play a full game, check the summary shows
 * the merged leaderboard, go back online, check the submission reaches the server exactly once.
 * Runs against the production build (service worker enabled) served by e2e/serve.mjs.
 */
test('plays a full game offline and submits exactly once when back online', async ({ page, context, request }) => {
  await request.post(`${SERVER}/__e2e/reset`);

  // 1. Online: first launch has no device key → "Setting up…". Run setup.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Setting up…' })).toBeVisible();
  await page.goto('/setup');
  await page.getByLabel('Device key').fill('e2e-tablet');
  await page.getByRole('button', { name: /Save & sync/ }).click();
  await expect(page.locator('.set')).not.toHaveCount(0);

  // Wait for the service worker to control the page, so the app shell works offline.
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 60_000 }).toBe(true);

  // 2. Offline: reload and play a full game.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('link', { name: /Start the trip/ })).toBeVisible();

  await enterUsername(page, 'e2e_offline');
  for (let i = 0; i < 6; i++) {
    const prompt = await waitForAnswering(page);
    await page.getByLabel('Your answer').fill(answerFor(prompt, 'junior').text);
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').click();
  }

  // 3. Summary shows the merged leaderboard: the unsent local run is in it.
  await expect(page.locator('.stats dd').first()).toHaveText('300 km');
  await expect(page.locator('app-leaderboard-table .row.me')).toContainText('e2e_offline');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 10_000 });

  let sessions = await (await request.get(`${SERVER}/__e2e/sessions`)).json();
  expect(sessions).toEqual([]);

  // 4. Back online: the outbox flushes on the `online` event; the server sees it exactly once.
  await context.setOffline(false);
  await expect
    .poll(async () => (await (await request.get(`${SERVER}/__e2e/sessions`)).json()).length, { timeout: 30_000 })
    .toBe(1);
  sessions = await (await request.get(`${SERVER}/__e2e/sessions`)).json();
  expect(sessions[0]).toMatchObject({ username: 'e2e_offline', posts: 1 });

  // A later sync must not send it again.
  await page.goto('/setup');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('.status')).toContainText('Pending outbox');
  sessions = await (await request.get(`${SERVER}/__e2e/sessions`)).json();
  expect(sessions[0].posts).toBe(1);
});
