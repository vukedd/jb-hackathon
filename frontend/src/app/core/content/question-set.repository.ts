import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient, ApiError } from '../api/api.client';
import type { Tier } from '../api/api.models';
import { DeviceSettings } from '../config/device-settings';
import { FALLBACK_TIERS, PREFETCH_DAYS } from '../config/game.config';
import { AppStorage, type CachedQuestionSet } from '../storage/db';
import { CLOCK } from '../../game/engine/clock';

/**
 * Which cached set to play (plan §3.5): today → newest before today → newest cached → none.
 * `sets` may be in any order.
 */
export function chooseSet<T extends { date: string }>(sets: readonly T[], today: string): T | null {
  const sorted = [...sets].sort((a, b) => a.date.localeCompare(b.date));
  return (
    sorted.find((s) => s.date === today) ??
    sorted.filter((s) => s.date < today).at(-1) ??
    sorted.at(-1) ??
    null
  );
}

/** Downloads, caches and chooses question sets. The game runs entirely from this cache. */
@Injectable({ providedIn: 'root' })
export class QuestionSetRepository {
  private readonly storage = inject(AppStorage);
  private readonly api = inject(ApiClient);
  private readonly settings = inject(DeviceSettings);
  private readonly clock = inject(CLOCK);

  readonly sets = signal<readonly CachedQuestionSet[]>([]);
  readonly tiers = signal<readonly Tier[]>(FALLBACK_TIERS);
  readonly lastSyncAt = signal<number | null>(null);
  readonly lastError = signal<string | null>(null);
  readonly loaded = signal(false);
  readonly hasContent = computed(() => this.sets().length > 0);

  async loadCache(): Promise<void> {
    const sets = await this.storage.getAll('questionSets');
    this.sets.set([...sets].sort((a, b) => a.date.localeCompare(b.date)));
    const tiers = await this.storage.get('tiers', 'current');
    if (tiers?.length) this.tiers.set(tiers);
    this.loaded.set(true);
  }

  /** Fetches today + the next PREFETCH_DAYS − 1 days; replaces cached sets whose version changed. */
  async sync(): Promise<boolean> {
    try {
      const res = await this.api.getQuestionSets(this.clock.today(), PREFETCH_DAYS);
      for (const set of res.sets) {
        const cached = await this.storage.get('questionSets', set.date);
        if (!cached || cached.version !== set.version) {
          await this.storage.put('questionSets', set.date, { ...set, fetchedAt: this.clock.wallNow() });
        }
      }
      if (res.tiers.length) await this.storage.put('tiers', 'current', res.tiers);
      await this.loadCache();
      this.lastSyncAt.set(this.clock.wallNow());
      this.lastError.set(null);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) this.settings.keyInvalid.set(true);
      this.lastError.set(err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  chooseSet(): CachedQuestionSet | null {
    return chooseSet(this.sets(), this.clock.today());
  }
}
