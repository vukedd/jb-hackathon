import { Injectable, inject, signal } from '@angular/core';
import { ApiClient, ApiError } from '../api/api.client';
import type { SessionPayload } from '../api/api.models';
import { AppStorage, type OutboxEntry } from '../storage/db';
import { CLOCK } from '../../game/engine/clock';
import type { SessionResult } from '../../game/engine/game.models';

const BACKOFF_BASE_MS = 5000;
const BACKOFF_MAX_MS = 5 * 60 * 1000;

export function backoffMs(attempts: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_MAX_MS);
}

export function toPayload(result: SessionResult): SessionPayload {
  return {
    id: result.id,
    username: result.username,
    questionSetId: result.questionSetId,
    questionSetVersion: result.questionSetVersion,
    startedAt: result.startedAt,
    finishedAt: result.finishedAt,
    answers: result.answers.map((a) => ({
      questionId: a.questionId,
      answerId: a.answerId,
      wrongGuesses: a.wrongGuesses,
      timeMs: a.timeMs,
    })),
  };
}

/**
 * Persistent queue of finished games (plan §3.8). Entries survive reloads and are retried
 * with exponential backoff until the server confirms them. The client never sends a distance.
 */
@Injectable({ providedIn: 'root' })
export class OutboxService {
  private readonly storage = inject(AppStorage);
  private readonly api = inject(ApiClient);
  private readonly clock = inject(CLOCK);

  /** Entries not yet fully delivered (for the setup screen and the leaderboard merge). */
  readonly entries = signal<readonly OutboxEntry[]>([]);
  readonly deadLetterCount = signal(0);
  readonly flushing = signal(false);

  private running: Promise<void> | null = null;
  private again = false;
  /** The pass scheduled by `again` should also ignore the backoff. */
  private againNow = false;
  private readonly flushedListeners: ((dates: string[]) => void)[] = [];

  /** Called with the set dates whose sessions were just delivered. */
  onFlushed(listener: (dates: string[]) => void): void {
    this.flushedListeners.push(listener);
  }

  async refresh(): Promise<void> {
    const all = await this.storage.getAll('outbox');
    this.entries.set([...all].sort((a, b) => a.createdAt - b.createdAt));
    this.deadLetterCount.set((await this.storage.keys('deadLetter')).length);
  }

  async enqueue(result: SessionResult): Promise<void> {
    const now = this.clock.wallNow();
    const entry: OutboxEntry = {
      session: toPayload(result),
      sessionSent: false,
      contact: null,
      contactSent: false,
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      distance: result.distance,
    };
    await this.storage.put('outbox', result.id, entry);
    await this.refresh();
    void this.flush();
  }

  async attachEmail(sessionId: string, email: string): Promise<void> {
    const entry = await this.storage.get('outbox', sessionId);
    if (!entry) return;
    await this.storage.put('outbox', sessionId, {
      ...entry,
      contact: { email },
      contactSent: false,
      nextAttemptAt: this.clock.wallNow(),
    });
    await this.refresh();
    void this.flush();
  }

  async clearDeadLetters(): Promise<void> {
    await this.storage.clear('deadLetter');
    await this.refresh();
  }

  /**
   * Only one flush runs at a time; a call during a flush schedules one more pass.
   * `ignoreBackoff`: send every entry now, even ones still waiting out a retry delay. Used when the
   * connection comes back: games played offline go out right away instead of after the backoff
   * (which is meant for a server that is up but failing).
   */
  flush(ignoreBackoff = false): Promise<void> {
    if (this.running) {
      this.again = true;
      this.againNow ||= ignoreBackoff;
      return this.running;
    }
    this.flushing.set(true);
    this.running = (async () => {
      let now = ignoreBackoff;
      try {
        do {
          this.again = false;
          await this.flushOnce(now);
          now = this.againNow;
          this.againNow = false;
        } while (this.again);
      } finally {
        this.running = null;
        this.flushing.set(false);
      }
    })();
    return this.running;
  }

  private async flushOnce(ignoreBackoff: boolean): Promise<void> {
    const now = this.clock.wallNow();
    const due = (await this.storage.getAll('outbox'))
      .filter((e) => ignoreBackoff || e.nextAttemptAt <= now)
      .sort((a, b) => a.createdAt - b.createdAt);
    const delivered = new Set<string>();

    for (const original of due) {
      let entry = original;
      const id = entry.session.id;
      try {
        if (!entry.sessionSent) {
          await this.api.postSession(entry.session);
          entry = { ...entry, sessionSent: true };
          delivered.add(entry.session.questionSetId);
        }
        if (entry.sessionSent && entry.contact && !entry.contactSent) {
          await this.api.postContact(id, entry.contact.email);
          entry = { ...entry, contactSent: true };
        }
        // An email may have been attached while we were sending: never drop it.
        const latest = await this.storage.get('outbox', id);
        if (latest?.contact && latest.contact.email !== entry.contact?.email) {
          entry = { ...entry, contact: latest.contact, contactSent: false };
          this.again = true;
        }
        if (entry.sessionSent && (!entry.contact || entry.contactSent)) {
          await this.storage.delete('outbox', id);
        } else {
          await this.storage.put('outbox', id, entry);
        }
      } catch (err) {
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 400) {
          await this.storage.delete('outbox', id);
          await this.storage.put('deadLetter', id, { ...entry, error: err instanceof Error ? err.message : 'bad request' });
          continue;
        }
        // Network error, 5xx, or contact 404 (session not stored yet): retry later with backoff.
        const latest = await this.storage.get('outbox', id);
        const attempts = entry.attempts + 1;
        await this.storage.put('outbox', id, {
          ...entry,
          contact: latest?.contact ?? entry.contact,
          attempts,
          nextAttemptAt: now + backoffMs(attempts),
        });
      }
    }

    await this.refresh();
    if (delivered.size) {
      const dates = [...delivered];
      for (const listener of this.flushedListeners) listener(dates);
    }
  }
}
