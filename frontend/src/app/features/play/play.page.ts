import { Component, ElementRef, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { LeaderboardRepository } from '../../core/leaderboard/leaderboard.repository';
import { GameEngine } from '../../game/engine/game-engine.service';
import { PlayerSession } from '../../game/engine/player-session';
import { OfficeMap } from '../../shared/office-map/office-map';
import { EmailView } from './email-view/email-view';
import { QuestionView } from './question-view/question-view';
import { SummaryView } from './summary-view/summary-view';

/** Finish screen on phones: the map's collapsed height (px) and its expanded share of the screen height. */
const FINISH_MAP_MIN = 150;
const FINISH_MAP_SHARE = 0.5;

/** /play without a username goes to /username first (plan §3.3). */
export const requireUsername: CanActivateFn = () =>
  inject(PlayerSession).username() ? true : inject(Router).createUrlTree(['/username']);

/**
 * Hosts the whole game: intro → questions → email (with a short result) → results page.
 * No route changes mid-game; the view follows the engine's phase.
 */
@Component({
  selector: 'app-play-page',
  imports: [OfficeMap, QuestionView, SummaryView, EmailView],
  providers: [GameEngine],
  template: `
    <div
      class="page"
      [class.finish]="finish()"
      [class.email]="engine.phase() === 'email'"
      [class.reading]="engine.phase() === 'reading'"
      [class.map-clear]="mapClear()"
      [style.--finish-map-full.px]="finishMapFull()"
      [style.--finish-map-h.px]="finishMapHeight()"
    >
      <section class="pane" #pane (scroll)="scrollTop.set(pane.scrollTop)">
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
          @default {
            <app-question-view />
          }
        }
      </section>

      @if (engine.flyingHint(); as hint) {
        <div class="flying-hint" role="status">
          <span class="plane" aria-hidden="true">✈</span>
          <span class="banner">✦ Psst… try <strong>{{ hint }}</strong>!</span>
        </div>
      }

      <app-office-map
        class="side"
        follow
        [me]="me()"
        [kodeeState]="engine.kodeeState()"
        [travelMs]="engine.climbMs()"
        [kodeeAtY]="0.45"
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

  /**
   * Finish screen on phones: the map starts big and collapses while the page scrolls, then stays
   * fixed at the top (CSS in play.page.css, phones only; wider screens ignore these values).
   */
  protected readonly finish = computed(() => this.engine.phase() === 'summary');
  /** Answering, or Kodee travelling after an accepted answer (before the result screen): keep the map clear. */
  protected readonly mapClear = computed(() => {
    const phase = this.engine.phase();
    return phase === 'answering' || (phase === 'resolved' && !this.engine.showResultCard());
  });
  private readonly pane = viewChild.required<ElementRef<HTMLElement>>('pane');
  protected readonly scrollTop = signal(0);
  /** Expanded height: half the screen. */
  protected readonly finishMapFull = signal(FINISH_MAP_MIN);
  protected readonly finishMapHeight = computed(() =>
    Math.max(FINISH_MAP_MIN, this.finishMapFull() - this.scrollTop()),
  );

  constructor() {
    // Entering the finish screen: start at the top with the map expanded.
    effect(() => {
      if (!this.finish()) return;
      untracked(() => {
        this.finishMapFull.set(Math.max(FINISH_MAP_MIN, Math.round(window.innerHeight * FINISH_MAP_SHARE)));
        this.pane().nativeElement.scrollTop = 0;
        this.scrollTop.set(0);
      });
    });
  }

  /**
   * Kodee on the map: every meter earned is one km of travel. During the game he travels alone:
   * no other players on the map (they show up on the finish screen and the leaderboard).
   */
  protected readonly me = computed(() => ({ username: this.engine.username(), meters: this.engine.totalDistance() }));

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
