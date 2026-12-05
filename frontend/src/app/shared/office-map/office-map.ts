import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { KodeeState } from '../../game/engine/game.models';
import { MAP_HEIGHT, MAP_WIDTH, OFFICES, type Point, legAt, positionAt, routePath } from '../../game/journey/offices';
import { type Rival, climbProgress } from '../../game/scoring/overtakes';
import { Kodee } from '../kodee/kodee';
import { SPRITES } from './buildings';

interface Pin extends Point {
  readonly key: string;
  readonly label: string;
  readonly meters: number;
  readonly passed: boolean;
  /** Where the label goes (chosen so labels don't overlap). */
  readonly lx: number;
  readonly ly: number;
  readonly anchor: 'start' | 'end';
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Overview: without a current player, frame the runs up to Yerevan (the European part of the trip). */
const FOCUS_KM = 2500;
/** Follow mode: how much of the route around Kodee stays in view (km behind / ahead). */
const FOLLOW_BEHIND_KM = 180;
const FOLLOW_AHEAD_KM = 320;
const MIN_VIEW_WIDTH = 300;
/** Phones, follow mode: a fixed, closer zoom (map units across; Belgrade → Munich is ≈100) centred on Kodee. */
const PHONE_VIEW_WIDTH = 120;
/**
 * Wide screens, follow mode (the full-screen map behind the overlay): a fixed zoom centred on Kodee,
 * like on phones, so he stays in the middle and the map glides under him.
 */
const WIDE_VIEW_WIDTH = 300;
/** Phones, follow mode: Kodee's pin sits this far below the centre (share of the view height), so he and his name tag fit above it. */
const PHONE_PIN_DROP = 0.12;
/** Same breakpoint as the phone layout in styles.css. */
const PHONE_QUERY = '(max-width: 639px)';
/** Whole-world view: margin around the offices (room for the outermost labels) and the vertical centre (the route's latitude band), in map units. */
const WORLD_PAD_X = 170;
const WORLD_CENTRE_Y = 700;
/** Whole-world view: the offices' horizontal extent (Madrid … Boston, drawn on the map's second copy). */
const WORLD_LEFT = Math.min(...OFFICES.map((o) => o.x)) - WORLD_PAD_X;
const WORLD_RIGHT = Math.max(...OFFICES.map((o) => o.x)) + WORLD_PAD_X;
/** On-screen size of one label "unit", in CSS px. Fonts are 2–2.3 units. */
const UNIT_PX = 6.4;
/** One pixel of an office building sprite, in label units (≈2.9 CSS px, so a 16-row building is ≈46 px tall). */
const SPRITE_PIXEL = 0.45;
/** Zoomed far out (e.g. the finish screen's whole trip), offices shrink so they don't pile up: full size up to
 *  this view width (map units), then smaller, down to ICON_MIN_SCALE. City names shrink less (square root). */
const ICON_FULL_VIEW = 600;
const ICON_MIN_SCALE = 0.35;

/**
 * The office trip map (Dokle-style). Kodee travels from Belgrade through the JetBrains offices;
 * every meter a player earns is one km of travel.
 *
 * - `follow`: the camera rides along with Kodee (the play screen's side panel).
 * - default (overview): frame Belgrade, Kodee and his next office, or everyone on the leaderboard.
 * - `travelMs` > 0: when `me.meters` grows, Kodee travels there over that time with the climb easing,
 *   so passing a player lines up with the overtake "ding" from the sound service.
 */
@Component({
  selector: 'app-office-map',
  imports: [Kodee],
  templateUrl: './office-map.html',
  styleUrl: './office-map.css',
  host: {
    '[class.follow]': 'follow()',
    '[class.world]': 'world()',
  },
})
export class OfficeMap {
  /** Other players today (meters = km travelled). */
  readonly players = input<readonly Rival[]>([]);
  /** The current player, drawn as Kodee. Empty username = no name tag. */
  readonly me = input<{ readonly username: string; readonly meters: number } | null>(null);
  readonly kodeeState = input<KodeeState>('idle');
  readonly follow = input(false, { transform: booleanAttribute });
  readonly travelMs = input(0);
  /** Whole-world view (finish screen): one full width of the world, every office as a dot with its name, no buildings. */
  readonly world = input(false, { transform: booleanAttribute });
  /** Full-screen follow mode: where Kodee's point sits on screen, as a fraction of the height from the top
   *  (Home: middle, between title and buttons; Play: upper part, above the question and answer box). */
  readonly kodeeAtY = input(0.58);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Rendered size of the map box, for the camera's aspect ratio and label sizes. */
  private readonly size = signal({ w: 640, h: 360 });
  /** Phone layout (viewport below 640 px): follow mode uses the closer, Kodee-centred camera. */
  private readonly phone = signal(false);

  protected readonly mapWidth = MAP_WIDTH;
  protected readonly mapHeight = MAP_HEIGHT;
  protected readonly route = routePath();

  /** Where Kodee is drawn right now (animates towards me().meters). */
  protected readonly shownKm = signal(0);
  private readonly targetKm = computed(() => this.me()?.meters ?? 0);
  private frame = 0;

  constructor() {
    afterNextRender(() => {
      const frame = this.host.nativeElement.querySelector('.frame') as HTMLElement;
      const measure = () => {
        const r = frame.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) this.size.set({ w: r.width, h: r.height });
        // The frame always resizes when the layout crosses the breakpoint, so checking here is enough.
        this.phone.set(typeof matchMedia !== 'undefined' && matchMedia(PHONE_QUERY).matches);
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(frame);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });

    effect(() => {
      const to = this.targetKm();
      const ms = untracked(this.travelMs);
      const from = untracked(this.shownKm);
      cancelAnimationFrame(this.frame);
      const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (ms <= 0 || to <= from || reduced || typeof requestAnimationFrame === 'undefined') {
        this.shownKm.set(to);
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        this.shownKm.set(from + (to - from) * climbProgress(t));
        if (t < 1) this.frame = requestAnimationFrame(step);
      };
      this.frame = requestAnimationFrame(step);
    });

    this.destroyRef.onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private readonly destroyRef = inject(DestroyRef);

  protected readonly travelled = computed(() => (this.me() ? routePath(this.shownKm()) : null));
  protected readonly mePoint = computed(() => (this.me() ? positionAt(this.shownKm()) : null));
  protected readonly leg = computed(() => (this.me() ? legAt(this.shownKm()) : null));

  /** Which route points the camera must show. */
  private readonly framePoints = computed<Point[]>(() => {
    if (this.follow() && this.me()) {
      const km = this.shownKm();
      const points: Point[] = [];
      for (let k = Math.max(0, km - FOLLOW_BEHIND_KM); k <= km + FOLLOW_AHEAD_KM; k += 20) points.push(positionAt(k));
      return points;
    }
    const me = this.me();
    const focus = me ? me.meters : this.overviewKm();
    const next = legAt(focus).next;
    // A finished trip (summary): every office Kodee reached, not the next one (it can be across an ocean).
    const points: Point[] = [OFFICES[0], positionAt(focus), ...(next && !me ? [next] : [])];
    if (me) for (const o of OFFICES) if (o.km <= me.meters) points.push(o);
    // Everyone behind the focus (or in the European part) stays in frame; runs further ahead become chips.
    const frameUpTo = Math.max(focus, FOCUS_KM);
    for (const p of this.players()) if (p.meters <= frameUpTo) points.push(positionAt(p.meters));
    return points;
  });

  private readonly overviewKm = computed(() => {
    const near = this.players().filter((p) => p.meters <= FOCUS_KM);
    return Math.max(0, ...(near.length ? near : this.players()).map((p) => p.meters));
  });

  protected readonly camera = computed(() => {
    const { w: pxW, h: pxH } = this.size();
    const aspect = pxW / pxH;

    // Phones: a fixed zoom that rides along with Kodee, so the map glides under him every frame.
    const me = this.mePoint();
    if (this.follow() && me && this.phone()) {
      const w = PHONE_VIEW_WIDTH;
      const h = w / aspect;
      const cy = me.y - h * PHONE_PIN_DROP;
      const y = Math.min(Math.max(cy - h / 2, 0), Math.max(MAP_HEIGHT - h, 0));
      return { x: me.x - w / 2, y, w, h };
    }

    // Wide screens: the same ride-along camera with a wider fixed zoom. Kodee's point sits at
    // `kodeeAtY` of the height, in the open part of the screen (Home: between title and buttons;
    // Play: above the question and answer box); he is drawn above it.
    if (this.follow() && me && aspect >= 1.2) {
      const w = WIDE_VIEW_WIDTH;
      const h = w / aspect;
      const cy = me.y + h * (0.5 - this.kodeeAtY());
      const y = Math.min(Math.max(cy - h / 2, 0), Math.max(MAP_HEIGHT - h, 0));
      return { x: me.x - w / 2, y, w, h };
    }

    // Whole world: every office from Madrid to Boston, as close as fits. Europe is on the left and the
    // Americas (drawn on the second copy) on the right. Vertically centred on the route.
    if (this.world()) {
      const w = WORLD_RIGHT - WORLD_LEFT;
      const h = w / aspect;
      const y = h >= MAP_HEIGHT ? (MAP_HEIGHT - h) / 2 : Math.min(Math.max(WORLD_CENTRE_Y - h / 2, 0), MAP_HEIGHT - h);
      return { x: WORLD_LEFT, y, w, h };
    }

    const points = this.framePoints();
    let minX = Math.min(...points.map((p) => p.x));
    let maxX = Math.max(...points.map((p) => p.x));
    let minY = Math.min(...points.map((p) => p.y));
    let maxY = Math.max(...points.map((p) => p.y));
    const padX = Math.max((maxX - minX) * 0.18, 40);
    const padY = Math.max((maxY - minY) * 0.25, 40);
    minX -= padX;
    maxX += padX;
    minY -= padY * 1.4; // room for Kodee above his pin
    maxY += padY;

    let w = Math.max(maxX - minX, MIN_VIEW_WIDTH * Math.min(1, aspect));
    let h = maxY - minY;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    const cx = (minX + maxX) / 2;
    // Follow mode on a tall panel: the HUD covers the top, so frame the route a bit lower.
    const hudShift = this.follow() && aspect < 1.2 ? h * 0.08 : 0;
    const cy = (minY + maxY) / 2 - hudShift;
    // Taller than the map (a very long trip): centre it, so the empty band is split above and below.
    const y = h > MAP_HEIGHT ? (MAP_HEIGHT - h) / 2 : Math.min(Math.max(cy - h / 2, 0), MAP_HEIGHT - h);
    return { x: cx - w / 2, y, w, h };
  });

  protected readonly viewBox = computed(() => {
    const c = this.camera();
    return `${c.x.toFixed(1)} ${c.y.toFixed(1)} ${c.w.toFixed(1)} ${c.h.toFixed(1)}`;
  });

  /** One label unit in map coordinates: labels stay the same size on screen whatever the zoom. */
  protected readonly unit = computed(() => (this.camera().w / this.size().w) * UNIT_PX);

  /** 1 at normal zoom; smaller when the camera shows a wide area, so office buildings don't overlap. */
  protected readonly iconScale = computed(() =>
    Math.min(1, Math.max(ICON_MIN_SCALE, ICON_FULL_VIEW / this.camera().w)),
  );
  /** Zoomed far out: offices are dots instead of buildings, other players are dots without names. */
  protected readonly zoomedOut = computed(() => this.world() || this.iconScale() < 1);
  /** Label unit for office names: shrinks with the zoom too, but less than the buildings. */
  protected readonly officeUnit = computed(() => this.unit() * Math.sqrt(this.iconScale()));
  /** Kodee's size (px) when zoomed far out; null = the normal size from CSS. */
  protected readonly kodeeSize = computed(() => {
    const k = this.iconScale();
    return k < 1 ? Math.round(Math.max(30, 48 * Math.sqrt(k))) : null;
  });

  protected readonly offices = computed(() => {
    const travelled = this.me() ? this.shownKm() : -1;
    const c = this.camera();
    const px = this.unit() * SPRITE_PIXEL;
    const ou = this.officeUnit();
    // Zoomed far out (the finish screen's whole trip): no buildings, just a small dot with the name beside it.
    const dot = this.zoomedOut();
    // Dot mode: each name takes the first free spot around its dot (right, left, above, below), in route order.
    const placed: Box[] = [];
    const labelBox = (lx: number, ly: number, anchor: string, city: string): Box => {
      const w = city.length * 2.3 * ou * 0.62;
      return { x: anchor === 'start' ? lx : anchor === 'end' ? lx - w : lx - w / 2, y: ly - 2.3 * ou, w, h: 2.8 * ou };
    };
    const freeSpot = (o: (typeof OFFICES)[number]) => {
      const spots = [
        { lx: o.x + ou * 1.1, ly: o.y + ou * 0.8, anchor: 'start' },
        { lx: o.x - ou * 1.1, ly: o.y + ou * 0.8, anchor: 'end' },
        { lx: o.x, ly: o.y - ou * 1.2, anchor: 'middle' },
        { lx: o.x, ly: o.y + ou * 3.0, anchor: 'middle' },
      ];
      if (o.labelSide === 'left') spots.unshift(spots.splice(1, 1)[0]);
      const cost = (sp: (typeof spots)[number]) =>
        placed.reduce((sum, t) => sum + overlapArea(t, labelBox(sp.lx, sp.ly, sp.anchor, o.city)), 0);
      const best = spots.reduce((x, y) => (cost(y) < cost(x) ? y : x));
      // No free spot: draw no name (the dot stays; hovering shows the city). Belgrade and Kodee's last office always get one.
      const keep = o.km === 0 || o.key === lastReached;
      if (cost(best) > 0 && !keep) return { ...best, hidden: true };
      placed.push(labelBox(best.lx, best.ly, best.anchor, o.city));
      return { ...best, hidden: false };
    };
    const visible = OFFICES.filter((o) => o.x >= c.x - 50 && o.x <= c.x + c.w + 50);
    const lastReached = [...visible].reverse().find((o) => travelled >= o.km)?.key;
    const labels = new Map<string, ReturnType<typeof freeSpot>>();
    if (dot) {
      // Every dot is an obstacle; names are placed by priority: start, last office reached, then route order.
      for (const o of visible) placed.push({ x: o.x - ou * 0.7, y: o.y - ou * 0.7, w: ou * 1.4, h: ou * 1.4 });
      const order = [...visible].sort((x, y) => rank(x) - rank(y) || x.km - y.km);
      for (const o of order) labels.set(o.key, freeSpot(o));
    }
    function rank(o: (typeof OFFICES)[number]): number {
      return o.km === 0 ? 0 : o.key === lastReached ? 1 : 2;
    }
    return visible.map((o) => {
      const sprite = SPRITES[o.key];
      // The building stands on the office's point: bottom centre of the sprite = (o.x, o.y).
      const w = sprite.w * px;
      const h = sprite.h * px;
      const side = o.labelSide;
      const spot = dot
        ? labels.get(o.key)!
        : {
            hidden: false,
            lx: o.x + ou * (side === 'left' ? -1.6 : side === 'right' ? 1.6 : 0),
            ly: o.y + ou * (side ? 0.8 : 3.6),
            anchor: side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle',
          };
      return {
        ...o,
        reached: travelled >= o.km,
        sprite,
        dot,
        dotR: ou * 0.55,
        ...spot,
        box: (dot ? { x: o.x - ou, y: o.y - ou, w: ou * 2, h: ou * 2 } : { x: o.x - w / 2, y: o.y - h, w, h }) satisfies Box,
        transform: `translate(${(o.x - w / 2).toFixed(2)} ${(o.y - h).toFixed(2)}) scale(${px.toFixed(4)})`,
      };
    });
  });

  private inView(p: Point): boolean {
    const c = this.camera();
    return p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h;
  }

  /** Overview: players beyond the frame, furthest first ("→ lambda_lena · 4650 km · Foster City"). */
  protected readonly farAhead = computed(() =>
    this.follow()
      ? []
      : [...this.players()]
          .filter((p) => !this.inView(positionAt(p.meters)))
          .sort((a, b) => b.meters - a.meters)
          .map((p) => ({ ...p, near: legAt(p.meters).reached.city })),
  );

  /** Follow mode: the next player ahead of Kodee ("↑ ana_dev in 120 km"). */
  protected readonly nextRival = computed(() => {
    if (!this.me()) return null;
    const km = this.targetKm();
    const ahead = this.players().filter((r) => r.meters >= km);
    if (!ahead.length) return this.players().length ? { username: null, gap: 0, rank: 1 } : null;
    const next = ahead.reduce((a, b) => (b.meters < a.meters ? b : a));
    return { username: next.username, gap: next.meters - km, rank: ahead.length + 1 };
  });

  /** Players whose pins would overlap are merged: "ana_dev +2". */
  protected readonly pins = computed<Pin[]>(() => {
    const u = this.officeUnit(); // player labels shrink with the zoom like office names
    const minGap = u * 7;
    const shown = this.me() ? this.shownKm() : -1;
    const sorted = [...this.players()].sort((a, b) => b.meters - a.meters);
    const groups: { point: Point; names: string[]; meters: number; top: number; key: string }[] = [];
    for (const p of sorted) {
      const point = positionAt(p.meters);
      if (!this.inView(point)) continue;
      const near = groups.find((g) => Math.hypot(g.point.x - point.x, g.point.y - point.y) < minGap);
      if (near) near.names.push(p.username);
      else groups.push({ point, names: [p.username], meters: p.meters, top: p.meters, key: p.id });
    }

    // Label placement: try four spots around each pin and keep the one that overlaps the least with
    // office labels and earlier player labels. Sizes are estimates (monospace, ~0.62 em per character).
    const ou = this.officeUnit();
    const taken: Box[] = this.offices().flatMap((o) => {
      const w = o.city.length * 2.3 * ou * 0.62;
      const x = o.anchor === 'start' ? o.lx : o.anchor === 'end' ? o.lx - w : o.lx - w / 2;
      return o.hidden ? [o.box] : [{ x, y: o.ly - 2.3 * ou, w, h: 2.8 * ou }, o.box];
    });
    const spots = [
      { dx: 1.5, dy: -1.2, anchor: 'start' },
      { dx: 1.5, dy: 2.6, anchor: 'start' },
      { dx: -1.5, dy: -1.2, anchor: 'end' },
      { dx: -1.5, dy: 2.6, anchor: 'end' },
    ] as const;

    return groups.map((g) => {
      const label = g.names.length > 1 ? `${g.names[0]} +${g.names.length - 1}` : g.names[0];
      const w = (label.length + 2) * 2 * u * 0.62;
      const boxFor = (s: (typeof spots)[number]): Box => {
        const lx = g.point.x + s.dx * u;
        return { x: s.anchor === 'start' ? lx : lx - w, y: g.point.y + s.dy * u - 2 * u, w, h: 2.5 * u };
      };
      const cost = (s: (typeof spots)[number]) => taken.reduce((sum, t) => sum + overlapArea(t, boxFor(s)), 0);
      const spot = spots.reduce((best, s) => (cost(s) < cost(best) ? s : best));
      taken.push(boxFor(spot));
      return {
        key: g.key,
        x: g.point.x,
        y: g.point.y,
        meters: g.meters,
        label,
        passed: shown > g.top,
        lx: g.point.x + spot.dx * u,
        ly: g.point.y + spot.dy * u,
        anchor: spot.anchor,
      };
    });
  });

  /** Kodee's position in % of the map box. */
  protected readonly kodeeAt = computed(() => {
    const p = this.mePoint();
    if (!p) return null;
    const c = this.camera();
    const atOffice = OFFICES.some((office) => Math.abs(this.shownKm() - office.km) <= 12);
    return { left: ((p.x - c.x) / c.w) * 100, top: ((p.y - c.y) / c.h) * 100, atOffice };
  });
}
