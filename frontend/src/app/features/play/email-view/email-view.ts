import { Component, ElementRef, OnInit, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { SoundEffectsService } from '../../../core/audio/sound-effects.service';
import { QuestionSetRepository } from '../../../core/content/question-set.repository';
import { LeaderboardRepository } from '../../../core/leaderboard/leaderboard.repository';
import { GameEngine } from '../../../game/engine/game-engine.service';
import { careerLevelFor, tierInfo } from '../../../game/scoring/scoring';
import { IdleResetDirective } from '../../../shared/idle-reset.directive';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** How many places count as prize places (the podium on the leaderboard). */
const PRIZE_PLACES = 3;

/**
 * First screen after the last question: a short result (level, km, place today), then the optional email.
 * The run is already saved; this only attaches a contact to it. The full results page comes after it,
 * so the Instagram / careers links there can't make the player skip the email.
 */
@Component({
  selector: 'app-email-view',
  hostDirectives: [IdleResetDirective],
  template: `
    <form class="stack" (submit)="send($event)">
      @if (result(); as r) {
        <div class="result">
          <p class="eyebrow">// run complete · {{ r.username }}</p>
          <h1 class="level" [style.color]="level().accent">{{ level().badge }} {{ level().label }}</h1>
          <p class="score">
            <strong>{{ r.distance }} km</strong>
            @if (place(); as p) {
              · <strong [class.prize]="p <= prizePlaces">#{{ p }}</strong> today
            }
          </p>
        </div>
      }

      <h2 class="heading">
        @if (inPrizePlaces()) {
          You're in the top 3: leave your email to get your prize!
        } @else {
          Stay in touch with us
        }
      </h2>
      <p class="hint">
        Leave your email and we'll let you know if you win a JetBrains prize today.
      </p>
      <!-- Consent text placeholder for the real fair (plan Part 5: not in the demo). -->

      <input
        #emailInput
        class="input"
        [class.invalid]="touched() && !valid()"
        type="email"
        inputmode="email"
        placeholder="you@example.com"
        aria-label="Email address"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="send"
        [value]="email()"
        (input)="onInput($event)"
      />
      @if (touched() && !valid()) {
        <p class="error" role="alert">That doesn't look like an email address.</p>
      }

      <div class="actions">
        <button type="submit" class="btn btn-primary" [disabled]="!valid()">Send</button>
        <button type="button" class="btn btn-skip" (click)="skip()">Skip</button>
      </div>
    </form>
  `,
  styleUrl: './email-view.css',
})
export class EmailView implements OnInit {
  private readonly engine = inject(GameEngine);
  private readonly content = inject(QuestionSetRepository);
  private readonly leaderboard = inject(LeaderboardRepository);
  private readonly sound = inject(SoundEffectsService);

  protected readonly prizePlaces = PRIZE_PLACES;
  protected readonly result = computed(() => this.engine.finalResult());

  protected readonly level = computed(() => {
    const level = careerLevelFor(this.result()?.distance ?? 0, this.content.tiers());
    return { ...level, ...tierInfo(level.tier, this.content.tiers()) };
  });

  /** Today's place: server board + unsent runs + this run (updates when the leaderboard refreshes). */
  protected readonly place = computed(() => {
    const r = this.result();
    if (!r) return null;
    const view = this.leaderboard.topFor(
      r.setDate,
      { id: r.id, username: r.username, distance: r.distance, finishedAt: r.finishedAt },
      1000,
    );
    return view.rows.find((row) => row.highlight)?.rank ?? null;
  });

  protected readonly inPrizePlaces = computed(() => {
    const p = this.place();
    return p !== null && p <= PRIZE_PLACES && (this.result()?.distance ?? 0) > 0;
  });
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('emailInput');

  protected readonly email = signal('');
  protected readonly touched = signal(false);
  protected readonly valid = computed(() => EMAIL.test(this.email().trim()));

  constructor() {
    afterNextRender(() => this.input().nativeElement.focus());
  }

  ngOnInit(): void {
    this.sound.finished();
    const r = this.result();
    if (r) void this.leaderboard.refresh(r.setDate);
  }

  protected onInput(event: Event): void {
    this.email.set((event.target as HTMLInputElement).value);
    this.touched.set(true);
  }

  protected send(event: Event): void {
    event.preventDefault();
    this.touched.set(true);
    if (this.valid()) this.engine.submitEmail(this.email().trim());
  }

  protected skip(): void {
    this.engine.submitEmail(null);
  }
}
