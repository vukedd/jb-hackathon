import { Component, computed, inject, isDevMode, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TIER_KEYS } from '../../core/api/api.models';
import { SoundEffectsService } from '../../core/audio/sound-effects.service';
import { QUESTIONS_PER_SESSION, climbMsFor } from '../../core/config/game.config';
import { LeaderboardRepository } from '../../core/leaderboard/leaderboard.repository';
import { QuestionSetRepository } from '../../core/content/question-set.repository';
import { AppUpdateService } from '../../core/sync/app-update.service';
import { KODEE_STATES, type KodeeState } from '../../game/engine/game.models';
import { tierInfo } from '../../game/scoring/scoring';
import { OfficeMap } from '../../shared/office-map/office-map';
import { LongPressDirective } from '../../shared/long-press.directive';

@Component({
  selector: 'app-home',
  imports: [OfficeMap, RouterLink, LongPressDirective],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home {
  private readonly router = inject(Router);
  protected readonly content = inject(QuestionSetRepository);
  protected readonly update = inject(AppUpdateService);
  protected readonly sound = inject(SoundEffectsService);

  protected readonly questionCount = QUESTIONS_PER_SESSION;
  protected readonly features = ['Zero Friction', 'Rare Answers', 'Offline-First'] as const;
  protected readonly tiers = computed(() => TIER_KEYS.map((key) => tierInfo(key, this.content.tiers())));

  /** Dev-only design controls (ai_agent_instructions §4). Not rendered in production builds. */
  protected readonly devMode = isDevMode();
  protected readonly kodeeStates = KODEE_STATES;
  protected readonly demoMeters = signal(0);
  protected readonly demoState = signal<KodeeState>('idle');
  protected readonly travelMs = signal(0);
  /** Kodee waits in Belgrade (the design controls move him along the trip). */
  protected readonly demoKodee = computed(() => ({ username: '', meters: this.demoMeters() }));

  private readonly leaderboard = inject(LeaderboardRepository);
  /** Today's players are already out on the trip. */
  protected readonly players = computed(() => {
    const date = this.content.chooseSet()?.date;
    return date ? this.leaderboard.rivalsFor(date) : [];
  });

  protected openSetup(): void {
    void this.router.navigateByUrl('/setup');
  }

  protected demoClimb(meters: number): void {
    const ms = climbMsFor(meters);
    this.travelMs.set(ms);
    this.demoState.set('climbing');
    this.demoMeters.update((m) => m + meters);
    setTimeout(() => this.demoState.set('celebrating'), ms);
  }

  protected demoReset(): void {
    this.demoMeters.set(0);
    this.demoState.set('idle');
  }
}
