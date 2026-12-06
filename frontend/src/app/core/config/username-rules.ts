import blocklist from '../../../../../contract/username_blocklist.json';
import { normalize } from '../../game/matching/normalize';
import { USERNAME_MAX, USERNAME_MIN } from './game.config';

/**
 * Same rules as the server (plan §2.6): letters, digits, space, _ or -. `\p{Nd}` (not `\p{N}`)
 * matches Go's unicode.IsDigit, so "x²" is refused here instead of becoming a dead letter.
 */
const ALLOWED = /^[\p{L}\p{Nd} _-]+$/u;

/**
 * Shared with the server (`contract/username_blocklist.json`), matched the same way: the
 * normalized username must not contain any normalized entry, so "F.u.c.k" and "fück" are caught.
 * If the client let a name through that the server rejects, the game would end up a dead letter.
 */
export const USERNAME_BLOCKLIST: readonly string[] = (blocklist as string[]).map(normalize).filter((w) => w !== '');

/** Returns an error message, or null when the username is fine. */
export function validateUsername(raw: string): string | null {
  const name = raw.trim();
  const length = [...name].length; // code points, like the server's utf8.RuneCountInString
  if (length < USERNAME_MIN) return `At least ${USERNAME_MIN} characters, please.`;
  if (length > USERNAME_MAX) return `At most ${USERNAME_MAX} characters, please.`;
  if (!ALLOWED.test(name)) return 'Letters, digits, spaces, _ and - only.';
  const key = normalize(name);
  if (USERNAME_BLOCKLIST.some((bad) => key.includes(bad))) return 'Please pick another name.';
  return null;
}

/**
 * How two usernames are compared for uniqueness (same rule as the server's session.UsernameKey):
 * NFKD, accents dropped, lowercase, only letters (any script) and digits kept. "Andrija 1",
 * "andrija1" and "ANDRIJA-1" are one player; Cyrillic names stay distinct.
 */
export function usernameKey(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{Nd}]/gu, '');
}
