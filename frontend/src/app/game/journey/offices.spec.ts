import { careerLevels } from '../scoring/scoring';
import { OFFICES, legAt, positionAt, routePath } from './offices';

describe('office trip', () => {
  it('starts in Belgrade and visits every office once, further and further', () => {
    expect(OFFICES[0].city).toBe('Belgrade');
    expect(OFFICES[0].km).toBe(0);
    expect(new Set(OFFICES.map((o) => o.key)).size).toBe(OFFICES.length);
    for (let i = 1; i < OFFICES.length; i++) expect(OFFICES[i].km).toBeGreaterThan(OFFICES[i - 1].km);
  });

  it('a perfect game (every answer One in a JetBrillion) reaches the last office', () => {
    const top = careerLevels().at(-1)!.fromMeters;
    expect(OFFICES.at(-1)!.km).toBe(top);
  });

  it('reports the office reached and the next one', () => {
    expect(legAt(0)).toEqual({ reached: OFFICES[0], next: OFFICES[1] });
    const london = OFFICES.find((o) => o.key === 'london')!;
    const madrid = OFFICES.find((o) => o.key === 'madrid')!;
    expect(legAt(1485)).toEqual({ reached: london, next: madrid });
    expect(legAt(99_999).next).toBeNull();
  });

  it('positions sit exactly on offices at their km, and in between otherwise', () => {
    for (const o of OFFICES) expect(positionAt(o.km)).toMatchObject({ x: o.x, y: o.y });
    expect(positionAt(-5)).toMatchObject({ x: OFFICES[0].x, y: OFFICES[0].y });
    expect(positionAt(1e9)).toMatchObject({ x: OFFICES.at(-1)!.x, y: OFFICES.at(-1)!.y });
    const mid = positionAt(75); // halfway Belgrade → Munich
    expect(mid.x).toBeLessThan(OFFICES[0].x);
    expect(mid.x).toBeGreaterThan(OFFICES[1].x);
  });

  it('the travelled path stops where the player is', () => {
    expect(routePath(0)).toBe(`M${OFFICES[0].x} ${OFFICES[0].y}`);
    const full = routePath();
    expect(full.match(/Q/g)?.length).toBe(OFFICES.length - 1);
    const partial = routePath(1485);
    const end = positionAt(1485);
    expect(partial.endsWith(`${end.x.toFixed(1)} ${end.y.toFixed(1)}`)).toBe(true);
  });
});
