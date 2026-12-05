/** Types that match JETBRILLION_PLAN.md (repo root) Part 1 exactly. */

export type TierKey = 'student' | 'intern' | 'junior' | 'medior' | 'senior' | 'staff' | 'jetbrillion';

export const TIER_KEYS: readonly TierKey[] = [
  'student',
  'intern',
  'junior',
  'medior',
  'senior',
  'staff',
  'jetbrillion',
];

export interface Tier {
  readonly key: TierKey;
  readonly label: string;
  readonly meters: number;
}

export interface Answer {
  /** Normalized form of `text`; what the client sends back. */
  readonly id: string;
  readonly text: string;
  readonly aliases: readonly string[];
  readonly tier: TierKey;
  /** Optional fun fact shown after the answer ("JetBrains Air suggests"). Display only. */
  readonly fact?: string;
}

export interface Question {
  readonly id: string;
  readonly position: number;
  readonly category: string;
  readonly prompt: string;
  readonly ignorePrefixes?: readonly string[];
  /** Optional tip shown when the answer has no fact of its own, or on timeout. Display only. */
  readonly tip?: string;
  readonly answers: readonly Answer[];
}

export interface QuestionSet {
  readonly id: string;
  readonly date: string;
  readonly version: string;
  readonly questions: readonly Question[];
}

export interface QuestionSetsResponse {
  readonly tiers: readonly Tier[];
  readonly sets: readonly QuestionSet[];
}

export interface SessionAnswerPayload {
  readonly questionId: string;
  readonly answerId: string | null;
  readonly wrongGuesses: number;
  readonly timeMs: number;
}

export interface SessionPayload {
  readonly id: string;
  readonly username: string;
  readonly questionSetId: string;
  readonly questionSetVersion: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly answers: readonly SessionAnswerPayload[];
}

export interface SessionResponse {
  readonly id: string;
  readonly distance: number;
}

export interface ContactPayload {
  readonly email: string;
}

export interface LeaderboardEntry {
  readonly id: string;
  readonly username: string;
  readonly distance: number;
  readonly finishedAt: string;
}

export interface LeaderboardResponse {
  readonly date: string;
  readonly entries: readonly LeaderboardEntry[];
}

export interface ApiErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: readonly { readonly field: string; readonly reason: string }[];
  };
}
