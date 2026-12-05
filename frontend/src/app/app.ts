import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { QuestionSetRepository } from './core/content/question-set.repository';
import { SoundEffectsService } from './core/audio/sound-effects.service';
import { ConnectivityService } from './core/sync/connectivity.service';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  protected readonly connectivity = inject(ConnectivityService);
  protected readonly sound = inject(SoundEffectsService);
  protected readonly content = inject(QuestionSetRepository);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Game.kt is the active tab for /username and /play. */
  protected readonly gameActive = computed(() => /^\/(username|play)/.test(this.url()));
}
