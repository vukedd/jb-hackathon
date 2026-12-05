import { Injectable, inject, signal } from '@angular/core';
import { ApiClient } from '../api/api.client';
import type { LeaderboardEntry } from '../api/api.models';
import { LEADERBOARD_SIZE, PLAYERS_LIMIT } from '../config/game.config';
import { AppStorage, type CachedLeaderboard } from '../storage/db';
import { OutboxService } from '../sync/outbox.service';
import { CLOCK } from '../../game/engine/clock';

export interface LeaderboardRow extends LeaderboardEntry {
  readonly rank: number;
  readonly highlight: boolean;
}

export interface LeaderboardView {
  readonly rows: readonly LeaderboardRow[];
  /** The current player, when outside the top N. Shown with "—" instead of a rank. */
  readonly outsideRow: { readonly username: string; readonly distance: number } | null;
}

/**
 * Plan §3.9: server entries + this tablet's unsent runs + the current run, de-duplicated by id,
 * sorted by distance DESC then finishedAt ASC (earlier result keeps the spot), top N.
 */
export function mergeLeaderboard(
  server: readonly LeaderboardEntry[],
  unsent: readonly LeaderboardEntry[],
  current: LeaderboardEntry | null,
  size = LEADERBOARD_SIZE,
): LeaderboardView {
  const byId = new Map<string, LeaderboardEntry>();
  for (const e of [...server, ...unsent, ...(current ? [current] : [])]) {
    if (!byId.has(e.id)) byId.set(e.id, e);
  }
  const sorted = [...byId.values()].sort(
    (a, b) => b.distance - a.distance || a.finishedAt.localeCompare(b.finishedAt),
  );
  const rows = sorted.slice(0, size).map((e, i) => ({
    ...e,
    rank: i + 1,
    highlight: current !== null && e.id === current.id,
  }));
  const inTop = current !== null && rows.some((r) => r.id === current.id);
  return {
    rows,
    outsideRow: current && !inTop ? { username: current.username, distance: current.distance } : null,
  };
}

@Injectable({ providedIn: 'root' })
export class LeaderboardRepository {
  private readonly storage = inject(AppStorage);
  private readonly api = inject(ApiClient);
  private readonly outbox = inject(OutboxService);
  private readonly clock = inject(CLOCK);

  /** Cached boards by date. */
  readonly boards = signal<Readonly<Record<string, CachedLeaderboard>>>({});

  async load(date: string): Promise<void> {
    const cached = await this.storage.get('leaderboards', date);
    if (cached) this.boards.update((b) => ({ ...b, [date]: cached }));
  }

  async refresh(date: string): Promise<boolean> {
    try {
      const res = await this.api.getLeaderboard(date, PLAYERS_LIMIT);
      const board: CachedLeaderboard = { date, entries: res.entries, fetchedAt: this.clock.wallNow() };
      await this.storage.put('leaderboards', date, board);
      this.boards.update((b) => ({ ...b, [date]: board }));
      return true;
    } catch {
      await this.load(date);
      return false;
    }
  }

  /** Every other player today, not just the top 5 (ladder flags, map pins, overtake sounds). Reads signals. */
  rivalsFor(date: string, excludeId: string | null = null): { id: string; username: string; meters: number }[] {
    return this.topFor(date, null, PLAYERS_LIMIT)
      .rows.filter((r) => r.id !== excludeId)
      .map((r) => ({ id: r.id, username: r.username, meters: r.distance }));
  }

  /** What the screens show. Reads signals, so it can be used inside computed(). */
  topFor(date: string, current: LeaderboardEntry | null = null, size = LEADERBOARD_SIZE): LeaderboardView {
    const server = this.boards()[date]?.entries ?? [];
    const unsent = this.outbox
      .entries()
      .filter((e) => !e.sessionSent && e.session.questionSetId === date)
      .map((e) => ({
        id: e.session.id,
        username: e.session.username,
        distance: e.distance,
        finishedAt: e.session.finishedAt,
      }));
    return mergeLeaderboard(server, unsent, current, size);
  }
}
