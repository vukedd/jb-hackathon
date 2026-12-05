import { USERNAME_MAX, USERNAME_MIN } from './game.config';

/** Same rules as the server (plan §2.6): letters, digits, space, _ or -. */
const ALLOWED = /^[\p{L}\p{N} _-]+$/u;

/**
 * Small case-insensitive substring blocklist. The server keeps the same list; this check only
 * stops obvious abuse before the game starts. Extend both lists together.
 */
export const USERNAME_BLOCKLIST: readonly string[] = ['admin', 'jetbrains', 'fuck', 'shit', 'nazi', 'hitler'];

/** Returns an error message, or null when the username is fine. */
export function validateUsername(raw: string): string | null {
  const name = raw.trim();
  if (name.length < USERNAME_MIN) return `At least ${USERNAME_MIN} characters, please.`;
  if (name.length > USERNAME_MAX) return `At most ${USERNAME_MAX} characters, please.`;
  if (!ALLOWED.test(name)) return 'Letters, digits, spaces, _ and - only.';
  const lower = name.toLowerCase();
  if (USERNAME_BLOCKLIST.some((bad) => lower.includes(bad))) return 'Please pick another name.';
  return null;
}
