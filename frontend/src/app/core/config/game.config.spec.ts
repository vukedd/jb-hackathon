import { CLIMB_MS_MAX, CLIMB_MS_MIN, FALLBACK_TIERS, climbMsFor } from './game.config';

describe('climbMsFor (travel time grows with the distance)', () => {
  it('runs from CLIMB_MS_MIN to CLIMB_MS_MAX and is capped', () => {
    expect(climbMsFor(0)).toBe(CLIMB_MS_MIN);
    expect(climbMsFor(1000)).toBe(CLIMB_MS_MAX);
    expect(climbMsFor(5000)).toBe(CLIMB_MS_MAX);
    expect(climbMsFor(-5)).toBe(CLIMB_MS_MIN);
  });

  it('a longer trip always takes longer, but speed stays within ~35× from Student to JetBrillion', () => {
    const ms = FALLBACK_TIERS.map((t) => climbMsFor(t.meters));
    for (let i = 1; i < ms.length; i++) expect(ms[i]).toBeGreaterThan(ms[i - 1]);
    const speed = (t: (typeof FALLBACK_TIERS)[number]) => t.meters / climbMsFor(t.meters);
    // With one fixed 1.2 s for every answer this ratio was 100×.
    expect(speed(FALLBACK_TIERS.at(-1)!) / speed(FALLBACK_TIERS[0])).toBeLessThan(35);
  });
});
