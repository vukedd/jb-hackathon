import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import fixtureSets from '../../../../../contract/fixtures/question-sets.json';
import { ApiClient, ApiError } from '../../core/api/api.client';
import type { QuestionSetsResponse } from '../../core/api/api.models';
import {
  ANSWER_MS,
  CARD_MS,
  FACEPALM_MS,
  HINT_AT_MS,
  INTRO_MS,
  READ_MS,
  RESOLVED_MS,
  climbMsFor,
} from '../../core/config/game.config';
import { QuestionSetRepository } from '../../core/content/question-set.repository';
import { AppStorage, MemoryStorage } from '../../core/storage/db';
import { OutboxService } from '../../core/sync/outbox.service';
import { CLOCK, FakeClock } from './clock';
import { GameEngine } from './game-engine.service';
import { PlayerSession } from './player-session';

const fixture = fixtureSets as unknown as QuestionSetsResponse;
const set = { ...fixture.sets[0], fetchedAt: 0 };
const answerOf = (i: number, tier: string) => set.questions[i].answers.find((a) => a.tier === tier)!.text;

describe('GameEngine (FakeClock)', () => {
  let clock: FakeClock;
  let engine: GameEngine;
  let storage: MemoryStorage;
  let postSession: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clock = new FakeClock(Date.parse('2026-12-10T09:00:00Z'));
    storage = new MemoryStorage();
    postSession = vi.fn(() => Promise.reject(new ApiError(0, 'network', 'offline')));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        GameEngine,
        { provide: CLOCK, useValue: clock },
        { provide: AppStorage, useValue: storage },
        { provide: ApiClient, useValue: { postSession, postContact: vi.fn() } },
      ],
    });
    TestBed.inject(QuestionSetRepository).sets.set([set]);
    engine = TestBed.inject(GameEngine);
  });

  afterEach(() => engine.reset());

  /** Today's set with the JetBrains question first (in the real order it is last). */
  const jetbrainsFirst = () => {
    const jb = set.questions.find((q) => q.id === 'jetbrains-products')!;
    TestBed.inject(QuestionSetRepository).sets.set([{ ...set, questions: [jb, ...set.questions.filter((q) => q !== jb)] }]);
  };

  /** intro → reading → answering for question 1. */
  const toAnswering = () => {
    expect(engine.start('ana_dev')).toBe(true);
    clock.advance(INTRO_MS + READ_MS);
    expect(engine.phase()).toBe('answering');
  };

  it('refuses to start without content', () => {
    TestBed.inject(QuestionSetRepository).sets.set([]);
    expect(engine.start('ana_dev')).toBe(false);
    expect(engine.phase()).toBe('idle');
  });

  it('runs intro → reading → answering on deadlines', () => {
    engine.start('ana_dev');
    expect(engine.phase()).toBe('intro');
    expect(engine.kodeeState()).toBe('climbing');
    clock.advance(INTRO_MS);
    expect(engine.phase()).toBe('reading');
    expect(engine.kodeeState()).toBe('idle');
    expect(engine.submitGuess(answerOf(0, 'student'))).toBe('empty'); // not answering yet
    clock.advance(READ_MS);
    expect(engine.phase()).toBe('answering');
    expect(engine.remainingMs()).toBe(ANSWER_MS);
  });

  it('Kodee: idle > 15 s, nervous 15–5 s, panicking ≤ 5 s', () => {
    toAnswering();
    clock.advance(ANSWER_MS - 15_000 - 16);
    expect(engine.remainingMs()).toBe(15_016);
    expect(engine.kodeeState()).toBe('idle');
    clock.advance(16);
    expect(engine.remainingMs()).toBe(15_000);
    expect(engine.kodeeState()).toBe('nervous');
    clock.advance(10_000 - 16);
    expect(engine.kodeeState()).toBe('nervous');
    clock.advance(16);
    expect(engine.remainingMs()).toBe(5_000);
    expect(engine.kodeeState()).toBe('panicking');
  });

  it('hint flies over in the last HINT_AT_MS of a question that has one (JetBrains → JetBrains Air)', () => {
    jetbrainsFirst();
    toAnswering();
    clock.advance(ANSWER_MS - HINT_AT_MS - 16);
    expect(engine.flyingHint()).toBeNull();
    clock.advance(16);
    expect(engine.flyingHint()).toBe('JetBrains Air');
    expect(engine.submitGuess('Fleet')).toBe('accepted');
    expect(engine.flyingHint()).toBeNull(); // gone once the question is answered
  });

  it('no hint on questions without one', () => {
    toAnswering();
    expect(set.questions[0].id).not.toBe('jetbrains-products');
    clock.advance(ANSWER_MS - 1000);
    expect(engine.flyingHint()).toBeNull();
  });

  it('wrong guesses facepalm for FACEPALM_MS, keep the timer running and do not end the question', () => {
    toAnswering();
    expect(engine.submitGuess('Visual Studio')).toBe('wrong');
    expect(engine.kodeeState()).toBe('facepalm');
    expect(engine.submitGuess('visual studio')).toBe('wrong');
    expect(engine.lastWrong()).toEqual({ text: 'visual studio', repeat: true });
    expect(engine.wrongGuesses()).toEqual(['Visual Studio']);
    expect(engine.wrongCount()).toBe(2);
    clock.advance(FACEPALM_MS);
    expect(engine.kodeeState()).toBe('idle');
    expect(engine.phase()).toBe('answering');
    expect(engine.remainingMs()).toBe(ANSWER_MS - FACEPALM_MS);
  });

  it('empty input does nothing (no facepalm)', () => {
    toAnswering();
    expect(engine.submitGuess('   ')).toBe('empty');
    expect(engine.wrongCount()).toBe(0);
    expect(engine.kodeeState()).toBe('idle');
  });

  it('accepted answer: records tier, meters, timeMs and wrong guesses; Kodee climbs, then the card shows', () => {
    jetbrainsFirst();
    toAnswering();
    engine.submitGuess('Eclipse');
    clock.advance(3000);
    expect(engine.submitGuess('Fleet')).toBe('accepted');
    expect(engine.phase()).toBe('resolved');
    expect(engine.results()[0]).toMatchObject({
      questionId: 'jetbrains-products',
      answerId: 'fleet',
      tier: 'staff',
      meters: 800,
      wrongGuesses: 1,
      timeMs: 3000,
    });
    expect(engine.kodeeState()).toBe('climbing');
    expect(engine.showResultCard()).toBe(false);
    expect(engine.climbMs()).toBe(climbMsFor(800));
    clock.advance(climbMsFor(800));
    expect(engine.showResultCard()).toBe(true);
    expect(engine.kodeeState()).toBe('celebrating');
    clock.advance(CARD_MS);
    expect(engine.phase()).toBe('reading');
    expect(engine.questionIndex()).toBe(1);
    expect(engine.wrongGuesses()).toEqual([]);
  });

  it('timeout: answerId null, timeMs = ANSWER_MS, 0 m, Kodee disappointed', () => {
    toAnswering();
    engine.submitGuess('nope nope');
    clock.advance(ANSWER_MS);
    expect(engine.phase()).toBe('resolved');
    expect(engine.resolvedOutcome()).toBe('timeout');
    expect(engine.kodeeState()).toBe('disappointed');
    expect(engine.showResultCard()).toBe(true);
    expect(engine.results()[0]).toMatchObject({ answerId: null, tier: null, meters: 0, timeMs: ANSWER_MS, wrongGuesses: 1 });
  });

  it('a guess after the deadline is not accepted', () => {
    toAnswering();
    // Time passes without a frame (e.g. background tab): the guess must still be too late.
    clock.jump(ANSWER_MS);
    expect(engine.submitGuess('Fleet')).toBe('empty');
    expect(engine.resolvedOutcome()).toBe('timeout');
  });

  it('full game: 6 questions → email (queued in outbox) → results page → home', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(PlayerSession).username.set('ana_dev');

    engine.start('ana_dev');
    clock.advance(INTRO_MS);
    const tiers = ['student', 'intern', 'junior', 'medior', 'senior', 'jetbrillion'];
    for (let i = 0; i < 6; i++) {
      clock.advance(READ_MS);
      expect(engine.phase()).toBe('answering');
      if (i === 2) {
        clock.advance(ANSWER_MS); // timeout on question 3
      } else {
        expect(engine.submitGuess(answerOf(i, tiers[i]))).toBe('accepted');
        // Accepted: travel time (grows with km) + card time.
        expect(engine.phaseTotalMs()).toBe(engine.climbMs() + CARD_MS);
        clock.advance(engine.phaseTotalMs());
        continue;
      }
      clock.advance(RESOLVED_MS);
    }

    expect(engine.phase()).toBe('email');
    expect(engine.kodeeState()).toBe('celebrating');
    const result = engine.finalResult()!;
    expect(result.answers.length).toBe(6);
    expect(result.answers[2].answerId).toBeNull();
    expect(result.distance).toBe(100 + 200 + 0 + 500 + 650 + 1000);
    expect(result.username).toBe('ana_dev');
    expect(result.setDate).toBe('2026-12-10');

    // Written to the outbox right away, before the email screen.
    await vi.waitFor(async () => expect(await storage.get('outbox', result.id)).toBeDefined());
    const queued = (await storage.get('outbox', result.id))!;
    expect(queued.session).not.toHaveProperty('distance');
    expect(queued.distance).toBe(result.distance);

    engine.submitEmail('ana@example.com');
    expect(engine.phase()).toBe('summary');
    expect(engine.emailSent()).toBe(true);
    await vi.waitFor(async () => expect((await storage.get('outbox', result.id))?.contact).toEqual({ email: 'ana@example.com' }));

    engine.playAgain();
    expect(engine.phase()).toBe('idle');
    expect(navigate).toHaveBeenCalledWith('/');
    expect(TestBed.inject(PlayerSession).username()).toBeNull();
  });
});
