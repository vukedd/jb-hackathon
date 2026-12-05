import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { SoundEffectsService } from '../../../core/audio/sound-effects.service';
import { ANSWER_MS, READ_MS } from '../../../core/config/game.config';
import { QuestionSetRepository } from '../../../core/content/question-set.repository';
import { LeaderboardRepository } from '../../../core/leaderboard/leaderboard.repository';
import { GameEngine } from '../../../game/engine/game-engine.service';
import { OFFICES } from '../../../game/journey/offices';
import { overtakes } from '../../../game/scoring/overtakes';
import { tierInfo } from '../../../game/scoring/scoring';
import { TimerBar } from '../../../shared/timer-bar/timer-bar';

/** Reading → answering → resolved (result card) for the current question. */
@Component({
  selector: 'app-question-view',
  imports: [TimerBar],
  templateUrl: './question-view.html',
  styleUrl: './question-view.css',
  host: {
    // Two identical shake animations alternate so every wrong guess restarts the shake.
    '[class.shake-a]': 'engine.wrongCount() % 2 === 1',
    '[class.shake-b]': 'engine.wrongCount() > 0 && engine.wrongCount() % 2 === 0',
    '(document:keydown)': 'typeAnywhere($event)',
  },
})
export class QuestionView {
  protected readonly engine = inject(GameEngine);
  private readonly sound = inject(SoundEffectsService);
  private readonly content = inject(QuestionSetRepository);
  private readonly leaderboard = inject(LeaderboardRepository);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('answerInput');

  protected readonly readMs = READ_MS;
  protected readonly answerMs = ANSWER_MS;
  protected readonly draft = signal('');
  protected readonly secondsLeft = computed(() => Math.ceil(this.engine.remainingMs() / 1000));

  protected readonly card = computed(() => {
    const result = this.engine.lastResult();
    if (!result?.tier) return null;
    return { result, tier: tierInfo(result.tier, this.content.tiers()) };
  });

  /** Offices Kodee reached with this answer ("📍 Kodee reached Munich"). */
  protected readonly newOffices = computed(() => {
    const r = this.engine.lastResult();
    if (!r?.meters) return [];
    const to = this.engine.totalDistance();
    const from = to - r.meters;
    return OFFICES.filter((o) => o.km > from && o.km <= to);
  });

  /**
   * "JetBrains Air suggests": a fun fact about the given answer (or the question's tip), and a rarer
   * answer the player could have given (plan Part 5). Picked per player, so it is stable on re-render.
   */
  protected readonly air = computed(() => {
    const q = this.engine.currentQuestion();
    const r = this.engine.lastResult();
    if (!q || !r) return null;
    const answer = r.answerId ? q.answers.find((a) => a.id === r.answerId) : undefined;
    const note = answer?.fact ?? q.tip ?? null;
    const rarest = q.answers.filter((a) => a.tier === 'jetbrillion' && a.id !== r.answerId);
    let rare: { text: string; label: string; meters: number } | null = null;
    if (r.tier !== 'jetbrillion' && rarest.length) {
      const seed = [...`${q.id}${this.engine.sessionId() ?? ''}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
      const pick = rarest[seed % rarest.length];
      const info = tierInfo('jetbrillion', this.content.tiers());
      rare = { text: pick.text, label: info.label, meters: info.meters };
    }
    return note || rare ? { note, rare } : null;
  });

  constructor() {
    // Focus the input as soon as answering opens (plan §3.11). This must run after render:
    // a plain effect runs before the template drops `disabled`, and focus() on a disabled input is ignored.
    afterRenderEffect(() => {
      if (this.engine.phase() === 'answering') this.input()?.nativeElement.focus();
    });

    effect(() => {
      if (this.engine.phase() === 'resolved' && this.engine.resolvedOutcome() === 'timeout') {
        untracked(() => this.sound.timeout());
      }
    });
  }

  protected onInput(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.sound.unlock();
    const outcome = this.engine.submitGuess(this.draft());
    if (outcome === 'wrong') this.sound.wrong();
    if (outcome === 'accepted') this.playClimb();
    // Clear after every guess.
    this.draft.set('');
    const el = this.input()?.nativeElement;
    if (el) {
      el.value = '';
      el.focus();
    }
  }

  /** Climb ticks + a ding for every player Kodee passes on today's board + the tier fanfare. */
  private playClimb(): void {
    const result = this.engine.lastResult();
    const set = this.engine.questionSet();
    if (!result?.tier || !set) return;
    const to = this.engine.totalDistance();
    const from = to - result.meters;
    const passed = overtakes(from, to, this.leaderboard.rivalsFor(set.date, this.engine.sessionId()));
    const climbSeconds = this.engine.climbMs() / 1000;
    this.sound.climb(
      result.tier,
      passed.map((o) => o.atFraction * climbSeconds),
      climbSeconds,
    );
  }

  /** Safety net: if focus ever ends up elsewhere, the first typed key moves it back and lands in the input. */
  protected typeAnywhere(event: KeyboardEvent): void {
    if (this.engine.phase() !== 'answering' || event.ctrlKey || event.metaKey || event.altKey) return;
    const el = this.input()?.nativeElement;
    if (el && document.activeElement !== el && (event.key.length === 1 || event.key === 'Backspace')) el.focus();
  }

  protected refocus(): void {
    if (this.engine.phase() !== 'answering') return;
    setTimeout(() => {
      if (this.engine.phase() === 'answering') this.input()?.nativeElement.focus();
    });
  }
}
