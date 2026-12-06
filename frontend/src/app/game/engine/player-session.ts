import { Injectable, signal } from '@angular/core';
import { usernameKey } from '../../core/config/username-rules';

/** localStorage key: { date, keys } — the usernames this device has played under that day. */
const MY_NAMES_KEY = 'jetbrillion.myNames';

interface MyNames {
  readonly date: string;
  readonly keys: readonly string[];
}

/** Who is about to play. Set on /username, read by /play, cleared when the run ends. */
@Injectable({ providedIn: 'root' })
export class PlayerSession {
  readonly username = signal<string | null>(null);

  clear(): void {
    this.username.set(null);
  }

  /**
   * True if this device already played under this name on that day. Such a name is "yours":
   * you may play again under it (the leaderboard keeps your best run), even though the server
   * says it is taken.
   */
  playedHere(date: string, name: string): boolean {
    const mine = this.readMyNames();
    return mine?.date === date && mine.keys.includes(usernameKey(name));
  }

  /** Called when a game starts. Keeps only the current day. */
  rememberPlayed(date: string, name: string): void {
    const mine = this.readMyNames();
    const keys = mine?.date === date ? mine.keys : [];
    const key = usernameKey(name);
    if (keys.includes(key)) return;
    try {
      localStorage.setItem(MY_NAMES_KEY, JSON.stringify({ date, keys: [...keys, key] } satisfies MyNames));
    } catch {
      // Storage full or blocked: the name check simply treats the name as someone else's.
    }
  }

  private readMyNames(): MyNames | null {
    try {
      const raw = localStorage.getItem(MY_NAMES_KEY);
      return raw ? (JSON.parse(raw) as MyNames) : null;
    } catch {
      return null;
    }
  }
}
