import { Component, OnInit, computed, inject } from '@angular/core';
import { SoundEffectsService } from '../../../core/audio/sound-effects.service';
import { QuestionSetRepository } from '../../../core/content/question-set.repository';
import { LeaderboardRepository } from '../../../core/leaderboard/leaderboard.repository';
import { GameEngine } from '../../../game/engine/game-engine.service';
import { careerLevelFor, tierInfo } from '../../../game/scoring/scoring';
import { IdleResetDirective } from '../../../shared/idle-reset.directive';
import { LeaderboardTable } from '../../../shared/leaderboard-table/leaderboard-table';
import { OfficeMap } from '../../../shared/office-map/office-map';

/** Per-question breakdown, total distance, career level and today's top 5. */
@Component({
  selector: 'app-summary-view',
  imports: [LeaderboardTable, OfficeMap],
  hostDirectives: [IdleResetDirective],
  templateUrl: './summary-view.html',
  styleUrl: './summary-view.css',
})
export class SummaryView implements OnInit {
  protected readonly engine = inject(GameEngine);
  private readonly content = inject(QuestionSetRepository);
  private readonly leaderboard = inject(LeaderboardRepository);
  private readonly sound = inject(SoundEffectsService);

  protected readonly result = computed(() => this.engine.finalResult());
  protected readonly answered = computed(() => this.result()?.answers.filter((a) => a.answerId).length ?? 0);

  protected readonly level = computed(() => {
    const r = this.result();
    const level = careerLevelFor(r?.distance ?? 0, this.content.tiers());
    return { ...level, ...tierInfo(level.tier, this.content.tiers()) };
  });

  protected readonly rows = computed(() => {
    const set = this.engine.questionSet();
    return (this.result()?.answers ?? []).map((a) => ({
      ...a,
      prompt: set?.questions.find((q) => q.id === a.questionId)?.prompt ?? a.questionId,
      info: a.tier ? tierInfo(a.tier, this.content.tiers()) : null,
    }));
  });

  /** Everyone else today, as pins on the office map. */
  protected readonly players = computed(() => {
    const r = this.result();
    return r ? this.leaderboard.rivalsFor(r.setDate, r.id) : [];
  });

  protected readonly board = computed(() => {
    const r = this.result();
    if (!r) return { rows: [], outsideRow: null };
    return this.leaderboard.topFor(r.setDate, {
      id: r.id,
      username: r.username,
      distance: r.distance,
      finishedAt: r.finishedAt,
    });
  });

  ngOnInit(): void {
    this.sound.finished();
    const r = this.result();
    if (r) void this.leaderboard.refresh(r.setDate);
  }
}
