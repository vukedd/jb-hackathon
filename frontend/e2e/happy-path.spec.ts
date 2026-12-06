import { expect, test } from '@playwright/test';
import { answerFor, enterUsername, waitForAnswering } from './helpers';

/** §3.13 #1: username → 6 questions with fixture content → email (short result) → results page → home. */
test('happy path', async ({ page }) => {
  await enterUsername(page, 'e2e_happy');
  await expect(page.getByRole('heading', { name: /Get ready, e2e_happy/ })).toBeVisible();

  const tiers = ['student', 'intern', 'junior', 'medior', 'senior', 'jetbrillion'];
  let expected = 0;
  const meters: Record<string, number> = {
    student: 100, intern: 200, junior: 350, medior: 500, senior: 650, staff: 800, jetbrillion: 1000,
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

  // Email first, with a short result on top.
  const email = page.locator('app-email-view');
  await expect(email).toContainText('// run complete · e2e_happy');
  await expect(email).toContainText(`${expected} km`);

  // Kodee travels the office map alone (no other players during the game): 2800 km from Belgrade = past Yerevan.
  const side = page.locator('app-office-map.side');
  await expect(side.locator('.hud')).toContainText('2800 km');
  await expect(side.locator('.hud')).toContainText('Yerevan');
  await expect(side.locator('.player')).toHaveCount(0);

  await expect(page.getByLabel('Email address')).toBeFocused();
  await page.keyboard.type('e2e@example.com');
  await page.getByRole('button', { name: 'Send' }).click();

  // Then the results page, which thanks the player for the email.
  await expect(page.locator('app-summary-view')).toContainText("We'll stay in touch");

  // The results map (whole world) replays the trip: 2800 km from Belgrade, past Yerevan (2500), next Shanghai (3000).
  await expect(page.locator('app-summary-view app-office-map .caption')).toContainText('2800 km from Belgrade');
  await expect(page.locator('app-summary-view app-office-map .caption')).toContainText('Yerevan');
  await expect(page.locator('app-summary-view app-office-map .kodee')).toBeVisible();
  await expect(page.locator('.stats dd').first()).toHaveText(`${expected} km`);
  await expect(page.locator('app-leaderboard-table .me')).toContainText('e2e_happy');

  await page.getByRole('button', { name: /next player/ }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'JETBRILLION' })).toBeVisible();

  // The run reached the (mock) server and shows on the leaderboard page.
  await page.getByRole('link', { name: 'Leaderboard', exact: true }).click();
  await expect(page.locator('app-leaderboard-table')).toContainText('e2e_happy');
});
