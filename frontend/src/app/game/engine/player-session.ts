import { Injectable, signal } from '@angular/core';

/** Who is about to play. Set on /username, read by /play, cleared when the run ends. */
@Injectable({ providedIn: 'root' })
export class PlayerSession {
  readonly username = signal<string | null>(null);

  clear(): void {
    this.username.set(null);
  }
}
