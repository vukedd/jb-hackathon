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
import { ANSWER_MS, PANIC_AT_MS, READ_MS } from '../../../core/config/game.config';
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

  /**
   * The furthest office Kodee reached with this answer ("📍 Kodee reached Berlin"). When one answer
   * passes several offices, only the last one is shown.
   */
  protected readonly reachedOffice = computed(() => {
    const r = this.engine.lastResult();
    if (!r?.meters) return null;
    const to = this.engine.totalDistance();
    const from = to - r.meters;
    return OFFICES.filter((o) => o.km > from && o.km <= to).at(-1) ?? null;
  });

  /**
   * "JetBrains Air suggests": a fun fact about the given answer (or the question's tip when the answer
   * has none, e.g. on a timeout). Rarer answers are not revealed here.
   */
  protected readonly air = computed(() => {
    const q = this.engine.currentQuestion();
    const r = this.engine.lastResult();
    if (!q || !r) return null;
    const answer = r.answerId ? q.answers.find((a) => a.id === r.answerId) : undefined;
    return answer?.fact ?? q.tip ?? null;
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

    // Panic: a heartbeat + alarm beep on each of the last 5 seconds (5, 4, 3, 2, 1).
    let lastPanicSecond = 0;
    effect(() => {
      if (this.engine.phase() !== 'answering') {
        lastPanicSecond = 0;
        return;
      }
      const secondsLeft = Math.ceil(this.engine.remainingMs() / 1000);
      if (secondsLeft >= 1 && secondsLeft <= PANIC_AT_MS / 1000 && secondsLeft !== lastPanicSecond) {
        lastPanicSecond = secondsLeft;
        untracked(() => this.sound.panic(secondsLeft));
      }
    });

    // Bell when the 25 s answering time starts; a "next" cue when the result screen closes
    // (tap or auto-continue) and the next question comes up.
    let previous = this.engine.phase();
    effect(() => {
      const phase = this.engine.phase();
      untracked(() => {
        if (phase === 'answering' && previous !== 'answering') this.sound.bell();
        if (phase === 'reading' && previous === 'resolved') this.sound.next();
      });
      previous = phase;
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
