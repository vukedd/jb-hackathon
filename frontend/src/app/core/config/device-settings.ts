import { Injectable, inject, signal } from '@angular/core';
import { AppStorage } from '../storage/db';

/**
 * Server URL for this device, entered on the hidden setup screen (plan §1.1, §3.10).
 * Blank = same origin, which is what phones opening the QR link use.
 * There is no device key: players join from their own phones, so the API is open.
 */
@Injectable({ providedIn: 'root' })
export class DeviceSettings {
  private readonly storage = inject(AppStorage);

  /** Blank = same origin. */
  readonly serverUrl = signal('');

  async load(): Promise<void> {
    const saved = await this.storage.get('settings', 'device');
    if (saved) this.serverUrl.set(saved.serverUrl);
  }

  async save(serverUrl: string): Promise<void> {
    const value = { serverUrl: serverUrl.trim().replace(/\/+$/, '') };
    await this.storage.put('settings', 'device', value);
    this.serverUrl.set(value.serverUrl);
  }
}
