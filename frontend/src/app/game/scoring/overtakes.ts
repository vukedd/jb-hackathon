import { CLIMB_EASING } from '../../core/config/game.config';

/** Another player's run, shown on the office map and overtaken during a climb. */
export interface Rival {
  readonly id: string;
  readonly username: string;
  readonly meters: number;
}

export interface Overtake {
  readonly rival: Rival;
  /** 0–1: when during the climb animation Kodee passes this rival. */
  readonly atFraction: number;
}

function bezier(t: number, p1: number, p2: number): number {
  const u = 1 - t;
  return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
}

/**
 * Inverse of the climb easing: the fraction of the animation time at which the climb has
 * covered `progress` (0–1) of the distance. Sampled, which is plenty for sound timing.
 */
export function climbTimeFraction(progress: number, easing = CLIMB_EASING): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const [x1, y1, x2, y2] = easing;
  const steps = 200;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (bezier(t, y1, y2) >= progress) return bezier(t, x1, x2);
  }
  return 1;
}

/**
 * The climb easing itself: distance progress (0–1) after a fraction `time` (0–1) of the animation.
 * Same curve as the CSS `cubic-bezier(CLIMB_EASING)`, so JS-driven movement (the travel map) stays in
 * sync with the overtake sounds. Solves x(s) = time by bisection.
 */
export function climbProgress(time: number, easing = CLIMB_EASING): number {
  if (time <= 0) return 0;
  if (time >= 1) return 1;
  const [x1, y1, x2, y2] = easing;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bezier(mid, x1, x2) < time) lo = mid;
    else hi = mid;
  }
  return bezier((lo + hi) / 2, y1, y2);
}

/**
 * Rivals Kodee passes while climbing from `from` to `to` meters, in the order he passes them.
 * Passing means ending strictly above them (a tie is not a pass: the earlier result keeps the spot).
 */
export function overtakes(from: number, to: number, rivals: readonly Rival[]): Overtake[] {
  if (to <= from) return [];
  return rivals
    .filter((r) => r.meters >= from && r.meters < to)
    .sort((a, b) => a.meters - b.meters)
    .map((rival) => ({ rival, atFraction: climbTimeFraction((rival.meters - from) / (to - from)) }));
}
