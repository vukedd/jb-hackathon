import { Component, computed, inject } from '@angular/core';
import { GameEngine } from '../../../game/engine/game-engine.service';

/** Shown for THANK_YOU_MS; the engine then resets and returns to Home. */
@Component({
  selector: 'app-thanks-view',
  template: `
    <div class="stack thanks">
      <h1 class="heading">Thanks for travelling, {{ engine.username() }}!</h1>
      <p class="text">Kodee travelled <strong>{{ engine.totalDistance() }} km</strong> with you. He is proud of you.</p>
      <p class="hint">Next player in {{ seconds() }}s…</p>
    </div>
  `,
  styles: `
    :host { display: block; width: 100%; }
    .thanks { text-align: center; align-items: center; }
    .heading {
      margin: 0;
      font-family: 'Silkscreen', monospace;
      font-size: clamp(24px, 6vw, 40px);
      background: linear-gradient(90deg, #FC801D, #FDB60D, #00E5FF);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    .text { margin: 0; font-size: 16px; color: #DFE1E5; }
    .text strong { color: #00E5FF; }
    .hint { margin: 0; font-size: 12px; color: #8C8F97; }
  `,
})
export class ThanksView {
  protected readonly engine = inject(GameEngine);
  protected readonly seconds = computed(() => Math.ceil(this.engine.remainingMs() / 1000));
}
