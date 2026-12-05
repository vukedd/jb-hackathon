import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';

/** "New version available" flag. Shown on Home only, never mid-game (plan §3.12). */
@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly updates = inject(SwUpdate, { optional: true });
  readonly available = signal(false);

  constructor() {
    if (!this.updates?.isEnabled) return;
    this.updates.versionUpdates.subscribe((event) => {
      if (event.type === 'VERSION_READY') this.available.set(true);
    });
  }

  async reload(): Promise<void> {
    try {
      await this.updates?.activateUpdate();
    } finally {
      location.reload();
    }
  }
}
