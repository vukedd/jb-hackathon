import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiClient, ApiError } from '../api/api.client';
import { DeviceSettings } from '../config/device-settings';
import { AppStorage, MemoryStorage } from '../storage/db';
import { CLOCK, FakeClock } from '../../game/engine/clock';
import type { SessionResult } from '../../game/engine/game.models';
import { OutboxService, backoffMs, toPayload } from './outbox.service';

const result = (id: string, date = '2026-12-10'): SessionResult => ({
  id,
  username: 'ana_dev',
  questionSetId: date,
  questionSetVersion: 'v1',
  setDate: date,
  startedAt: '2026-12-10T09:00:00.000Z',
  finishedAt: '2026-12-10T09:03:00.000Z',
  answers: [{ questionId: 'q1', answerId: 'fleet', answerText: 'Fleet', tier: 'staff', meters: 500, wrongGuesses: 2, timeMs: 4000 }],
  distance: 500,
});

const ok = (status = 201) => Promise.resolve({ status, body: { id: 'x', distance: 500 } });
const err = (status: number) => Promise.reject(new ApiError(status, 'e', `http ${status}`));

describe('OutboxService (plan §3.8)', () => {
  let outbox: OutboxService;
  let storage: MemoryStorage;
  let clock: FakeClock;
  let api: { postSession: ReturnType<typeof vi.fn>; postContact: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    storage = new MemoryStorage();
    clock = new FakeClock();
    api = { postSession: vi.fn(), postContact: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AppStorage, useValue: storage },
        { provide: CLOCK, useValue: clock },
        { provide: ApiClient, useValue: api },
      ],
    });
    outbox = TestBed.inject(OutboxService);
  });

  /** Queue without the automatic flush, so each test controls when flushing happens. */
  const enqueueQuietly = async (id: string, date?: string) => {
    const r = result(id, date);
    await storage.put('outbox', id, {
      session: toPayload(r),
      sessionSent: false,
      contact: null,
      contactSent: false,
      attempts: 0,
      nextAttemptAt: clock.wallNow(),
      createdAt: clock.wallNow() + id.charCodeAt(0),
      distance: r.distance,
    });
    await outbox.refresh();
  };

  it('201: sends the session (without distance) and removes the entry', async () => {
    api.postSession.mockImplementation(() => ok(201));
    const flushed = vi.fn();
    outbox.onFlushed(flushed);
    await outbox.enqueue(result('a'));
    await outbox.flush();
    expect(api.postSession).toHaveBeenCalledTimes(1);
    expect(api.postSession.mock.calls[0][0]).not.toHaveProperty('distance');
    expect(await storage.keys('outbox')).toEqual([]);
    expect(flushed).toHaveBeenCalledWith(['2026-12-10']);
  });

  it('200 (already stored) counts as sent', async () => {
    api.postSession.mockImplementation(() => ok(200));
    await outbox.enqueue(result('a'));
    await outbox.flush();
    expect(await storage.keys('outbox')).toEqual([]);
  });

  it('network error / 5xx: keeps the entry and backs off 5 s, 10 s, 20 s … capped at 5 min', async () => {
    expect([1, 2, 3, 10].map(backoffMs)).toEqual([5000, 10000, 20000, 300000]);
    await enqueueQuietly('a');
    api.postSession.mockImplementation(() => err(503));
    await outbox.flush();
    let entry = (await storage.get('outbox', 'a'))!;
    expect(entry.attempts).toBe(1);
    expect(entry.nextAttemptAt).toBe(clock.wallNow() + 5000);

    // Not due yet: no new attempt.
    await outbox.flush();
    expect((await storage.get('outbox', 'a'))!.attempts).toBe(1);

    clock.jump(5000);
    api.postSession.mockImplementation(() => err(0));
    await outbox.flush();
    entry = (await storage.get('outbox', 'a'))!;
    expect(entry.attempts).toBe(2);
    expect(entry.nextAttemptAt).toBe(clock.wallNow() + 10000);
  });

  it('400: moves the entry to deadLetter and never retries it', async () => {
    await enqueueQuietly('a');
    api.postSession.mockImplementation(() => err(400));
    await outbox.flush();
    expect(await storage.keys('outbox')).toEqual([]);
    expect(await storage.keys('deadLetter')).toEqual(['a']);
    expect(outbox.deadLetterCount()).toBe(1);
  });

  it('401: stops flushing and flags the device key as invalid', async () => {
    await enqueueQuietly('a');
    await enqueueQuietly('b');
    api.postSession.mockImplementation(() => err(401));
    await outbox.flush();
    expect(TestBed.inject(DeviceSettings).keyInvalid()).toBe(true);
    expect(api.postSession).toHaveBeenCalledTimes(1); // stopped after the first 401
    expect(await storage.keys('outbox')).toEqual(['a', 'b']);
  });

  it('contact: sent after the session; 404 retries later; removed once both are sent', async () => {
    await enqueueQuietly('a');
    api.postSession.mockImplementation(() => ok(201));
    api.postContact.mockImplementationOnce(() => err(404));
    await outbox.attachEmail('a', 'ana@example.com');
    await outbox.flush();
    let entry = (await storage.get('outbox', 'a'))!;
    expect(entry.sessionSent).toBe(true);
    expect(entry.contactSent).toBe(false);
    expect(entry.attempts).toBe(1);

    clock.jump(5000);
    api.postContact.mockImplementation(() => Promise.resolve());
    await outbox.flush();
    expect(api.postSession).toHaveBeenCalledTimes(1); // not re-sent
    expect(api.postContact).toHaveBeenLastCalledWith('a', 'ana@example.com');
    expect(await storage.keys('outbox')).toEqual([]);
    entry = (await storage.get('outbox', 'a'))!;
    expect(entry).toBeUndefined();
  });

  it('only one flush runs at a time', async () => {
    await enqueueQuietly('a');
    let release!: () => void;
    api.postSession.mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ status: 201, body: { id: 'a', distance: 1 } }))),
    );
    const first = outbox.flush();
    const second = outbox.flush();
    expect(second).toBe(first);
    await vi.waitFor(() => expect(release).toBeDefined());
    release();
    await first;
    expect(api.postSession).toHaveBeenCalledTimes(1);
  });
});
