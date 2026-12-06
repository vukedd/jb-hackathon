import { Component, computed, input } from '@angular/core';
import type { LeaderboardRow, LeaderboardView } from '../../core/leaderboard/leaderboard.repository';

/** Podium order on screen: 2nd on the left, 1st in the middle, 3rd on the right. */
const PODIUM_ORDER = [1, 0, 2] as const;
const MEDALS = ['🥇', '🥈', '🥉'] as const;

/**
 * Today's top 5, used by the leaderboard page and the summary.
 * The top 3 stand on a podium (only they win a prize), places 4–5 are rows below it,
 * and everyone else is summed up as "… N more players".
 */
@Component({
  selector: 'app-leaderboard-table',
  template: `
    @if (view().rows.length === 0 && !view().outsideRow) {
      <p class="empty">No trips yet today. Be the first!</p>
    } @else {
      @if (podium().length) {
        <p class="prize">🎁 The top 3 win a JetBrains prize</p>
        <ol class="podium" aria-label="Top 3">
          @for (p of podium(); track p.row.id) {
            <li [class]="'place p' + p.place" [class.me]="p.row.highlight">
              <span class="medal" aria-hidden="true">{{ p.medal }}</span>
              <span class="name">{{ p.row.username }}</span>
              <span class="dist">{{ p.row.distance }} km</span>
              <span class="step"><span class="rank">{{ p.row.rank }}</span></span>
            </li>
          }
        </ol>
      }

      @if (rest().length || more() > 0 || view().outsideRow) {
        <ol class="table" [attr.start]="4">
          @for (row of rest(); track row.id) {
            <li class="row" [class.me]="row.highlight">
              <span class="rank">{{ row.rank }}</span>
              <span class="name">{{ row.username }}</span>
              <span class="dist">{{ row.distance }} km</span>
            </li>
          }
          @if (more() > 0) {
            <li class="more" aria-label="More players">⋯ {{ more() }} more {{ more() === 1 ? 'player' : 'players' }} on the road</li>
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
    }
  `,
  styleUrl: './leaderboard-table.css',
})
export class LeaderboardTable {
  readonly view = input.required<LeaderboardView>();
  /** Everyone who played today (optional). More than the rows shown → "… N more players". */
  readonly total = input<number | null>(null);

  protected readonly podium = computed(() => {
    const top = this.view().rows.slice(0, 3);
    return PODIUM_ORDER.filter((i) => i < top.length).map((i) => ({
      row: top[i] as LeaderboardRow,
      place: i + 1,
      medal: MEDALS[i],
    }));
  });

  protected readonly rest = computed(() => this.view().rows.slice(3));

  protected readonly more = computed(() => {
    const total = this.total();
    const shown = this.view().rows.length + (this.view().outsideRow ? 1 : 0);
    return total === null ? 0 : Math.max(0, total - shown);
  });
}
