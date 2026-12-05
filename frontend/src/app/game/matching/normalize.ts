/**
 * Answer normalization (plan §1.8). Must match the server exactly:
 * NFKD → strip combining marks → lowercase → keep only a–z, 0–9, + and #.
 */
export function normalize(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#]/g, '');
}
