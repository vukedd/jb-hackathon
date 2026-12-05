// Static server for the production build (SPA fallback to index.html) plus a tiny fake
// Jetbrillion API built from contract/fixtures, so the offline E2E test can count submissions.
// Usage: node e2e/serve.mjs [port]
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/frontend/browser/', import.meta.url));
const fixture = JSON.parse(readFileSync(new URL('../../contract/fixtures/question-sets.json', import.meta.url), 'utf8'));
const port = Number(process.argv[2] ?? 4300);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
};

/** id -> { payload, distance, email, posts } */
const sessions = new Map();
const base = fixture.sets[0];

const addDays = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const score = (payload) =>
  payload.answers.reduce((sum, a) => {
    const ans = base.questions.find((q) => q.id === a.questionId)?.answers.find((x) => x.id === a.answerId);
    return sum + (fixture.tiers.find((t) => t.key === ans?.tier)?.meters ?? 0);
  }, 0);

const send = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data ? JSON.parse(data) : null));
  });

async function api(req, res, url) {
  const path = url.pathname;
  if (path === '/healthz') return send(res, 200, { status: 'ok' });

  // Test hooks (not part of the real API).
  if (path === '/__e2e/sessions') {
    return send(res, 200, [...sessions.values()].map((s) => ({ id: s.payload.id, username: s.payload.username, posts: s.posts, email: s.email ?? null })));
  }
  if (path === '/__e2e/reset') {
    sessions.clear();
    return send(res, 204);
  }

  if (!req.headers['x-device-key']) return send(res, 401, { error: { code: 'unauthorized', message: 'missing key' } });

  if (req.method === 'GET' && path === '/api/v1/question-sets') {
    const from = url.searchParams.get('from');
    const days = Number(url.searchParams.get('days') ?? 3);
    const sets = Array.from({ length: days }, (_, i) => {
      const date = addDays(from, i);
      return { ...base, id: date, date, version: `${base.version.slice(0, 4)}${date.slice(5).replace('-', '')}` };
    });
    return send(res, 200, { tiers: fixture.tiers, sets });
  }

  if (req.method === 'POST' && path === '/api/v1/sessions') {
    const payload = await readBody(req);
    const existing = sessions.get(payload.id);
    if (existing) {
      existing.posts++;
      return send(res, 200, { id: payload.id, distance: existing.distance });
    }
    const distance = score(payload);
    sessions.set(payload.id, { payload, distance, posts: 1 });
    return send(res, 201, { id: payload.id, distance });
  }

  const contact = /^\/api\/v1\/sessions\/([^/]+)\/contact$/.exec(path);
  if (req.method === 'POST' && contact) {
    const s = sessions.get(decodeURIComponent(contact[1]));
    if (!s) return send(res, 404, { error: { code: 'not_found', message: 'unknown session' } });
    s.email = (await readBody(req)).email;
    return send(res, 204);
  }

  if (req.method === 'GET' && path === '/api/v1/leaderboard') {
    const date = url.searchParams.get('date');
    const entries = [...sessions.values()]
      .filter((s) => s.payload.questionSetId === date)
      .map((s) => ({ id: s.payload.id, username: s.payload.username, distance: s.distance, finishedAt: s.payload.finishedAt }))
      .sort((a, b) => b.distance - a.distance || a.finishedAt.localeCompare(b.finishedAt))
      .slice(0, Number(url.searchParams.get('limit') ?? 5));
    return send(res, 200, { date, entries });
  }

  return send(res, 404, { error: { code: 'not_found', message: path } });
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const path = decodeURIComponent(url.pathname);
  if (path.startsWith('/api/') || path === '/healthz' || path.startsWith('/__e2e/')) {
    api(req, res, url).catch((e) => send(res, 500, { error: { code: 'internal', message: String(e) } }));
    return;
  }
  let file = normalize(join(root, path));
  if (!file.startsWith(normalize(root)) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(root, 'index.html');
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`serving ${root} + fake API on http://localhost:${port}`));
