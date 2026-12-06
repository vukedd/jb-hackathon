import { TestBed } from '@angular/core/testing';
import { AppStorage, MemoryStorage } from '../storage/db';
import { DeviceSettings } from './device-settings';
import { DEFAULT_JOIN_URL } from './game.config';

describe('DeviceSettings.joinLink (the "scan to play" QR)', () => {
  let settings: DeviceSettings;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: AppStorage, useValue: new MemoryStorage() }] });
    settings = TestBed.inject(DeviceSettings);
  });

  it('defaults to the public https address when this page is local', () => {
    expect(settings.joinLink()).toBe(DEFAULT_JOIN_URL);
  });

  it('uses the saved QR link, without a trailing slash, and keeps it across loads', async () => {
    await settings.save('', ' https://play.example.com/ ');
    expect(settings.joinLink()).toBe('https://play.example.com');
    const again = TestBed.runInInjectionContext(() => new DeviceSettings());
    await again.load();
    expect(again.joinLink()).toBe('https://play.example.com');
  });
});
