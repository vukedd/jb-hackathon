import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { AppStorage, MemoryStorage } from './core/storage/db';
import { Home } from './features/home/home';

describe('App shell', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [App, Home],
      providers: [provideRouter(routes), provideHttpClient(), { provide: AppStorage, useClass: MemoryStorage }],
    });
  });

  it('creates the IDE frame with its tabs', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const tabs = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.tab')].map((t) => t.textContent?.trim());
    expect(tabs).toEqual(['Welcome.kt', 'Game.kt', 'Leaderboard.kt']);
  });

  it('Home shows the title, and "Setting up…" while there is no content', () => {
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('JETBRILLION');
    expect(el.querySelector('.btn-primary')?.textContent).toContain('Setting up');
  });
});
