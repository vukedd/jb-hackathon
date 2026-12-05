import { Directive, OnDestroy, OnInit, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { IDLE_RESET_MS } from '../core/config/game.config';
import { PlayerSession } from '../game/engine/player-session';

/**
 * Kiosk safety net (plan §3.11): no touch for IDLE_RESET_MS → back to Home.
 * Put it on non-game screens only (Username, Summary, Email, Leaderboard).
 */
@Directive({
  selector: '[appIdleReset]',
  host: {
    '(document:pointerdown)': 'restart()',
    '(document:keydown)': 'restart()',
    '(document:input)': 'restart()',
  },
})
export class IdleResetDirective implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly player = inject(PlayerSession);

  readonly idleMs = input(IDLE_RESET_MS);
  /** Emitted just before navigating home. */
  readonly idle = output<void>();

  private timer: ReturnType<typeof setTimeout> | undefined;

  ngOnInit(): void {
    this.restart();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  protected restart(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.idle.emit();
      this.player.clear();
      void this.router.navigateByUrl('/');
    }, this.idleMs());
  }
}
