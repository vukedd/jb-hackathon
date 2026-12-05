import type { Tier } from '../api/api.models';

/** Shared constants from JETBRILLION_PLAN.md, Part 0. Keep in sync with the server. */
export const QUESTIONS_PER_SESSION = 6;
export const READ_MS = 5000;
export const ANSWER_MS = 25000;
export const NERVOUS_AT_MS = 15000;
export const PANIC_AT_MS = 5000;
export const FACEPLANT_MS = 900;
/** Pause after accept/timeout. Client-only; raised from 2000 so the climb + result card fit. */
export const RESOLVED_MS = 7000; // room to read the JetBrains Air fact; tap skips
export const THANK_YOU_MS = 4000;
export const IDLE_RESET_MS = 45000;
export const PREFETCH_DAYS = 3;
export const SYNC_INTERVAL_MS = 60000;
export const LEADERBOARD_SIZE = 5;
/** How many of today's players the ladder and the office map show (API `limit` maximum). */
export const PLAYERS_LIMIT = 100;
export const FUZZY_THRESHOLD = 0.88;
export const FUZZY_MIN_LENGTH = 4;
export const USERNAME_MIN = 2;
export const USERNAME_MAX = 16;
export const TIMEZONE = 'Europe/Belgrade';

/** Client-only presentation timings. */
export const INTRO_MS = 2000;
/** Part of RESOLVED_MS spent climbing before the result card shows. */
export const CLIMB_MS = 1200;
/** Easing of the climb (CSS cubic-bezier). Sounds use the same curve to stay in sync with the ladder. */
export const CLIMB_EASING: readonly [number, number, number, number] = [0.45, 0, 0.2, 1];
/** Ladder scale: one rung is this many meters. */
export const METERS_PER_RUNG = 10;

/** Used until the server has sent the real tier table once. */
export const FALLBACK_TIERS: readonly Tier[] = [
  { key: 'student', label: 'Student', meters: 10 },
  { key: 'intern', label: 'Intern', meters: 25 },
  { key: 'junior', label: 'Junior', meters: 50 },
  { key: 'medior', label: 'Medior', meters: 150 },
  { key: 'senior', label: 'Senior', meters: 250 },
  { key: 'staff', label: 'Staff', meters: 500 },
  { key: 'jetbrillion', label: 'One in a JetBrillion', meters: 1000 },
];
