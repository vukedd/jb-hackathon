import { climbProgress, climbTimeFraction, overtakes } from './overtakes';

const rival = (id: string, meters: number) => ({ id, username: id, meters });

describe('overtakes', () => {
  it('returns the players passed during a climb, lowest first', () => {
    const passed = overtakes(300, 900, [rival('a', 860), rival('b', 410), rival('c', 2150), rival('d', 100)]);
    expect(passed.map((o) => o.rival.id)).toEqual(['b', 'a']);
  });

  it('a tie is not a pass; ending above is', () => {
    expect(overtakes(0, 410, [rival('a', 410)])).toEqual([]);
    expect(overtakes(0, 411, [rival('a', 410)]).length).toBe(1);
  });

  it('nothing is passed when not climbing', () => {
    expect(overtakes(500, 500, [rival('a', 500)])).toEqual([]);
  });

  it('pass times follow the ladder easing and stay in order', () => {
    const passed = overtakes(0, 1000, [rival('low', 100), rival('mid', 500), rival('high', 900)]);
    const times = passed.map((o) => o.atFraction);
    expect(times[0]).toBeLessThan(times[1]);
    expect(times[1]).toBeLessThan(times[2]);
    // Ease-in-out: the first 10% of the distance takes more than 10% of the time.
    expect(times[0]).toBeGreaterThan(0.1);
  });

  it('climbProgress is the inverse of climbTimeFraction (map movement matches the sounds)', () => {
    expect(climbProgress(0)).toBe(0);
    expect(climbProgress(1)).toBe(1);
    for (const p of [0.1, 0.25, 0.5, 0.8]) expect(climbProgress(climbTimeFraction(p))).toBeCloseTo(p, 1);
  });

  it('climbTimeFraction maps 0 → 0 and 1 → 1', () => {
    expect(climbTimeFraction(0)).toBe(0);
    expect(climbTimeFraction(1)).toBe(1);
    expect(climbTimeFraction(0.5)).toBeGreaterThan(0.3);
    expect(climbTimeFraction(0.5)).toBeLessThan(0.7);
  });
});
