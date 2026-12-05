import { Component, computed, input } from '@angular/core';
import { NERVOUS_AT_MS, PANIC_AT_MS } from '../../core/config/game.config';

/** Countdown bar: calm → amber at NERVOUS_AT_MS → red pulse at PANIC_AT_MS. Width via transform only. */
@Component({
  selector: 'app-timer-bar',
  template: `
    <div class="fill" [style.transform]="'scaleX(' + fraction() + ')'"></div>
    <span class="text">⏱ {{ seconds() }}s</span>
  `,
  styleUrl: './timer-bar.css',
  host: {
    role: 'timer',
    '[attr.aria-label]': 'seconds() + " seconds left"',
    '[class.warn]': 'warnings() && remainingMs() <= nervousAtMs',
    '[class.urgent]': 'warnings() && remainingMs() <= panicAtMs',
  },
})
export class TimerBar {
  readonly remainingMs = input.required<number>();
  readonly totalMs = input.required<number>();
  /** Amber/red states; off for the reading countdown. */
  readonly warnings = input(true);

  protected readonly nervousAtMs = NERVOUS_AT_MS;
  protected readonly panicAtMs = PANIC_AT_MS;

  protected readonly fraction = computed(() =>
    this.totalMs() > 0 ? Math.min(1, Math.max(0, this.remainingMs() / this.totalMs())) : 0,
  );
  protected readonly seconds = computed(() => Math.ceil(this.remainingMs() / 1000));
}
