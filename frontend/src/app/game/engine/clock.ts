import { InjectionToken } from '@angular/core';
import { TIMEZONE } from '../../core/config/game.config';

/**
 * Time source for the whole app. Timers are deadline-based (`deadline − now()`),
 * so tests can swap in {@link FakeClock} and never wait for real time.
 */
export interface Clock {
  /** Monotonic milliseconds, for deadlines. */
  now(): number;
  /** Wall-clock epoch milliseconds, for timestamps. */
  wallNow(): number;
  /** Today's date (YYYY-MM-DD) in Europe/Belgrade. */
  today(): string;
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
}

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** YYYY-MM-DD for an instant, in Europe/Belgrade (not the tablet's own time zone). */
export function belgradeDate(epochMs: number): string {
  const parts = dateFormatter.formatToParts(new Date(epochMs));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export class RealClock implements Clock {
  now(): number {
    return performance.now();
  }

  wallNow(): number {
    return Date.now();
  }

  today(): string {
    return belgradeDate(Date.now());
  }

  requestFrame(callback: () => void): number {
    return requestAnimationFrame(callback);
  }

  cancelFrame(handle: number): void {
    cancelAnimationFrame(handle);
  }
}

/** Manual clock for tests: `advance(ms)` moves time forward in animation frames. */
export class FakeClock implements Clock {
  private time = 0;
  private wall: number;
  private nextHandle = 1;
  private frames = new Map<number, () => void>();

  constructor(wallStart = Date.parse('2026-12-10T09:00:00Z'), private readonly frameMs = 16) {
    this.wall = wallStart;
  }

  now(): number {
    return this.time;
  }

  wallNow(): number {
    return this.wall;
  }

  today(): string {
    return belgradeDate(this.wall);
  }

  requestFrame(callback: () => void): number {
    const handle = this.nextHandle++;
    this.frames.set(handle, callback);
    return handle;
  }

  cancelFrame(handle: number): void {
    this.frames.delete(handle);
  }

  /** Moves time without running any frame (like a backgrounded tab). */
  jump(ms: number): void {
    this.time += ms;
    this.wall += ms;
  }

  advance(ms: number): void {
    let left = ms;
    while (left > 0) {
      const step = Math.min(this.frameMs, left);
      this.time += step;
      this.wall += step;
      left -= step;
      const due = [...this.frames.values()];
      this.frames.clear();
      for (const cb of due) cb();
    }
  }
}

export const CLOCK = new InjectionToken<Clock>('Clock', {
  providedIn: 'root',
  factory: () => new RealClock(),
});
