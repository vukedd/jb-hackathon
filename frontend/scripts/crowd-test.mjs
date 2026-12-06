#!/usr/bin/env node
/**
 * Crowd test: N players play a full game at the same time, each in their own headless browser.
 *
 *   node scripts/crowd-test.mjs <url> [players=6]
 *   node scripts/crowd-test.mjs https://jetbrillion.example.com 6
 *
 * Every player: opens the site, enters a name (crowd_<run>_<n>), answers the 6 questions with real
 * accepted answers at a random level (taken from the site's own /api/v1/question-sets), sometimes makes
 * a wrong guess first, skips the email, checks the results page, and taps "Done". Half the players use
 * a phone-sized screen. At the end it checks the server's leaderboard lists every player with the
 * expected km, and prints timings and any errors.
 *
 * The runs are real: they show up on that server's leaderboard for today. Delete them afterwards if needed.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = (process.argv[2] ?? '').replace(/\/+$/, '');
const players = Number(process.argv[3] ?? 6);
if (!base || !Number.isInteger(players) || players < 1) {
  console.error('usage: node scripts/crowd-test.mjs <url> [players=6]');
  process.exit(2);
}

const run = Date.now().toString(36).slice(-4);
const LEVELS = ['student', 'intern', 'junior', 'medior', 'senior', 'staff', 'jetbrillion'];

const res = await fetch(`${base}/api/v1/question-sets`);
if (!res.ok) throw new Error(`GET /api/v1/question-sets → ${res.status}`);
const content = await res.json();
const km = Object.fromEntries(content.tiers.map((t) => [t.key, t.meters]));
const questionFor = (prompt) => content.sets.flatMap((s) => s.questions).find((q) => q.prompt === prompt);

function pickAnswer(prompt) {
  const q = questionFor(prompt);
  if (!q) return null;
  const level = LEVELS[Math.floor(Math.random() * LEVELS.length)];
  return q.answers.find((a) => a.tier === level) ?? q.answers[Math.floor(Math.random() * q.answers.length)];
}

async function play(browser, n) {
  const name = `crowd_${run}_${n}`;
  const phone = n % 2 === 0;
  const context = await browser.newContext(
    phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } },
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 400 && r.status() !== 404) errors.push(`${r.status()} ${r.url()}`);
  });

  const started = Date.now();
  let expected = 0;
  try {
    await page.goto(base);
    await page.getByRole('link', { name: /Start the trip/ }).click();
    await page.getByLabel('Player name').fill(name);
    await page.getByRole('button', { name: /Let's go/ }).click();

    for (let i = 0; i < 6; i++) {
      await page.waitForFunction(
        () => {
          const el = document.querySelector('input[aria-label="Your answer"]');
          return el && !el.disabled;
        },
        null,
        { timeout: 60_000 },
      );
      const prompt = (await page.locator('.prompt').first().innerText()).trim();
      if (Math.random() < 0.3) {
        await page.getByLabel('Your answer').fill('definitely not an answer');
        await page.keyboard.press('Enter');
      }
      const answer = pickAnswer(prompt);
      if (!answer) throw new Error(`no answer found for "${prompt}"`);
      await page.waitForTimeout(500 + Math.random() * 3000); // "thinking"
      await page.getByLabel('Your answer').fill(answer.text);
      await page.keyboard.press('Enter');
      expected += km[answer.tier] ?? 0;
      await page.getByRole('dialog').waitFor({ timeout: 30_000 });
      await page.getByRole('dialog').click();
    }

    // Works with both endings: email first, then results ("Done · next player"),
    // or the older one: results ("Continue"), then email, then a thanks screen.
    const email = page.getByLabel('Email address');
    const summary = page.locator('app-summary-view');
    await email.or(summary).first().waitFor({ timeout: 30_000 });
    const emailFirst = await email.isVisible();
    if (emailFirst) await page.getByRole('button', { name: 'Skip' }).click();
    await summary.waitFor({ timeout: 30_000 });
    const shown = await page.locator('.stats dd').first().innerText();
    if (shown.trim() !== `${expected} km`) errors.push(`results page shows "${shown}", expected ${expected} km`);
    if (emailFirst) {
      await page.getByRole('button', { name: /next player/ }).click();
    } else {
      await page.getByRole('button', { name: /Continue/ }).click();
      await page.getByRole('button', { name: 'Skip' }).click();
    }
    await page.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });
    return { name, phone, expected, seconds: (Date.now() - started) / 1000, errors };
  } catch (e) {
    errors.push(e instanceof Error ? e.message.split('\n')[0] : String(e));
    return { name, phone, expected, seconds: (Date.now() - started) / 1000, errors };
  } finally {
    await context.close();
  }
}

console.log(`Crowd test: ${players} players on ${base} (run ${run})…`);
const browser = await chromium.launch();
const results = await Promise.all(Array.from({ length: players }, (_, i) => play(browser, i + 1)));
await browser.close();

// The server re-scores every run: check it lists each player with the same km.
let board = [];
for (let attempt = 0; attempt < 10; attempt++) {
  const r = await fetch(`${base}/api/v1/leaderboard?limit=100`);
  board = r.ok ? (await r.json()).entries : [];
  if (results.every((p) => board.some((e) => e.username === p.name))) break;
  await new Promise((r) => setTimeout(r, 2000));
}

let failed = 0;
for (const p of results) {
  const entry = board.find((e) => e.username === p.name);
  if (!entry) p.errors.push('not on the server leaderboard');
  else if (entry.distance !== p.expected) p.errors.push(`server says ${entry.distance} km, expected ${p.expected}`);
  if (p.errors.length) failed++;
  const status = p.errors.length ? '✗' : '✓';
  console.log(
    `${status} ${p.name.padEnd(16)} ${p.phone ? 'phone  ' : 'desktop'} ${String(p.expected).padStart(5)} km  ${p.seconds.toFixed(0)} s` +
      (p.errors.length ? `\n    ${p.errors.join('\n    ')}` : ''),
  );
}
console.log(failed ? `\n${failed} of ${players} players had problems.` : `\nAll ${players} players finished and are on the leaderboard.`);
process.exitCode = failed ? 1 : 0;
