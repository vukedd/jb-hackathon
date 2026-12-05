import { Component, computed, input, linkedSignal } from '@angular/core';
import { CLIMB_EASING, CLIMB_MS_MIN, METERS_PER_RUNG } from '../../core/config/game.config';
import type { KodeeState } from '../../game/engine/game.models';
import { type Rival, overtakes } from '../../game/scoring/overtakes';
import { careerLevels } from '../../game/scoring/scoring';
import { Kodee } from '../kodee/kodee';

/** Rungs rendered below / above the visible range: the ladder itself never ends. */
const BEHIND = 8;
const AHEAD = 26;
/** Players closer than this share one flag. */
const FLAG_GROUP_M = 25;

interface Biome {
  readonly name: string;
  readonly color: string;
  readonly space?: boolean;
}

/** Terraria-style layers, one per career level. The last one goes on forever. */
const BIOMES: readonly Biome[] = [
  { name: 'Surface · localhost', color: '#5C3D2A' },
  { name: 'Forest Canopy', color: '#2E5E34' },
  { name: 'Mountain Stone', color: '#4A4A52' },
  { name: 'Frozen Peaks', color: '#4C7A99' },
  { name: 'Cloud Layer', color: '#6E7FB0' },
  { name: 'JetBrains Air', color: '#2A3F6B' },
  { name: 'Deep Space', color: '#14162B', space: true },
];

/** Biome layers: each starts where a career level starts (see scoring.careerLevels). */
const LAYERS = careerLevels().map((level, i, all) => ({
  i,
  from: level.fromMeters,
  to: all[i + 1]?.fromMeters ?? Number.POSITIVE_INFINITY,
  level: level.label,
  biome: BIOMES[i] ?? BIOMES[BIOMES.length - 1],
}));

/**
 * Endless career ladder. Presentational only: give it the distance in meters and
 * Kodee's state. Kodee stays pinned; the world slides past him (transform only).
 */
@Component({
  selector: 'app-ladder',
  imports: [Kodee],
  templateUrl: './ladder.html',
  styleUrl: './ladder.css',
  host: {
    '[style.--climb-ms]': 'climbMs() + "ms"',
    '[style.--climb-ease]': 'climbEase',
  },
})
export class Ladder {
  readonly meters = input(0);
  readonly kodeeState = input<KodeeState>('idle');
  readonly climbMs = input(CLIMB_MS_MIN);
  /** Other players' runs, drawn as flags on the ladder (Krillion-style). */
  readonly rivals = input<readonly Rival[]>([]);

  /** Previous + current distance, so the whole climb path stays rendered while it animates. */
  private readonly span = linkedSignal<number, { from: number; to: number }>({
    source: this.meters,
    computation: (to, previous) => ({ from: previous?.source ?? to, to }),
  });

  protected readonly rung = computed(() => this.meters() / METERS_PER_RUNG);
  protected readonly climbEase = `cubic-bezier(${CLIMB_EASING.join(', ')})`;

  protected readonly view = computed(() => {
    const { from, to } = this.span();
    const lowRung = Math.max(0, Math.floor(Math.min(from, to) / METERS_PER_RUNG) - BEHIND);
    const highRung = Math.ceil(Math.max(from, to) / METERS_PER_RUNG) + AHEAD;
    const low = lowRung * METERS_PER_RUNG;
    const high = highRung * METERS_PER_RUNG;

    const planks: number[] = [];
    for (let i = lowRung; i <= highRung; i++) planks.push(i);

    const bands = LAYERS.filter((l) => l.to > low && l.from < high).map((l) => ({
      ...l,
      // Only the visible part of a layer is drawn (layers can be thousands of meters tall).
      startRung: Math.max(l.from, low) / METERS_PER_RUNG,
      heightRungs: (Math.min(l.to, high) - Math.max(l.from, low)) / METERS_PER_RUNG,
      showMarker: l.from >= low && l.from <= high,
      markerRung: l.from / METERS_PER_RUNG,
    }));

    return { planks, bands, top: highRung + 1 };
  });

  /**
   * Where every player today landed, as flags. Players within FLAG_GROUP_M of each other share one flag
   * ("ana_dev +2"). A flag lights up ("passed") exactly when Kodee climbs past its highest player.
   */
  protected readonly flags = computed(() => {
    const { from, to } = this.span();
    const low = Math.min(from, to) - BEHIND * METERS_PER_RUNG;
    const high = Math.max(from, to) + AHEAD * METERS_PER_RUNG;
    const passTimes = new Map(overtakes(from, to, this.rivals()).map((o) => [o.rival.id, o.atFraction]));

    const groups: Rival[][] = [];
    for (const r of [...this.rivals()].sort((a, b) => a.meters - b.meters)) {
      if (r.meters < low || r.meters > high) continue;
      const last = groups.at(-1);
      if (last && r.meters - last[0].meters < FLAG_GROUP_M) last.push(r);
      else groups.push([r]);
    }
    return groups.map((g) => {
      const top = g[g.length - 1];
      return {
        id: g[0].id,
        label: g.length > 1 ? `${g[0].username} +${g.length - 1}` : g[0].username,
        title: g.map((r) => `${r.username} · ${r.meters} m`).join('\n'),
        meters: g[0].meters,
        rung: g[0].meters / METERS_PER_RUNG,
        passed: to > top.meters,
        delayMs: Math.round((passTimes.get(top.id) ?? 0) * this.climbMs()),
      };
    });
  });

  /** The next player above Kodee: "↑ ana_dev in 120 m". */
  protected readonly nextRival = computed(() => {
    const m = this.meters();
    const above = this.rivals().filter((r) => r.meters >= m);
    if (!above.length) return null;
    const next = above.reduce((a, b) => (b.meters < a.meters ? b : a));
    return { username: next.username, gap: next.meters - m, rank: above.length + 1 };
  });

  protected readonly biome = computed(() => {
    const m = this.meters();
    return [...LAYERS].reverse().find((l) => m >= l.from) ?? LAYERS[0];
  });
}
