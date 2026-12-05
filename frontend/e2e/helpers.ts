import { type Page, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface FixtureAnswer {
  id: string;
  text: string;
  tier: string;
}
interface FixtureQuestion {
  id: string;
  prompt: string;
  answers: FixtureAnswer[];
}
export interface Fixture {
  tiers: { key: string; label: string; meters: number }[];
  sets: { id: string; date: string; version: string; questions: FixtureQuestion[] }[];
}

// Playwright runs from the frontend/ folder (where playwright.config.ts lives).
export const fixture: Fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), '../contract/fixtures/question-sets.json'), 'utf8'),
);

/** An accepted answer for the question whose prompt is on screen. */
export function answerFor(prompt: string, tier: string): FixtureAnswer {
  const q = fixture.sets[0].questions.find((x) => x.prompt === prompt);
  if (!q) throw new Error(`unknown prompt: ${prompt}`);
  return q.answers.find((a) => a.tier === tier) ?? q.answers[0];
}

export async function enterUsername(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('link', { name: /Start the trip/ }).click();
  // No click: the name field is focused automatically.
  await expect(page.getByLabel('Player name')).toBeFocused();
  await page.keyboard.type(name);
  await page.getByRole('button', { name: /Let's go/ }).click();
  await expect(page).toHaveURL(/\/play$/);
}

/** Waits for answering to open on the next question; returns its prompt. */
export async function waitForAnswering(page: Page): Promise<string> {
  const input = page.getByLabel('Your answer');
  await expect(input).toBeEnabled({ timeout: 15_000 });
  return (await page.locator('.prompt').textContent())!.trim();
}
