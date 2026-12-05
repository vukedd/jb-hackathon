import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ApiClient, ApiError } from '../api/api.client';
import type { QuestionSet } from '../api/api.models';
import { DeviceSettings } from '../config/device-settings';
import { AppStorage, MemoryStorage } from '../storage/db';
import { CLOCK, FakeClock, addDays, belgradeDate } from '../../game/engine/clock';
import { QuestionSetRepository, chooseSet } from './question-set.repository';

const set = (date: string, version = 'v1'): QuestionSet => ({ id: date, date, version, questions: [] });

describe('today in Europe/Belgrade', () => {
  it('uses Belgrade time, not UTC', () => {
    // 23:30 UTC on 9 Dec is already 10 Dec in Belgrade (UTC+1 in winter).
    expect(belgradeDate(Date.parse('2026-12-09T23:30:00Z'))).toBe('2026-12-10');
    expect(belgradeDate(Date.parse('2026-12-09T22:30:00Z'))).toBe('2026-12-09');
    // Summer time (UTC+2).
    expect(belgradeDate(Date.parse('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('chooseSet (plan §3.5)', () => {
  const sets = [set('2026-12-08'), set('2026-12-12'), set('2026-12-10')];

  it('1. picks today', () => expect(chooseSet(sets, '2026-12-10')?.date).toBe('2026-12-10'));
  it('2. else the newest before today', () => expect(chooseSet(sets, '2026-12-11')?.date).toBe('2026-12-10'));
  it('3. else the newest cached', () => expect(chooseSet(sets, '2026-12-01')?.date).toBe('2026-12-12'));
  it('4. else nothing', () => expect(chooseSet([], '2026-12-10')).toBeNull());
});

describe('QuestionSetRepository.sync', () => {
  let storage: MemoryStorage;
  let getQuestionSets: ReturnType<typeof vi.fn>;
  let repo: QuestionSetRepository;

  beforeEach(() => {
    storage = new MemoryStorage();
    getQuestionSets = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AppStorage, useValue: storage },
        { provide: CLOCK, useValue: new FakeClock(Date.parse('2026-12-10T09:00:00Z')) },
        { provide: ApiClient, useValue: { getQuestionSets } },
      ],
    });
    repo = TestBed.inject(QuestionSetRepository);
  });

  it('caches sets and tiers, asking for today + PREFETCH_DAYS', async () => {
    getQuestionSets.mockResolvedValue({ tiers: [{ key: 'student', label: 'S', meters: 7 }], sets: [set('2026-12-10')] });
    expect(await repo.sync()).toBe(true);
    expect(getQuestionSets).toHaveBeenCalledWith('2026-12-10', 3);
    expect(repo.hasContent()).toBe(true);
    expect(repo.chooseSet()?.date).toBe('2026-12-10');
    expect(repo.tiers()[0].meters).toBe(7);
  });

  it('replaces a cached set only when its version changes', async () => {
    await storage.put('questionSets', '2026-12-10', { ...set('2026-12-10', 'v1'), fetchedAt: 1 });
    getQuestionSets.mockResolvedValue({ tiers: [], sets: [set('2026-12-10', 'v1')] });
    await repo.sync();
    expect((await storage.get('questionSets', '2026-12-10'))?.fetchedAt).toBe(1);

    getQuestionSets.mockResolvedValue({ tiers: [], sets: [set('2026-12-10', 'v2')] });
    await repo.sync();
    const cached = await storage.get('questionSets', '2026-12-10');
    expect(cached?.version).toBe('v2');
    expect(cached?.fetchedAt).not.toBe(1);
  });

  it('keeps the cache when offline, and flags 401 as an invalid key', async () => {
    await storage.put('questionSets', '2026-12-09', { ...set('2026-12-09'), fetchedAt: 1 });
    await repo.loadCache();
    getQuestionSets.mockRejectedValue(new ApiError(0, 'network', 'offline'));
    expect(await repo.sync()).toBe(false);
    expect(repo.chooseSet()?.date).toBe('2026-12-09');

    getQuestionSets.mockRejectedValue(new ApiError(401, 'unauthorized', 'bad key'));
    await repo.sync();
    expect(TestBed.inject(DeviceSettings).keyInvalid()).toBe(true);
  });

  it('startup cleanup drops sets and leaderboards older than today − 1', async () => {
    for (const d of ['2026-12-07', '2026-12-09', '2026-12-10']) {
      await storage.put('questionSets', d, { ...set(d), fetchedAt: 1 });
      await storage.put('leaderboards', d, { date: d, entries: [], fetchedAt: 1 });
    }
    await storage.pruneBefore(addDays('2026-12-10', -1));
    expect(await storage.keys('questionSets')).toEqual(['2026-12-09', '2026-12-10']);
    expect(await storage.keys('leaderboards')).toEqual(['2026-12-09', '2026-12-10']);
  });
});
