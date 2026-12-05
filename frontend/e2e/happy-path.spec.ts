import { expect, test } from '@playwright/test';
import { answerFor, enterUsername, waitForAnswering } from './helpers';

/** §3.13 #1: username → 6 questions with fixture content → summary → email → thanks → home. */
test('happy path', async ({ page }) => {
  await enterUsername(page, 'e2e_happy');
  await expect(page.getByRole('heading', { name: /Get ready, e2e_happy/ })).toBeVisible();

  const tiers = ['student', 'intern', 'junior', 'medior', 'senior', 'jetbrillion'];
  let expected = 0;
  const meters: Record<string, number> = {
    student: 10, intern: 25, junior: 50, medior: 150, senior: 250, staff: 500, jetbrillion: 1000,
  };

  for (let i = 0; i < 6; i++) {
    const prompt = await waitForAnswering(page);
    await expect(page.locator('.pill').first()).toHaveText(`Q ${i + 1} / 6`);

    // No click: the answer box is focused automatically when answering opens.
    await expect(page.getByLabel('Your answer')).toBeFocused();

    // One wrong guess first: red + keep guessing.
    await page.keyboard.type('definitely not an answer');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText("isn't on the list");
    await expect(page.getByLabel('Your answer')).toHaveValue('');

    const answer = answerFor(prompt, tiers[i]);
    await expect(page.getByLabel('Your answer')).toBeFocused();
    await page.keyboard.type(answer.text);
    await page.keyboard.press('Enter');
    expected += meters[answer.tier];

    const card = page.getByRole('dialog');
    await expect(card).toBeVisible();
    await expect(card).toContainText(`+${meters[answer.tier]}`);
    // Every answer in the fixtures has a fun fact (or its question has a tip).
    await expect(card.getByLabel('JetBrains Air suggests')).toBeVisible();
    await card.click(); // tap to continue
  }

  await expect(page.getByText('// run complete · e2e_happy')).toBeVisible();

  // Kodee travels the office map in the side panel: 1485 km from Belgrade = past London, before Madrid.
  // Players behind him are ticked off; refactor_rita (1560) is the next one ahead.
  const side = page.locator('app-office-map.side');
  await expect(side.locator('.hud')).toContainText('1485 km');
  await expect(side.locator('.hud')).toContainText('London');
  await expect(side.locator('.hud')).toContainText('refactor_rita in 75 km');
  await expect(side.locator('.player.passed').first()).toBeVisible();

  // The results map (overview) replays the trip: 1485 km from Belgrade, past London (1200), next Madrid (1500).
  await expect(page.locator('app-summary-view app-office-map .caption')).toContainText('1485 km from Belgrade');
  await expect(page.locator('app-summary-view app-office-map .caption')).toContainText('London');
  // On desktop the results card floats over the full-screen trip map (the small copy in the card is hidden).
  await expect(page.locator('app-summary-view app-office-map.trip-map')).toBeHidden();
  await expect(side.locator('.kodee')).toBeVisible();
  await expect(page.locator('.stats dd').first()).toHaveText(`${expected} km`);
  await expect(page.locator('app-leaderboard-table .row.me')).toContainText('e2e_happy');

  await page.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByLabel('Email address')).toBeFocused();
  await page.keyboard.type('e2e@example.com');
  await page.getByRole('button', { name: 'Send' }).click();

  await expect(page.getByRole('heading', { name: /Thanks for travelling/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/, { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'JETBRILLION' })).toBeVisible();

  // The run reached the (mock) server and shows on the leaderboard page.
  await page.getByRole('link', { name: 'Leaderboard', exact: true }).click();
  await expect(page.locator('app-leaderboard-table')).toContainText('e2e_happy');
});
