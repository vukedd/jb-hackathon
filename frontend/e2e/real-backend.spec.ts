import { expect, test } from '@playwright/test';
import { answerFor, enterUsername, waitForAnswering } from './helpers';

const KEY = { 'X-Device-Key': 'e2e-tablet' };

/**
 * The whole stack: the production build served by the Go server, real SQLite, real scoring.
 * Run with `npm run e2e:api` (playwright.api.config.ts starts the server).
 */
test('setup, full game, email: the real server scores and stores it', async ({ page, request }) => {
  // First launch: no device key yet → setup screen, as staff would do it on a tablet.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Setting up…' })).toBeVisible();
  await page.goto('/setup');
  await page.getByLabel('Device key').fill('e2e-tablet');
  await page.getByRole('button', { name: /Save & sync/ }).click();
  await expect(page.locator('.set')).not.toHaveCount(0);

  // A full game: a "junior" answer (350 km) to every question = 2100 km.
  await enterUsername(page, 'e2e_real');
  for (let i = 0; i < 6; i++) {
    const prompt = await waitForAnswering(page);
    await page.keyboard.type(answerFor(prompt, 'junior').text);
    await page.keyboard.press('Enter');
    // The result card shows the "JetBrains Air suggests" box, which needs the server's fact/tip fields.
    await expect(page.getByRole('dialog')).toContainText(/JetBrains Air/i);
    await page.getByRole('dialog').click();
  }

  await expect(page.locator('.stats dd').first()).toHaveText('2100 km');
  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByLabel('Email address')).toBeFocused();
  await page.keyboard.type('e2e-real@example.com');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 10_000 });

  // The server re-scored the run (it never trusts the client's total) and lists it.
  await expect
    .poll(
      async () => {
        const res = await request.get('/api/v1/leaderboard?limit=100', { headers: KEY });
        const body = await res.json();
        return body.entries.find((e: { username: string }) => e.username === 'e2e_real')?.distance;
      },
      { timeout: 30_000 },
    )
    .toBe(2100);

  await page.getByRole('link', { name: 'Leaderboard', exact: true }).click();
  await expect(page.locator('app-leaderboard-table')).toContainText('e2e_real');
});
