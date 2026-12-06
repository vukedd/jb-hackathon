import { Component, computed, effect, inject, input, signal } from '@angular/core';
import QRCode from 'qrcode';
import { DeviceSettings } from '../../core/config/device-settings';

/**
 * "Scan to play": a QR code for the public game address (DeviceSettings.joinLink), drawn in the
 * browser by the `qrcode` library, so it works without internet and needs no QR website.
 * Black on white with a quiet zone: phones read it from a few metres away.
 */
@Component({
  selector: 'app-join-qr',
  template: `
    @if (dataUrl(); as src) {
      <img class="code" [src]="src" [alt]="'QR code for ' + link()" width="512" height="512" />
    } @else {
      <div class="code placeholder" aria-hidden="true"></div>
    }
    <p class="link">{{ shortLink() }}</p>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .code {
      display: block;
      width: var(--qr-size, 280px);
      height: var(--qr-size, 280px);
      max-width: 100%;
      aspect-ratio: 1;
      border-radius: 12px;
      background: #ffffff;
      image-rendering: pixelated;
    }
    .link {
      margin: 0;
      font-family: 'JetBrains Mono', monospace;
      font-size: var(--qr-link-size, 15px);
      color: #dfe1e5;
      overflow-wrap: anywhere;
      text-align: center;
    }
  `,
})
export class JoinQr {
  private readonly settings = inject(DeviceSettings);

  /** Defaults to the device's join link. */
  readonly url = input<string | null>(null);
  protected readonly link = computed(() => this.url() ?? this.settings.joinLink());
  /** What people can type if they can't scan: the address without "https://". */
  protected readonly shortLink = computed(() => this.link().replace(/^https?:\/\//, ''));
  protected readonly dataUrl = signal<string | null>(null);

  constructor() {
    effect(() => {
      const link = this.link();
      QRCode.toDataURL(link, { errorCorrectionLevel: 'M', margin: 2, width: 512, color: { dark: '#000000', light: '#ffffff' } })
        .then((src) => {
          if (this.link() === link) this.dataUrl.set(src);
        })
        .catch(() => this.dataUrl.set(null));
    });
  }
}
