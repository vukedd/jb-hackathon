import { Injectable } from '@angular/core';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { LeaderboardEntry, QuestionSet, SessionPayload, Tier } from '../api/api.models';

/** Plan §3.4. Values per store; keys are out-of-line strings (date, session id, ...). */
export interface CachedQuestionSet extends QuestionSet {
  readonly fetchedAt: number;
}

export interface CachedLeaderboard {
  readonly date: string;
  readonly entries: readonly LeaderboardEntry[];
  readonly fetchedAt: number;
}

export interface OutboxEntry {
  /** Body for POST /sessions (plan §1.5). */
  readonly session: SessionPayload;
  readonly sessionSent: boolean;
  readonly contact: { readonly email: string } | null;
  readonly contactSent: boolean;
  readonly attempts: number;
  /** Epoch ms, for backoff. */
  readonly nextAttemptAt: number;
  readonly createdAt: number;
  /** Client-computed distance, used only to show unsent runs on the leaderboard. Never sent. */
  readonly distance: number;
}

export interface DeadLetterEntry extends OutboxEntry {
  readonly error: string;
}

export interface DeviceSettingsValue {
  readonly serverUrl: string;
  /** Where the "scan to play" QR code points. Missing/blank = default (see DeviceSettings.joinLink). */
  readonly joinUrl?: string;
}

export interface StoreValues {
  questionSets: CachedQuestionSet;
  tiers: readonly Tier[];
  leaderboards: CachedLeaderboard;
  outbox: OutboxEntry;
  deadLetter: DeadLetterEntry;
  settings: DeviceSettingsValue;
}

export type StoreName = keyof StoreValues;

const STORES: readonly StoreName[] = ['questionSets', 'tiers', 'leaderboards', 'outbox', 'deadLetter', 'settings'];

/**
 * Typed access to persistent data. Nothing else in the app talks to IndexedDB directly.
 * Tests swap in {@link MemoryStorage}.
 */
@Injectable({ providedIn: 'root', useFactory: () => new IdbStorage() })
export abstract class AppStorage {
  abstract get<S extends StoreName>(store: S, key: string): Promise<StoreValues[S] | undefined>;
  abstract getAll<S extends StoreName>(store: S): Promise<StoreValues[S][]>;
  abstract keys(store: StoreName): Promise<string[]>;
  abstract put<S extends StoreName>(store: S, key: string, value: StoreValues[S]): Promise<void>;
  abstract delete(store: StoreName, key: string): Promise<void>;
  abstract clear(store: StoreName): Promise<void>;

  /** Startup cleanup: drop question sets and leaderboards older than today − 1. */
  async pruneBefore(cutoffDate: string): Promise<void> {
    for (const store of ['questionSets', 'leaderboards'] as const) {
      for (const key of await this.keys(store)) {
        if (key < cutoffDate) await this.delete(store, key);
      }
    }
  }
}

type Schema = DBSchema & { [K in StoreName]: { key: string; value: StoreValues[K] } };

export class IdbStorage extends AppStorage {
  private db: Promise<IDBPDatabase<Schema>> | undefined;

  private open(): Promise<IDBPDatabase<Schema>> {
    this.db ??= openDB<Schema>('jetbrillion', 1, {
      upgrade(db) {
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      },
    });
    return this.db;
  }

  async get<S extends StoreName>(store: S, key: string): Promise<StoreValues[S] | undefined> {
    return (await this.open()).get(store, key) as Promise<StoreValues[S] | undefined>;
  }

  async getAll<S extends StoreName>(store: S): Promise<StoreValues[S][]> {
    return (await this.open()).getAll(store) as Promise<StoreValues[S][]>;
  }

  async keys(store: StoreName): Promise<string[]> {
    return (await this.open()).getAllKeys(store) as Promise<string[]>;
  }

  async put<S extends StoreName>(store: S, key: string, value: StoreValues[S]): Promise<void> {
    await (await this.open()).put(store, value as never, key);
  }

  async delete(store: StoreName, key: string): Promise<void> {
    await (await this.open()).delete(store, key);
  }

  async clear(store: StoreName): Promise<void> {
    await (await this.open()).clear(store);
  }
}

/** In-memory implementation with the same interface (unit tests, or browsers without IndexedDB). */
export class MemoryStorage extends AppStorage {
  private readonly data = new Map<StoreName, Map<string, unknown>>(STORES.map((s) => [s, new Map()]));

  private bucket(store: StoreName): Map<string, unknown> {
    return this.data.get(store)!;
  }

  async get<S extends StoreName>(store: S, key: string): Promise<StoreValues[S] | undefined> {
    return structuredClone(this.bucket(store).get(key)) as StoreValues[S] | undefined;
  }

  async getAll<S extends StoreName>(store: S): Promise<StoreValues[S][]> {
    return [...this.bucket(store).entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, v]) => structuredClone(v) as StoreValues[S]);
  }

  async keys(store: StoreName): Promise<string[]> {
    return [...this.bucket(store).keys()].sort();
  }

  async put<S extends StoreName>(store: S, key: string, value: StoreValues[S]): Promise<void> {
    this.bucket(store).set(key, structuredClone(value));
  }

  async delete(store: StoreName, key: string): Promise<void> {
    this.bucket(store).delete(key);
  }

  async clear(store: StoreName): Promise<void> {
    this.bucket(store).clear();
  }
}
