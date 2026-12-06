import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { QuestionSet } from '../../core/api/api.models';
import {
  ANSWER_MS,
  CARD_MS,
  FACEPALM_MS,
  HINT_AT_MS,
  INTRO_MS,
  NERVOUS_AT_MS,
  PANIC_AT_MS,
  QUESTIONS_PER_SESSION,
  QUESTION_HINTS,
  READ_MS,
  RESOLVED_MS,
  climbMsFor,
} from '../../core/config/game.config';
import { QuestionSetRepository } from '../../core/content/question-set.repository';
import { OutboxService } from '../../core/sync/outbox.service';
import { AnswerMatcher } from '../matching/answer-matcher';
import { normalize } from '../matching/normalize';
import { randomUuid } from './uuid';
import { metersFor } from '../scoring/scoring';
import { CLOCK } from './clock';
import type {
  AnswerResult,
  GuessOutcome,
  KodeeState,
  Phase,
  ResolvedOutcome,
  SessionResult,
} from './game.models';
import { PlayerSession } from './player-session';

const PHASE_DURATION: Partial<Record<Phase, number>> = {
  intro: INTRO_MS,
  reading: READ_MS,
  answering: ANSWER_MS,
  resolved: RESOLVED_MS,
};

export interface WrongGuess {
  readonly text: string;
  readonly repeat: boolean;
}

/**
 * The whole game as a state machine (plan §3.6). Provided by the Play page.
 * All timing is deadline-based: `remainingMs = deadline − clock.now()`, re-evaluated every
 * animation frame. Components only read signals and call methods.
 */
@Injectable()
export class GameEngine implements OnDestroy {
  private readonly clock = inject(CLOCK);
  private readonly content = inject(QuestionSetRepository);
  private readonly outbox = inject(OutboxService);
  private readonly router = inject(Router);
  private readonly player = inject(PlayerSession);

  // ---- public state ----
  readonly phase = signal<Phase>('idle');
  readonly questionSet = signal<QuestionSet | null>(null);
  readonly questionIndex = signal(0);
  readonly results = signal<readonly AnswerResult[]>([]);
  readonly resolvedOutcome = signal<ResolvedOutcome | null>(null);
  readonly lastOutcome = signal<GuessOutcome | null>(null);
  /** Wrong guesses for the current question, de-duplicated, for display. */
  readonly wrongGuesses = signal<readonly string[]>([]);
  /** Wrong submissions for the current question (repeats included). */
  readonly wrongCount = signal(0);
  readonly lastWrong = signal<WrongGuess | null>(null);
  readonly username = signal('');
  readonly sessionId = signal('');
  readonly finalResult = signal<SessionResult | null>(null);
  /** The player left an email on the email screen (the results page thanks them). */
  readonly emailSent = signal(false);

  readonly totalQuestions = computed(() =>
    Math.min(QUESTIONS_PER_SESSION, this.questionSet()?.questions.length ?? QUESTIONS_PER_SESSION),
  );
  readonly currentQuestion = computed(() => this.questionSet()?.questions[this.questionIndex()] ?? null);
  readonly totalDistance = computed(() => this.results().reduce((sum, r) => sum + r.meters, 0));
  readonly lastResult = computed(() => (this.phase() === 'resolved' ? (this.results().at(-1) ?? null) : null));

  // ---- time ----
  private readonly now = signal(0);
  private readonly deadline = signal<number | null>(null);
  private readonly phaseStartedAt = signal(0);
  private readonly lastWrongAt = signal<number | null>(null);

  readonly remainingMs = computed(() => {
    const d = this.deadline();
    return d === null ? 0 : Math.max(0, d - this.now());
  });
  /** The hint that flies over the screen in the last HINT_AT_MS of answering, if this question has one. */
  readonly flyingHint = computed(() => {
    const q = this.currentQuestion();
    if (!q || this.phase() !== 'answering' || this.remainingMs() > HINT_AT_MS) return null;
    return QUESTION_HINTS[q.id] ?? null;
  });
  readonly phaseTotalMs = computed(() => {
    const d = this.deadline();
    return d === null ? 0 : d - this.phaseStartedAt();
  });
  /** How long Kodee travels for the answer just accepted (longer trips take longer); 0 otherwise. */
  readonly climbMs = computed(() => {
    const r = this.lastResult();
    return r?.tier ? climbMsFor(r.meters) : 0;
  });
  /** True once Kodee has finished climbing (accepted) or straight away (timeout). */
  readonly showResultCard = computed(
    () =>
      this.phase() === 'resolved' &&
      (this.resolvedOutcome() === 'timeout' || this.now() - this.phaseStartedAt() >= this.climbMs()),
  );

  readonly kodeeState = computed<KodeeState>(() => {
    switch (this.phase()) {
      case 'idle':
      case 'reading':
        return 'idle';
      case 'intro':
        return 'climbing';
      case 'answering': {
        const wrongAt = this.lastWrongAt();
        if (wrongAt !== null && this.now() - wrongAt < FACEPALM_MS) return 'facepalm';
        const left = this.remainingMs();
        if (left > NERVOUS_AT_MS) return 'idle';
        if (left > PANIC_AT_MS) return 'nervous';
        return 'panicking';
      }
      case 'resolved':
        if (this.resolvedOutcome() === 'timeout') return 'disappointed';
        return this.now() - this.phaseStartedAt() < this.climbMs() ? 'climbing' : 'celebrating';
      default:
        return 'celebrating';
    }
  });

  private matchers: AnswerMatcher[] = [];
  private answerStartedAt = 0;
  private startedAt = '';
  private frame: number | null = null;

  /** Picks today's set, creates the session id and starts the intro. False if there is no content. */
  start(username: string): boolean {
    const set = this.content.chooseSet();
    if (!set) return false;

    this.stopLoop();
    const t = this.clock.now();
    this.now.set(t);
    this.questionSet.set(set);
    this.matchers = set.questions.map((q) => new AnswerMatcher(q));
    this.questionIndex.set(0);
    this.results.set([]);
    this.finalResult.set(null);
    this.username.set(username);
    this.player.rememberPlayed(set.date, username);
    this.sessionId.set(randomUuid());
    this.startedAt = new Date(this.clock.wallNow()).toISOString();
    this.resetQuestionState();
    this.enter('intro', t);
    this.startLoop();
    return true;
  }

  submitGuess(raw: string): GuessOutcome {
    this.tick();
    if (this.phase() !== 'answering') return 'empty';

    const t = this.now();
    const match = this.matchers[this.questionIndex()].match(raw);

    if (match.kind === 'empty') return 'empty';

    if (match.kind === 'wrong') {
      const text = raw.trim();
      const repeat = this.wrongGuesses().some((g) => normalize(g) === match.normalized);
      if (!repeat) this.wrongGuesses.update((list) => [...list, text]);
      this.wrongCount.update((n) => n + 1);
      this.lastWrongAt.set(t);
      this.lastWrong.set({ text, repeat });
      this.lastOutcome.set('wrong');
      return 'wrong';
    }

    const q = this.currentQuestion()!;
    const result: AnswerResult = {
      questionId: q.id,
      answerId: match.answer.id,
      answerText: match.answer.text,
      tier: match.answer.tier,
      meters: metersFor(match.answer.tier, this.content.tiers()),
      wrongGuesses: this.wrongCount(),
      timeMs: Math.round(Math.min(ANSWER_MS, t - this.answerStartedAt)),
    };
    this.results.update((r) => [...r, result]);
    this.resolvedOutcome.set('accepted');
    this.lastOutcome.set('accepted');
    this.lastWrong.set(null);
    // The card's reading time starts when Kodee arrives, so long trips don't eat into it.
    this.enter('resolved', t, climbMsFor(result.meters) + CARD_MS);
    return 'accepted';
  }

  /** Tap on the result card: move on early once Kodee has finished climbing. */
  continueNow(): void {
    if (this.phase() === 'resolved' && this.showResultCard()) this.advance(this.clock.now());
  }

  /** Email screen → results page. `null` = skipped. */
  submitEmail(email: string | null): void {
    if (this.phase() !== 'email') return;
    const clean = email?.trim();
    if (clean) void this.outbox.attachEmail(this.sessionId(), clean).catch((e) => console.error(e));
    this.emailSent.set(!!clean);
    this.enter('summary', this.clock.now());
  }

  /** Results page "Play again": back to Home for the next player. */
  playAgain(): void {
    if (this.phase() === 'summary') this.finish();
  }

  /** Stops the game without navigating (used when the page is destroyed). */
  reset(): void {
    this.stopLoop();
    this.phase.set('idle');
    this.deadline.set(null);
    this.questionSet.set(null);
    this.results.set([]);
    this.emailSent.set(false);
    this.resetQuestionState();
  }

  ngOnDestroy(): void {
    this.stopLoop();
  }

  /** Re-evaluates time; runs every animation frame. Handles several overdue deadlines in a row. */
  tick(): void {
    const t = this.clock.now();
    this.now.set(t);
    for (let guard = 0; guard < 32; guard++) {
      const d = this.deadline();
      if (d === null || t < d) break;
      this.advance(d);
    }
  }

  // ---- transitions ----

  private advance(at: number): void {
    switch (this.phase()) {
      case 'intro':
        this.questionIndex.set(0);
        this.enterReading(at);
        break;
      case 'reading':
        this.answerStartedAt = at;
        this.enter('answering', at);
        break;
      case 'answering':
        this.timeout(at);
        break;
      case 'resolved':
        if (this.questionIndex() + 1 < this.totalQuestions()) {
          this.questionIndex.update((i) => i + 1);
          this.enterReading(at);
        } else {
          this.finishGame(at);
        }
        break;
      default:
        this.deadline.set(null);
    }
  }

  private enter(phase: Phase, at: number, duration = PHASE_DURATION[phase]): void {
    this.phase.set(phase);
    this.phaseStartedAt.set(at);
    this.deadline.set(duration === undefined ? null : at + duration);
  }

  private enterReading(at: number): void {
    this.resetQuestionState();
    this.enter('reading', at);
  }

  private timeout(at: number): void {
    const q = this.currentQuestion()!;
    this.results.update((r) => [
      ...r,
      {
        questionId: q.id,
        answerId: null,
        answerText: null,
        tier: null,
        meters: 0,
        wrongGuesses: this.wrongCount(),
        timeMs: ANSWER_MS,
      },
    ]);
    this.resolvedOutcome.set('timeout');
    this.lastOutcome.set(null);
    this.enter('resolved', at);
  }

  /** Last question done: save the run, then ask for the email (the results page comes after it). */
  private finishGame(at: number): void {
    const set = this.questionSet()!;
    const result: SessionResult = {
      id: this.sessionId(),
      username: this.username(),
      questionSetId: set.id,
      questionSetVersion: set.version,
      setDate: set.date,
      startedAt: this.startedAt,
      finishedAt: new Date(this.clock.wallNow()).toISOString(),
      answers: this.results(),
      distance: this.totalDistance(),
    };
    this.finalResult.set(result);
    this.enter('email', at);
    // Saved right away, before the email screen, so it is not lost if the player walks off.
    void this.outbox.enqueue(result).catch((e) => console.error(e));
  }

  private finish(): void {
    this.reset();
    this.player.clear();
    void this.router.navigateByUrl('/');
  }

  private resetQuestionState(): void {
    this.wrongGuesses.set([]);
    this.wrongCount.set(0);
    this.lastWrong.set(null);
    this.lastWrongAt.set(null);
    this.lastOutcome.set(null);
    this.resolvedOutcome.set(null);
  }

  // ---- frame loop ----

  private readonly loop = (): void => {
    this.tick();
    if (this.phase() !== 'idle') this.frame = this.clock.requestFrame(this.loop);
    else this.frame = null;
  };

  private startLoop(): void {
    if (this.frame === null) this.frame = this.clock.requestFrame(this.loop);
  }

  private stopLoop(): void {
    if (this.frame !== null) this.clock.cancelFrame(this.frame);
    this.frame = null;
  }
}
