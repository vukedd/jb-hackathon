/**
 * The office trip (Dokle-style): every meter Kodee climbs is one "km" of travel along a fixed route
 * of JetBrains offices, starting in Belgrade and going east around the world to Boston.
 * Distances are game kilometres (tuned so the career levels line up with offices), not real ones.
 *
 * x/y are positions on public/map/world.svg (Mercator, 3600 × 1200, 10 units per degree of longitude).
 * The Americas are drawn on a second copy of the map to the east (x + 3600), so the route crosses the
 * Pacific instead of doubling back over Europe.
 */
export interface Office {
  readonly key: string;
  readonly city: string;
  readonly country: string;
  readonly role: string;
  /** Game km from Belgrade at which Kodee reaches this office. */
  readonly km: number;
  readonly x: number;
  readonly y: number;
  /** Label beside the pin instead of below it, where offices sit close together. */
  readonly labelSide?: 'left' | 'right';
}

export const MAP_WIDTH = 3600;
export const MAP_HEIGHT = 1200;

export const OFFICES: readonly Office[] = [
  { key: 'belgrade', city: 'Belgrade', country: 'Serbia', role: 'R&D center', km: 0, x: 2004.6, y: 697.7 },
  { key: 'munich', city: 'Munich', country: 'Germany', role: 'R&D center', km: 150, x: 1915.8, y: 649.4 },
  { key: 'prague', city: 'Prague', country: 'Czechia', role: 'EMEA & APAC sales', km: 300, x: 1944.4, y: 619.8 },
  { key: 'berlin', city: 'Berlin', country: 'Germany', role: 'R&D center', km: 500, x: 1934.0, y: 580.6 },
  { key: 'warsaw', city: 'Warsaw', country: 'Poland', role: 'R&D center', km: 700, x: 2010.1, y: 585.4 },
  { key: 'amsterdam', city: 'Amsterdam', country: 'Netherlands', role: 'Headquarters', km: 900, x: 1849.0, y: 583.1 },
  { key: 'london', city: 'London', country: 'UK', role: 'R&D center', km: 1200, x: 1798.7, y: 597.1 },
  { key: 'madrid', city: 'Madrid', country: 'Spain', role: 'R&D center', km: 1500, x: 1763.0, y: 757.4 },
  { key: 'paphos', city: 'Paphos', country: 'Cyprus', role: 'R&D center', km: 1900, x: 2124.2, y: 828.7, labelSide: 'left' },
  { key: 'limassol', city: 'Limassol', country: 'Cyprus', role: 'R&D center', km: 2100, x: 2130.2, y: 829.5, labelSide: 'right' },
  { key: 'yerevan', city: 'Yerevan', country: 'Armenia', role: 'R&D center', km: 2500, x: 2245.2, y: 760.6 },
  { key: 'shanghai', city: 'Shanghai', country: 'China', role: 'Sales in China', km: 3000, x: 3014.7, y: 871.0 },
  { key: 'fostercity', city: 'Foster City', country: 'USA', role: 'Sales, US West Coast', km: 4000, x: 577.3 + MAP_WIDTH, y: 794.2 },
  { key: 'marlton', city: 'Marlton', country: 'USA', role: 'Sales, US East Coast', km: 5000, x: 1050.8 + MAP_WIDTH, y: 764.3 },
  { key: 'boston', city: 'Boston', country: 'USA', role: 'R&D center', km: 6000, x: 1089.4 + MAP_WIDTH, y: 731.5 },
];

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Each leg is a gentle arc (like a flight path): control point pushed "north" of the straight line. */
function control(a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bulge = Math.min(len * 0.22, 260);
  // Perpendicular, always bending upwards on the map.
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  return { x: (a.x + b.x) / 2 + nx * bulge, y: (a.y + b.y) / 2 + ny * bulge };
}

function bezier(a: Point, c: Point, b: Point, t: number): Point {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** SVG path for the whole route, or up to `km` (the travelled part). */
export function routePath(km = Infinity): string {
  let d = `M${OFFICES[0].x} ${OFFICES[0].y}`;
  for (let i = 1; i < OFFICES.length; i++) {
    const a = OFFICES[i - 1];
    const b = OFFICES[i];
    if (km <= a.km) break;
    const c = control(a, b);
    if (km >= b.km) {
      d += ` Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${b.x} ${b.y}`;
      continue;
    }
    // Partial leg: split the quadratic at t (de Casteljau).
    const t = (km - a.km) / (b.km - a.km);
    const c1 = { x: a.x + (c.x - a.x) * t, y: a.y + (c.y - a.y) * t };
    const end = bezier(a, c, b, t);
    d += ` Q${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    break;
  }
  return d;
}

/** Where Kodee is on the map after travelling `km`. Past Boston he stays in Boston. */
export function positionAt(km: number): Point {
  if (km <= 0) return OFFICES[0];
  for (let i = 1; i < OFFICES.length; i++) {
    const a = OFFICES[i - 1];
    const b = OFFICES[i];
    if (km < b.km) return bezier(a, control(a, b), b, (km - a.km) / (b.km - a.km));
  }
  return OFFICES[OFFICES.length - 1];
}

/** The last office reached and the next one ahead (null after Boston). */
export function legAt(km: number): { reached: Office; next: Office | null } {
  let reached = OFFICES[0];
  for (const o of OFFICES) if (km >= o.km) reached = o;
  const next = OFFICES.find((o) => o.km > km) ?? null;
  return { reached, next };
}
