import { expect, test } from '@playwright/test';
import { enterUsername, waitForAnswering } from './helpers';

/** §3.13 #3: wrong guesses, then timeout → the question scores 0 km and Kodee is disappointed. */
test('wrong guesses then timeout', async ({ page }) => {
  await enterUsername(page, 'e2e_timeout');
  await waitForAnswering(page);

  for (const guess of ['Visual Studio', 'Eclipse']) {
    await page.getByLabel('Your answer').fill(guess);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText(`"${guess}" isn't on the list`);
    await expect(page.locator('app-office-map.side app-kodee')).toHaveAttribute('data-state', 'faceplant');
  }
  await expect(page.locator('.tried li')).toHaveText(['Visual Studio', 'Eclipse']);

  // Nervous from 15 s, panicking from 5 s.
  await expect(page.locator('app-office-map.side app-kodee')).toHaveAttribute('data-state', 'nervous', { timeout: 15_000 });
  await expect(page.locator('app-office-map.side app-kodee')).toHaveAttribute('data-state', 'panicking', { timeout: 12_000 });

  const card = page.getByRole('dialog');
  await expect(card).toContainText("TIME'S UP", { timeout: 8_000 });
  await expect(page.locator('app-office-map.side app-kodee')).toHaveAttribute('data-state', 'disappointed');
  await expect(page.locator('.climbed')).toHaveText('✈ 0 km');
});
