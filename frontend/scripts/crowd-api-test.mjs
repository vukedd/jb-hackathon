#!/usr/bin/env node
/**
 * Server load test: N virtual players hit the server the way the app does during one game,
 * all at about the same time (no browsers, so this computer is not the bottleneck).
 *
 *   node scripts/crowd-api-test.mjs <url> [players=150] [rampSeconds=10]
 *
 * Each player, starting within the first `rampSeconds`:
 *   1. loads the page and its JS/CSS files (what a phone downloads when it opens the link),
 *   2. GET /healthz, /api/v1/question-sets and /api/v1/leaderboard (app start),
 *   3. "plays" for about a minute (6 questions), checking the leaderboard once in the middle,
 *   4. POST /api/v1/sessions with real answers at random levels and checks the server's km,
 *   5. GET /api/v1/leaderboard again (the results page).
 *
 * Prints the response times (median, 95th percentile, slowest) per kind of request and every error.
 * The runs are real: they show up on that server's leaderboard for today (names load_<run>_<n>).
 */
import { randomUUID } from 'node:crypto';

const base = (process.argv[2] ?? '').replace(/\/+$/, '');
const players = Number(process.argv[3] ?? 150);
const rampMs = Number(process.argv[4] ?? 10) * 1000;
if (!base || !Number.isInteger(players) || players < 1) {
  console.error('usage: node scripts/crowd-api-test.mjs <url> [players=150] [rampSeconds=10]');
  process.exit(2);
}

const run = Date.now().toString(36).slice(-4);
const LEVELS = ['student', 'intern', 'junior', 'medior', 'senior', 'staff', 'jetbrillion'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const timings = {}; // kind → ms[]
const errors = [];

async function call(kind, path, init) {
  const t = performance.now();
  try {
    const res = await fetch(base + path, { ...init, signal: AbortSignal.timeout(30_000) });
    const body = await res.arrayBuffer();
    (timings[kind] ??= []).push(performance.now() - t);
    if (!res.ok) throw new Error(`${res.status} ${new TextDecoder().decode(body).slice(0, 200)}`);
    return res.headers.get('content-type')?.includes('json') ? JSON.parse(new TextDecoder().decode(body)) : body;
  } catch (e) {
    (timings[kind] ??= []).push(performance.now() - t);
    throw new Error(`${kind} ${path}: ${e instanceof Error ? e.message : e}`);
  }
}

// What a phone downloads when it opens the page: index.html + the JS/CSS it links.
const html = new TextDecoder().decode(await call('page', '/'));
const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => '/' + m[1].replace(/^\//, ''));
const content = await call('question-sets', '/api/v1/question-sets');
const km = Object.fromEntries(content.tiers.map((t) => [t.key, t.meters]));
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Belgrade' });
const set = content.sets.find((s) => s.date === today) ?? content.sets[0];
timings.page = [];
timings['question-sets'] = [];

async function player(n) {
  await sleep(Math.random() * rampMs);
  const name = `load_${run}_${n}`;
  try {
    await call('page', '/');
    await Promise.all(assets.map((a) => call('js/css files', a)));
    await call('healthz', '/healthz');
    await call('question-sets', '/api/v1/question-sets');
    await call('leaderboard', `/api/v1/leaderboard?date=${set.date}`);

    const startedAt = new Date();
    const answers = [];
    let expected = 0;
    for (let i = 0; i < set.questions.length; i++) {
      const q = set.questions[i];
      await sleep(5000 + Math.random() * 7000); // 5 s reading + some answering time
      if (i === 3) await call('leaderboard', `/api/v1/leaderboard?date=${set.date}`);
      const level = LEVELS[Math.floor(Math.random() * LEVELS.length)];
      const a = q.answers.find((x) => x.tier === level) ?? q.answers[0];
      expected += km[a.tier] ?? 0;
      answers.push({ questionId: q.id, answerId: a.id, wrongGuesses: Math.floor(Math.random() * 3), timeMs: 2000 + Math.floor(Math.random() * 15000) });
    }

    const stored = await call('POST session', '/api/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        id: randomUUID(),
        username: name,
        questionSetId: set.id,
        questionSetVersion: set.version,
        startedAt: startedAt.toISOString(),
        finishedAt: new Date().toISOString(),
        answers,
      }),
    });
    if (stored.distance !== expected) throw new Error(`server scored ${stored.distance} km, expected ${expected}`);
    await call('leaderboard', `/api/v1/leaderboard?date=${set.date}`);
    return true;
  } catch (e) {
    errors.push(`${name}: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

console.log(`Load test: ${players} players on ${base}, all starting within ${rampMs / 1000} s (run ${run}, set ${set.date})…`);
const t0 = Date.now();
const ok = (await Promise.all(Array.from({ length: players }, (_, i) => player(i + 1)))).filter(Boolean).length;

const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];
console.log(`\n${'request'.padEnd(15)} ${'count'.padStart(6)} ${'median'.padStart(8)} ${'95%'.padStart(8)} ${'slowest'.padStart(8)}`);
for (const [kind, xs] of Object.entries(timings)) {
  if (!xs.length) continue;
  xs.sort((a, b) => a - b);
  const f = (ms) => `${Math.round(ms)} ms`.padStart(8);
  console.log(`${kind.padEnd(15)} ${String(xs.length).padStart(6)} ${f(pct(xs, 50))} ${f(pct(xs, 95))} ${f(xs.at(-1))}`);
}
console.log(`\n${ok} of ${players} players finished and were scored correctly (${((Date.now() - t0) / 1000).toFixed(0)} s).`);
if (errors.length) console.log(`\nErrors (${errors.length}):\n  ${errors.slice(0, 20).join('\n  ')}${errors.length > 20 ? '\n  …' : ''}`);
process.exitCode = ok === players ? 0 : 1;
