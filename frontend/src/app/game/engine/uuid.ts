/**
 * A random UUID v4 for session ids.
 *
 * `crypto.randomUUID()` only exists in secure contexts (https or localhost). Opening the dev server
 * from a phone over the LAN (http://192.168.x.x:4200) is not one, so fall back to
 * `crypto.getRandomValues`, which works everywhere.
 */
export function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant 10xx
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
