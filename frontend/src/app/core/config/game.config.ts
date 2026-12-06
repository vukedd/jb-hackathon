import type { Tier } from '../api/api.models';

/** Shared constants from JETBRILLION_PLAN.md, Part 0. Keep in sync with the server. */
export const QUESTIONS_PER_SESSION = 6;
export const READ_MS = 5000;
export const ANSWER_MS = 25000;
export const NERVOUS_AT_MS = 15000;
export const PANIC_AT_MS = 5000;
export const FACEPALM_MS = 900;
/** Client only: a hint flies over the screen when this much answering time is left (questions in QUESTION_HINTS). */
export const HINT_AT_MS = 10000;
/**
 * Client only: question id → hint text. The JetBrains question (last in the game) hints at
 * JetBrains Air, a One in a JetBrillion answer: the booth's finale.
 */
export const QUESTION_HINTS: Readonly<Record<string, string>> = {
  'jetbrains-products': 'JetBrains Air',
};
/** Pause after a timeout (the card shows straight away). An accepted answer pauses climbMsFor(km) + CARD_MS. */
export const RESOLVED_MS = 7000; // room to read the JetBrains Air fact; tap skips
export const IDLE_RESET_MS = 45000;
export const PREFETCH_DAYS = 3;
export const SYNC_INTERVAL_MS = 60000;
export const LEADERBOARD_SIZE = 5;
/** How many of today's players the office map shows (API `limit` maximum). */
export const PLAYERS_LIMIT = 100;
export const FUZZY_THRESHOLD = 0.88;
export const FUZZY_MIN_LENGTH = 4;
export const USERNAME_MIN = 2;
export const USERNAME_MAX = 16;
export const TIMEZONE = 'Europe/Belgrade';
/** The public https address players open from the QR code (offline mode needs https). */
export const DEFAULT_JOIN_URL = 'https://jb-hackathon.onrender.com';

/** Client-only presentation timings. */
export const INTRO_MS = 2000;
/**
 * How long Kodee travels for an answer before the result card shows. It grows with the distance
 * (square root, so speed rises gently instead of 100× from Student to JetBrillion):
 * Student 100 km ≈ 1.9 s · Junior 350 km ≈ 2.7 s · Medior 500 km ≈ 3.1 s · Staff 800 km ≈ 3.7 s · 1000 km = 4 s.
 */
export const CLIMB_MS_MIN = 900;
export const CLIMB_MS_MAX = 4000;
const CLIMB_MS_FULL_KM = 1000;
export function climbMsFor(meters: number): number {
  const share = Math.sqrt(Math.min(Math.max(meters, 0), CLIMB_MS_FULL_KM) / CLIMB_MS_FULL_KM);
  return Math.round(CLIMB_MS_MIN + (CLIMB_MS_MAX - CLIMB_MS_MIN) * share);
}
/** The result card stays this long after Kodee arrives (time to read the JetBrains Air fact; tap skips). */
export const CARD_MS = 5800;
/** Easing of the climb (CSS cubic-bezier). Sounds use the same curve to stay in sync with the climb. */
export const CLIMB_EASING: readonly [number, number, number, number] = [0.45, 0, 0.2, 1];

/** Used until the server has sent the real tier table once. */
export const FALLBACK_TIERS: readonly Tier[] = [
  { key: 'student', label: 'Student', meters: 100 },
  { key: 'intern', label: 'Intern', meters: 200 },
  { key: 'junior', label: 'Junior', meters: 350 },
  { key: 'medior', label: 'Medior', meters: 500 },
  { key: 'senior', label: 'Senior', meters: 650 },
  { key: 'staff', label: 'Staff', meters: 800 },
  { key: 'jetbrillion', label: 'One in a JetBrillion', meters: 1000 },
];
