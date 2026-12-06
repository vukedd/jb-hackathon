import { Component, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SoundEffectsService } from '../../core/audio/sound-effects.service';
import { ApiClient } from '../../core/api/api.client';
import { PLAYERS_LIMIT, USERNAME_MAX } from '../../core/config/game.config';
import { usernameKey, validateUsername } from '../../core/config/username-rules';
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
          <p class="hint">It appears on today's leaderboard, so it must be your own. No email needed to play.</p>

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
            <button type="submit" class="btn btn-primary" [disabled]="!!error() || checking()">
              {{ checking() ? 'Checking…' : "Let's go ✈" }}
            </button>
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
  private readonly api = inject(ApiClient);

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
  protected readonly checking = signal(false);
  /** usernameKey of a name found taken today, so its error shows until the name changes. */
  private readonly takenKey = signal<string | null>(null);
  protected readonly error = computed(() => {
    const invalid = validateUsername(this.name());
    if (invalid) return invalid;
    const name = this.name().trim();
    return this.takenKey() === usernameKey(name)
      ? `"${name}" is already on today's leaderboard. Try another one, like ${suggestAnother(name)}.`
      : null;
  });

  constructor() {
    afterNextRender(() => this.input().nativeElement.focus());
  }

  protected onInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
    this.touched.set(true);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.touched.set(true);
    if (this.error() || this.checking()) return;
    const name = this.name().trim();
    const date = this.content.chooseSet()?.date;
    if (date && !this.player.playedHere(date, name)) {
      this.checking.set(true);
      const free = await this.isFree(name, date);
      this.checking.set(false);
      if (!free) {
        this.takenKey.set(usernameKey(name));
        return;
      }
    }
    this.player.username.set(name);
    this.sound.launch();
    void this.router.navigateByUrl('/play');
  }

  /**
   * Names are unique per day. Checks this device's copy of today's board first (works offline),
   * then asks the server. If the server cannot be reached in time the name is allowed: playing
   * offline must keep working, and the leaderboard keeps one row per name anyway.
   */
  private async isFree(name: string, date: string): Promise<boolean> {
    const key = usernameKey(name);
    if (this.leaderboard.topFor(date, null, PLAYERS_LIMIT).rows.some((r) => usernameKey(r.username) === key)) {
      return false;
    }
    try {
      return await Promise.race([
        this.api.usernameAvailable(name, date),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(true), NAME_CHECK_TIMEOUT_MS)),
      ]);
    } catch {
      return true;
    }
  }
}

/** How long the name check may take before the game starts anyway (slow booth Wi-Fi). */
const NAME_CHECK_TIMEOUT_MS = 2500;

/** "andrija1" → "andrija2", "ana" → "ana2" (kept within USERNAME_MAX). */
export function suggestAnother(name: string): string {
  const m = /^(.*?)(\d+)$/u.exec(name);
  const next = m ? `${m[1]}${Number(m[2]) + 1}` : `${name}2`;
  return [...next].length <= USERNAME_MAX ? next : [...name].slice(0, USERNAME_MAX - 1).join('') + '2';
}
