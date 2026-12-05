import { Injectable, inject, isDevMode, signal } from '@angular/core';
import { AppStorage } from '../storage/db';

/** Default device key in dev builds, so `npm start` works against the built-in mock server. */
export const DEV_DEVICE_KEY = 'dev-tablet';

/**
 * Server URL + device key for this tablet, entered on the hidden setup screen (plan §1.1, §3.10).
 * Never compiled into the bundle (except the dev-only mock key).
 */
@Injectable({ providedIn: 'root' })
export class DeviceSettings {
  private readonly storage = inject(AppStorage);

  /** Blank = same origin. */
  readonly serverUrl = signal('');
  readonly deviceKey = signal(isDevMode() ? DEV_DEVICE_KEY : '');
  /** Set when the server answers 401; the outbox stops flushing until the key is changed. */
  readonly keyInvalid = signal(false);

  async load(): Promise<void> {
    const saved = await this.storage.get('settings', 'device');
    if (saved) {
      this.serverUrl.set(saved.serverUrl);
      this.deviceKey.set(saved.deviceKey);
    }
  }

  async save(serverUrl: string, deviceKey: string): Promise<void> {
    const value = { serverUrl: serverUrl.trim().replace(/\/+$/, ''), deviceKey: deviceKey.trim() };
    await this.storage.put('settings', 'device', value);
    this.serverUrl.set(value.serverUrl);
    this.deviceKey.set(value.deviceKey);
    this.keyInvalid.set(false);
  }
}
