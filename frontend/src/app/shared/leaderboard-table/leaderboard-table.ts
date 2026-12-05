import { Component, input } from '@angular/core';
import type { LeaderboardView } from '../../core/leaderboard/leaderboard.repository';

/** Top-N table used by the leaderboard page and the summary. */
@Component({
  selector: 'app-leaderboard-table',
  template: `
    @if (view().rows.length === 0 && !view().outsideRow) {
      <p class="empty">No trips yet today. Be the first!</p>
    } @else {
      <ol class="table">
        @for (row of view().rows; track row.id) {
          <li class="row" [class.me]="row.highlight">
            <span class="rank">{{ row.rank }}</span>
            <span class="name">{{ row.username }}</span>
            <span class="dist">{{ row.distance }} km</span>
          </li>
        }
        @if (view().outsideRow; as me) {
          <li class="row me outside">
            <span class="rank">—</span>
            <span class="name">{{ me.username }}</span>
            <span class="dist">{{ me.distance }} km</span>
          </li>
        }
      </ol>
    }
  `,
  styleUrl: './leaderboard-table.css',
})
export class LeaderboardTable {
  readonly view = input.required<LeaderboardView>();
}
