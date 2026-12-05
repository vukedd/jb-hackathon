import type { TierKey } from '../../core/api/api.models';

/** 'idle' = engine created but no game started yet. The rest follow plan §3.6. */
export type Phase = 'idle' | 'intro' | 'reading' | 'answering' | 'resolved' | 'summary' | 'email' | 'thanks';

export type ResolvedOutcome = 'accepted' | 'timeout';

export type KodeeState =
  | 'climbing'
  | 'idle'
  | 'nervous'
  | 'panicking'
  | 'faceplant'
  | 'disappointed'
  | 'celebrating';

export const KODEE_STATES: readonly KodeeState[] = [
  'idle',
  'climbing',
  'nervous',
  'panicking',
  'faceplant',
  'disappointed',
  'celebrating',
];

export type GuessOutcome = 'empty' | 'wrong' | 'accepted';

export interface AnswerResult {
  readonly questionId: string;
  readonly answerId: string | null;
  /** Display only. */
  readonly answerText: string | null;
  readonly tier: TierKey | null;
  readonly meters: number;
  readonly wrongGuesses: number;
  readonly timeMs: number;
}

export interface SessionResult {
  readonly id: string;
  readonly username: string;
  readonly questionSetId: string;
  readonly questionSetVersion: string;
  readonly setDate: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly answers: readonly AnswerResult[];
  /** Display only; the server recomputes it. */
  readonly distance: number;
}
