import { HttpErrorResponse, type HttpInterceptorFn, type HttpRequest, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { type Observable, delay, of, throwError } from 'rxjs';
import fixtureSets from '../../../../../contract/fixtures/question-sets.json';
import fixtureLeaderboard from '../../../../../contract/fixtures/leaderboard.json';
import { DeviceSettings } from '../config/device-settings';
import type {
  LeaderboardEntry,
  QuestionSet,
  QuestionSetsResponse,
  SessionPayload,
  Tier,
} from './api.models';

/**
 * DEV ONLY. A fake Jetbrillion server built from `contract/fixtures`, so the app can be
 * played with `npm start` and no Go server. Active only while the server URL is blank.
 * Production builds replace this file with mock-backend.interceptor.prod.ts (angular.json).
 *
 * Its "database" lives in localStorage under STATE_KEY. That is the fake server's storage,
 * not the app's: the app itself still uses IndexedDB only.
 * Toggle DevTools → Network → Offline to simulate a network outage.
 */
const STATE_KEY = 'jetbrillion-dev-mock-server';
const LATENCY_MS = 150;

interface StoredSession {
  readonly payload: SessionPayload;
  readonly distance: number;
  readonly email?: string;
}

type MockState = Record<string, StoredSession>;

const fixture = fixtureSets as unknown as QuestionSetsResponse;
const baseSet = fixture.sets[0];

function loadState(): MockState {
  try {
    return JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as MockState;
  } catch {
    return {};
  }
}

function saveState(state: MockState): void {
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The fixture set, re-dated so "today" always has content. */
function setFor(date: string): QuestionSet {
  return { ...baseSet, id: date, date, version: `${baseSet.version.slice(0, 4)}${date.slice(5).replace('-', '')}` };
}

function score(payload: SessionPayload): number {
  const tiers = fixture.tiers as readonly Tier[];
  let total = 0;
  for (const a of payload.answers) {
    if (!a.answerId) continue;
    const q = baseSet.questions.find((x) => x.id === a.questionId);
    const ans = q?.answers.find((x) => x.id === a.answerId);
    total += tiers.find((t) => t.key === ans?.tier)?.meters ?? 0;
  }
  return total;
}

function json<T>(status: number, body: T | null): Observable<HttpResponse<T>> {
  return of(new HttpResponse<T>({ status, body })).pipe(delay(LATENCY_MS));
}

function fail(req: HttpRequest<unknown>, status: number, code: string, message: string): Observable<never> {
  return throwError(
    () => new HttpErrorResponse({ status, url: req.url, error: status ? { error: { code, message } } : null }),
  );
}

export const mockBackendInterceptor: HttpInterceptorFn = (req, next) => {
  const settings = inject(DeviceSettings);
  const path = req.url.split('?')[0];
  const handled = path === '/healthz' || path.startsWith('/api/v1/');
  if (!handled || settings.serverUrl() !== '') return next(req);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return fail(req, 0, 'network', 'offline');
  }

  if (path === '/healthz') return json(200, { status: 'ok' });

  if (!req.headers.get('X-Device-Key')) return fail(req, 401, 'unauthorized', 'missing device key');

  const today = new Date().toISOString().slice(0, 10);

  if (req.method === 'GET' && path === '/api/v1/question-sets') {
    const from = req.params.get('from') ?? today;
    const days = Math.min(7, Number(req.params.get('days') ?? 3));
    const sets = Array.from({ length: days }, (_, i) => setFor(addDays(from, i)));
    return json<QuestionSetsResponse>(200, { tiers: fixture.tiers, sets });
  }

  if (req.method === 'POST' && path === '/api/v1/sessions') {
    const payload = req.body as SessionPayload;
    if (!payload?.id || payload.answers?.length !== baseSet.questions.length) {
      return fail(req, 400, 'validation_failed', 'answers must have one entry per question');
    }
    const state = loadState();
    const existing = state[payload.id];
    if (existing) return json(200, { id: payload.id, distance: existing.distance });
    const distance = score(payload);
    state[payload.id] = { payload, distance };
    saveState(state);
    return json(201, { id: payload.id, distance });
  }

  const contact = /^\/api\/v1\/sessions\/([^/]+)\/contact$/.exec(path);
  if (req.method === 'POST' && contact) {
    const id = decodeURIComponent(contact[1]);
    const email = (req.body as { email?: string })?.email ?? '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(req, 400, 'validation_failed', 'invalid email');
    const state = loadState();
    if (!state[id]) return fail(req, 404, 'not_found', 'unknown session');
    state[id] = { ...state[id], email };
    saveState(state);
    return json(204, null);
  }

  if (req.method === 'GET' && path === '/api/v1/leaderboard') {
    const date = req.params.get('date') ?? today;
    const limit = Math.min(100, Number(req.params.get('limit') ?? 5));
    const seeded: LeaderboardEntry[] = fixtureLeaderboard.entries.map((e) => ({
      ...e,
      id: `${e.id}-${date}`,
      finishedAt: `${date}${e.finishedAt.slice(10)}`,
    }));
    const played: LeaderboardEntry[] = Object.values(loadState())
      .filter((s) => s.payload.questionSetId === date)
      .map((s) => ({
        id: s.payload.id,
        username: s.payload.username,
        distance: s.distance,
        finishedAt: s.payload.finishedAt,
      }));
    const entries = [...seeded, ...played]
      .sort((a, b) => b.distance - a.distance || a.finishedAt.localeCompare(b.finishedAt))
      .slice(0, limit);
    return json(200, { date, entries });
  }

  return fail(req, 404, 'not_found', `no mock for ${req.method} ${path}`);
};

/** Exposed for the dev console: wipe the fake server's sessions. */
export function resetMockServer(): void {
  localStorage.removeItem(STATE_KEY);
}
