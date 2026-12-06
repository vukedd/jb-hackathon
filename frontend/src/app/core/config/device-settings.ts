import { Injectable, computed, inject, signal } from '@angular/core';
import { AppStorage } from '../storage/db';
import { DEFAULT_JOIN_URL } from './game.config';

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
  /** Where the "scan to play" QR code points. Blank = see joinLink. */
  readonly joinUrl = signal('');

  /**
   * The QR link: the setting; else this page's own address when it is a public https one (any
   * deploy); else DEFAULT_JOIN_URL (on localhost or a LAN http address, other phones can't use
   * this page's address, and offline mode needs https).
   */
  readonly joinLink = computed(() => {
    if (this.joinUrl()) return this.joinUrl();
    const origin = typeof location === 'undefined' ? '' : location.origin;
    const isPublicHttps = origin.startsWith('https://') && !/^https:\/\/(localhost|127\.|\[::1\])/.test(origin);
    return isPublicHttps ? origin : DEFAULT_JOIN_URL;
  });

  async load(): Promise<void> {
    const saved = await this.storage.get('settings', 'device');
    if (saved) {
      this.serverUrl.set(saved.serverUrl);
      this.joinUrl.set(saved.joinUrl ?? '');
    }
  }

  async save(serverUrl: string, joinUrl = this.joinUrl()): Promise<void> {
    const value = { serverUrl: trimUrl(serverUrl), joinUrl: trimUrl(joinUrl) };
    await this.storage.put('settings', 'device', value);
    this.serverUrl.set(value.serverUrl);
    this.joinUrl.set(value.joinUrl);
  }
}

function trimUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}
