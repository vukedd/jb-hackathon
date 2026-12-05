import type { Tier, TierKey } from '../../core/api/api.models';
import { FALLBACK_TIERS, QUESTIONS_PER_SESSION } from '../../core/config/game.config';

/** Client-side presentation for each tier (not part of the API). */
export interface TierStyle {
  /** Short level badge, e.g. "L3". */
  readonly badge: string;
  readonly accent: string;
  /** Krillion-style flavour line on the result card. */
  readonly description: string;
}

export const TIER_STYLE: Readonly<Record<TierKey, TierStyle>> = {
  student: { badge: 'L0', accent: '#BCBEC4', description: 'Textbook answer. Everyone starts here.' },
  intern: { badge: 'L1', accent: '#5FD068', description: "Good start. You've clearly read the docs." },
  junior: { badge: 'L2', accent: '#FDB60D', description: 'Solid pick. You ship with the team.' },
  medior: { badge: 'L3', accent: '#00E5FF', description: 'Nice! You know the codebase beyond the README.' },
  senior: { badge: 'L4', accent: '#B99BFF', description: "Rare find. You've debugged this in production at 3 a.m." },
  staff: { badge: 'L5', accent: '#FC801D', description: 'Legendary. You wrote the RFC everyone else cites.' },
  jetbrillion: {
    badge: '★',
    accent: '#FF4FD8',
    description: 'One in a JetBrillion. Even Kodee had to look that one up.',
  },
};

/** Tier → meters, for display only (the server re-scores every submission). */
export function metersFor(tier: TierKey | null, tiers: readonly Tier[] = FALLBACK_TIERS): number {
  if (!tier) return 0;
  return tiers.find((t) => t.key === tier)?.meters ?? 0;
}

export function tierInfo(tier: TierKey, tiers: readonly Tier[] = FALLBACK_TIERS): Tier & TierStyle {
  const base = tiers.find((t) => t.key === tier) ?? FALLBACK_TIERS.find((t) => t.key === tier)!;
  return { ...base, ...TIER_STYLE[tier] };
}

/**
 * Career level for a total distance: the highest tier you would reach by answering
 * every question at that tier (QUESTIONS_PER_SESSION × tier meters). Student is the floor.
 */
export interface CareerLevel {
  readonly tier: TierKey;
  readonly label: string;
  readonly fromMeters: number;
}

export function careerLevels(tiers: readonly Tier[] = FALLBACK_TIERS): CareerLevel[] {
  return tiers.map((t, i) => ({
    tier: t.key,
    label: t.label,
    fromMeters: i === 0 ? 0 : t.meters * QUESTIONS_PER_SESSION,
  }));
}

export function careerLevelFor(distance: number, tiers: readonly Tier[] = FALLBACK_TIERS): CareerLevel {
  const levels = careerLevels(tiers);
  let level = levels[0];
  for (const l of levels) if (distance >= l.fromMeters) level = l;
  return level;
}
