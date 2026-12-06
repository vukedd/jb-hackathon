import { DestroyRef, Injectable, inject } from '@angular/core';
import { DeviceSettings } from '../config/device-settings';
import { SYNC_INTERVAL_MS } from '../config/game.config';
import { QuestionSetRepository } from '../content/question-set.repository';
import { LeaderboardRepository } from '../leaderboard/leaderboard.repository';
import { AppStorage } from '../storage/db';
import { addDays, CLOCK } from '../../game/engine/clock';
import { ConnectivityService } from './connectivity.service';
import { OutboxService } from './outbox.service';

/**
 * Startup + background sync: on startup, on the `online` event and every SYNC_INTERVAL_MS,
 * refresh question sets, flush the outbox and refresh today's leaderboard.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly storage = inject(AppStorage);
  private readonly settings = inject(DeviceSettings);
  private readonly content = inject(QuestionSetRepository);
  private readonly outbox = inject(OutboxService);
  private readonly leaderboard = inject(LeaderboardRepository);
  private readonly connectivity = inject(ConnectivityService);
  private readonly clock = inject(CLOCK);
  private readonly destroyRef = inject(DestroyRef);
  private started = false;

  /** Loads everything the app needs from IndexedDB. Awaited before the first screen renders. */
  async init(): Promise<void> {
    await this.settings.load();
    await this.storage.pruneBefore(addDays(this.clock.today(), -1));
    await this.content.loadCache();
    await this.outbox.refresh();
    const date = this.content.chooseSet()?.date ?? this.clock.today();
    await this.leaderboard.load(date);
  }

  /** Starts background sync. Never blocks the UI. */
  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;

    this.outbox.onFlushed((dates) => dates.forEach((d) => void this.leaderboard.refresh(d)));

    // Back online: send games played offline right away, without waiting out the retry backoff.
    const onOnline = () => void this.syncNow(true);
    window.addEventListener('online', onOnline);
    const timer = setInterval(() => void this.syncNow(), SYNC_INTERVAL_MS);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('online', onOnline);
      clearInterval(timer);
    });

    void this.syncNow();
  }

  async syncNow(ignoreBackoff = false): Promise<void> {
    await this.connectivity.check();
    await this.content.sync();
    await this.outbox.flush(ignoreBackoff);
    const date = this.content.chooseSet()?.date ?? this.clock.today();
    await this.leaderboard.refresh(date);
  }
}
