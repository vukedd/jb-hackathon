import { Component, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SoundEffectsService } from '../../core/audio/sound-effects.service';
import { USERNAME_MAX } from '../../core/config/game.config';
import { validateUsername } from '../../core/config/username-rules';
import { PlayerSession } from '../../game/engine/player-session';
import { IdleResetDirective } from '../../shared/idle-reset.directive';
import { OfficeMap } from '../../shared/office-map/office-map';
import { LeaderboardRepository } from '../../core/leaderboard/leaderboard.repository';
import { QuestionSetRepository } from '../../core/content/question-set.repository';

@Component({
  selector: 'app-username',
  imports: [OfficeMap, RouterLink],
  hostDirectives: [IdleResetDirective],
  template: `
    <div class="page">
      <section class="pane">
        <form class="stack overlay-card" (submit)="submit($event)">
          <p class="eyebrow">// who's travelling?</p>
          <h1 class="heading">Pick a player name</h1>
          <p class="hint">It appears on today's leaderboard. No email needed to play.</p>

          <input
            #nameInput
            class="input"
            [class.invalid]="touched() && error()"
            type="text"
            placeholder="e.g. kotlin_kat"
            aria-label="Player name"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="go"
            [attr.maxlength]="maxLength"
            [value]="name()"
            (input)="onInput($event)"
          />
          @if (touched() && error(); as message) {
            <p class="error" role="alert">{{ message }}</p>
          }

          <div class="actions">
            <button type="submit" class="btn btn-primary" [disabled]="!!error()">Let's go ✈</button>
            <a class="btn btn-secondary" routerLink="/">Back</a>
          </div>
        </form>
      </section>
      <app-office-map class="side" follow [me]="kodee" [players]="players()" kodeeState="idle" />
    </div>
  `,
  styleUrl: './username.css',
})
export class Username {
  private readonly router = inject(Router);
  private readonly player = inject(PlayerSession);
  private readonly sound = inject(SoundEffectsService);
  private readonly leaderboard = inject(LeaderboardRepository);
  private readonly content = inject(QuestionSetRepository);

  /** Kodee waits in Belgrade, with today's players already out on the trip. */
  protected readonly kodee = { username: '', meters: 0 };
  protected readonly players = computed(() => {
    const date = this.content.chooseSet()?.date;
    return date ? this.leaderboard.rivalsFor(date) : [];
  });
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');

  protected readonly maxLength = USERNAME_MAX;
  protected readonly name = signal('');
  protected readonly touched = signal(false);
  protected readonly error = computed(() => validateUsername(this.name()));

  constructor() {
    afterNextRender(() => this.input().nativeElement.focus());
  }

  protected onInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
    this.touched.set(true);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.touched.set(true);
    if (this.error()) return;
    this.player.username.set(this.name().trim());
    this.sound.launch();
    void this.router.navigateByUrl('/play');
  }
}
