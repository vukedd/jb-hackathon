import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../api/api.client';

export type ConnectivityStatus = 'online' | 'unreachable' | 'offline';

/** Browser online flag, confirmed with a cheap /healthz call. */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  private readonly api = inject(ApiClient);

  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  /** null = not checked yet. */
  readonly reachable = signal<boolean | null>(null);
  readonly status = computed<ConnectivityStatus>(() =>
    !this.online() ? 'offline' : this.reachable() === false ? 'unreachable' : 'online',
  );

  constructor() {
    if (typeof window === 'undefined') return;
    const up = () => {
      this.online.set(true);
      void this.check();
    };
    const down = () => {
      this.online.set(false);
      this.reachable.set(false);
    };
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    });
  }

  async check(): Promise<boolean> {
    try {
      await this.api.healthz();
      this.reachable.set(true);
      return true;
    } catch {
      this.reachable.set(false);
      return false;
    }
  }
}
