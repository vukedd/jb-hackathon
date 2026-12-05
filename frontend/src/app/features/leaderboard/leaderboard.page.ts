import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { QuestionSetRepository } from '../../core/content/question-set.repository';
import { LeaderboardRepository } from '../../core/leaderboard/leaderboard.repository';
import { CLOCK } from '../../game/engine/clock';
import { IdleResetDirective } from '../../shared/idle-reset.directive';
import { LeaderboardTable } from '../../shared/leaderboard-table/leaderboard-table';
import { OfficeMap } from '../../shared/office-map/office-map';

/** Today's top 5 from cache; refreshes in the background when online. */
@Component({
  selector: 'app-leaderboard-page',
  imports: [LeaderboardTable, RouterLink, OfficeMap],
  hostDirectives: [IdleResetDirective],
  template: `
    <div class="page">
      <section class="pane">
        <div class="stack overlay-card">
          <p class="eyebrow">// leaderboard · {{ date() }}</p>
          <h1 class="heading">Today's top travellers</h1>
          <p class="sub">{{ players().length }} players on the road · the map shows where everyone got to.</p>
          <app-leaderboard-table [view]="view()" [total]="players().length" />
          <div class="actions">
            <a class="btn btn-primary" routerLink="/username">Start your trip ✈</a>
            <a class="btn btn-secondary" routerLink="/">Back</a>
          </div>
        </div>
      </section>
      <app-office-map class="side" [players]="players()" />
    </div>
  `,
  styles: `
    :host { display: block; height: 100%; }
    .eyebrow { margin: 0; color: #8C8F97; font-size: 13px; }
    .heading { margin: 0; font-family: 'Silkscreen', monospace; font-size: clamp(22px, 5vw, 34px); color: #FDB60D; }
    .sub { margin: 8px 0 0; font-size: 15px; color: #BCBEC4; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; }
  `,
})
export class LeaderboardPage implements OnInit {
  private readonly content = inject(QuestionSetRepository);
  private readonly leaderboard = inject(LeaderboardRepository);
  private readonly clock = inject(CLOCK);

  protected readonly date = computed(() => this.content.chooseSet()?.date ?? this.clock.today());
  protected readonly view = computed(() => this.leaderboard.topFor(this.date()));
  protected readonly players = computed(() => this.leaderboard.rivalsFor(this.date()));

  ngOnInit(): void {
    const date = this.date();
    void this.leaderboard.load(date).then(() => this.leaderboard.refresh(date));
  }
}
