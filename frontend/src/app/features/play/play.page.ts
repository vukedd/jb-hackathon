import { Component, OnInit, computed, inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { CLIMB_MS } from '../../core/config/game.config';
import { LeaderboardRepository } from '../../core/leaderboard/leaderboard.repository';
import { GameEngine } from '../../game/engine/game-engine.service';
import { PlayerSession } from '../../game/engine/player-session';
import { OfficeMap } from '../../shared/office-map/office-map';
import { EmailView } from './email-view/email-view';
import { QuestionView } from './question-view/question-view';
import { SummaryView } from './summary-view/summary-view';
import { ThanksView } from './thanks-view/thanks-view';

/** /play without a username goes to /username first (plan §3.3). */
export const requireUsername: CanActivateFn = () =>
  inject(PlayerSession).username() ? true : inject(Router).createUrlTree(['/username']);

/**
 * Hosts the whole game: intro → questions → summary → email → thanks.
 * No route changes mid-game; the view follows the engine's phase.
 */
@Component({
  selector: 'app-play-page',
  imports: [OfficeMap, QuestionView, SummaryView, EmailView, ThanksView],
  providers: [GameEngine],
  template: `
    <div class="page">
      <section class="pane">
        @switch (engine.phase()) {
          @case ('intro') {
            <div class="stack intro">
              <p class="eyebrow">// fun main() {{ '{' }} travel(from = Belgrade) {{ '}' }}</p>
              <h1 class="intro-title">Get ready, {{ engine.username() }}!</h1>
              <p class="intro-text">
                {{ engine.totalQuestions() }} questions · 25 s each. Type as many guesses as you like; the rarer the
                accepted answer, the further Kodee travels through the JetBrains offices.
              </p>
            </div>
          }
          @case ('summary') {
            <app-summary-view />
          }
          @case ('email') {
            <app-email-view />
          }
          @case ('thanks') {
            <app-thanks-view />
          }
          @default {
            <app-question-view />
          }
        }
      </section>

      <app-office-map
        class="side"
        follow
        [me]="me()"
        [players]="rivals()"
        [kodeeState]="engine.kodeeState()"
        [travelMs]="climbMs"
        [kodeeAtY]="0.32"
      />
    </div>
  `,
  styleUrl: './play.page.css',
})
export class PlayPage implements OnInit {
  protected readonly engine = inject(GameEngine);
  private readonly player = inject(PlayerSession);
  private readonly router = inject(Router);
  private readonly leaderboard = inject(LeaderboardRepository);
  protected readonly climbMs = CLIMB_MS;

  /** Kodee on the map: every meter earned is one km of travel. */
  protected readonly me = computed(() => ({ username: this.engine.username(), meters: this.engine.totalDistance() }));

  /** Today's other players, shown as pins Kodee travels past. */
  protected readonly rivals = computed(() => {
    const date = this.engine.questionSet()?.date;
    return date ? this.leaderboard.rivalsFor(date, this.engine.sessionId()) : [];
  });

  ngOnInit(): void {
    const name = this.player.username();
    if (!name || !this.engine.start(name)) {
      void this.router.navigateByUrl(name ? '/' : '/username');
      return;
    }
    const date = this.engine.questionSet()?.date;
    if (date) void this.leaderboard.load(date).then(() => this.leaderboard.refresh(date));
  }
}
