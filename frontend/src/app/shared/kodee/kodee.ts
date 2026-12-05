import { Component, input } from '@angular/core';
import type { KodeeState } from '../../game/engine/game.models';

/**
 * Kodee mascot. Fixed API (plan §3.7 / §3.1): one `state` input, one visual per state.
 * All animation lives in kodee.css (transform / opacity only).
 */
@Component({
  selector: 'app-kodee',
  templateUrl: './kodee.html',
  styleUrl: './kodee.css',
  host: {
    role: 'img',
    '[attr.aria-label]': '"Kodee is " + state()',
    '[attr.data-state]': 'state()',
  },
})
export class Kodee {
  readonly state = input<KodeeState>('idle');
}
