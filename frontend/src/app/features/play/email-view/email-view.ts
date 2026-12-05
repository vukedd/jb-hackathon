import { Component, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { GameEngine } from '../../../game/engine/game-engine.service';
import { IdleResetDirective } from '../../../shared/idle-reset.directive';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Optional email. The run is already saved; this only attaches a contact to it. */
@Component({
  selector: 'app-email-view',
  hostDirectives: [IdleResetDirective],
  template: `
    <form class="stack" (submit)="send($event)">
      <p class="eyebrow">// optional</p>
      <h1 class="heading">Want JetBrains to reach out?</h1>
      <p class="hint">
        Leave your email for internship and student news. Your trip is already saved either way.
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
export class EmailView {
  private readonly engine = inject(GameEngine);
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>('emailInput');

  protected readonly email = signal('');
  protected readonly touched = signal(false);
  protected readonly valid = computed(() => EMAIL.test(this.email().trim()));

  constructor() {
    afterNextRender(() => this.input().nativeElement.focus());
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
