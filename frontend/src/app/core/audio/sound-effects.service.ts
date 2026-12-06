import { Injectable, signal } from '@angular/core';
import { TIER_KEYS, type TierKey } from '../api/api.models';
import { climbTimeFraction } from '../../game/scoring/overtakes';

const SOUND_SETTING_KEY = 'jetbrillion-sound-enabled';

/** Overall loudness. Everything goes through a compressor, so stacked notes don't clip. */
const MASTER_VOLUME = 1;

// Note frequencies (Hz).
const N = {
  G4: 392, A4: 440, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760, C7: 2093,
} as const;

interface NoteOptions {
  readonly type?: OscillatorType;
  readonly volume?: number;
  /** Pitch glide target (Hz). */
  readonly to?: number;
  /** Vibrato depth in Hz (6 Hz rate). */
  readonly vibrato?: number;
  /** Struck sound (bell): decays from the attack instead of holding. */
  readonly struck?: boolean;
}

/**
 * Synthesized game sounds (Web Audio, no files, no packages).
 *
 *  click / launch  → Home "Start" / "Let's climb"
 *  bell            → the 25 s answering time starts (a boxing-ring "ding-ding")
 *  wrong           → guess not on the list
 *  climb(tier,…)   → rung ticks while Kodee climbs, a "ding" for every player he overtakes,
 *                    then a fanfare that is different for every tier (student … jetbrillion)
 *  next            → the result screen closes (tap or auto-continue)
 *  panic(s)        → every second of the last 5 (heartbeat + alarm beep, higher and faster as time runs out)
 *  timeout         → time's up
 *  finished        → summary screen
 */
@Injectable({ providedIn: 'root' })
export class SoundEffectsService {
  readonly enabled = signal(this.readSetting());
  private context: AudioContext | null = null;
  private output: AudioNode | null = null;
  private readonly active = new Set<OscillatorNode>();

  toggle(): void {
    const enabled = !this.enabled();
    this.enabled.set(enabled);
    if (!enabled) this.stopAll();
    try {
      localStorage.setItem(SOUND_SETTING_KEY, String(enabled));
    } catch {
      /* Storage may be unavailable. */
    }
    if (enabled) this.unlock();
  }

  /** Call from a user gesture before the first effect to satisfy browser autoplay rules. */
  unlock(): void {
    if (!this.enabled()) return;
    const context = this.getContext();
    if (context?.state === 'suspended') void context.resume().catch(() => undefined);
  }

  /** Home "Start" button. */
  click(): void {
    this.unlock();
    this.note(N.A5, 0, 0.07, { to: N.E6, volume: 0.25 });
  }

  /** "Let's climb": the game starts (Krillion's "descend", upside down). */
  launch(): void {
    this.unlock();
    this.note(N.G4, 0, 0.5, { type: 'sine', to: N.C6, volume: 0.3 });
    this.note(N.C5, 0.05, 0.45, { type: 'triangle', to: N.G6, volume: 0.18 });
    this.note(N.C6, 0.45, 0.25, { volume: 0.3 });
    this.note(N.G6, 0.52, 0.3, { type: 'sine', volume: 0.2 });
  }

  /** Answering opens: a boxing-ring bell, struck twice. Inharmonic partials make it sound like metal. */
  bell(): void {
    for (const at of [0, 0.2]) {
      this.note(N.E6, at, 1.1, { type: 'sine', volume: 0.32, struck: true });
      this.note(N.E6 * 2.76, at, 0.55, { type: 'sine', volume: 0.1, struck: true });
      this.note(N.E6 * 5.4, at, 0.25, { type: 'sine', volume: 0.05, struck: true });
      this.note(N.E6 / 2, at, 0.8, { type: 'sine', volume: 0.12, struck: true });
    }
  }

  /** Leaving the result screen: a quick rising "whoop" + tick. */
  next(): void {
    this.note(N.C5, 0, 0.1, { type: 'sine', to: N.G5, volume: 0.22 });
    this.note(N.G5, 0.08, 0.12, { type: 'triangle', volume: 0.16, struck: true });
  }

  /** Wrong guess: a low double "bonk". */
  wrong(): void {
    this.note(196, 0, 0.13, { type: 'square', to: 147, volume: 0.2 });
    this.note(147, 0.11, 0.2, { type: 'square', to: 104, volume: 0.2 });
  }

  /**
   * Accepted answer. Starts now and lasts `climbSeconds` + the tier fanfare:
   * rising rung ticks (more for rarer tiers), a ding at each overtake (seconds from now),
   * then the tier's own fanfare as the result card appears.
   */
  climb(tier: TierKey, overtakeAtSeconds: readonly number[], climbSeconds: number): void {
    const level = Math.max(0, TIER_KEYS.indexOf(tier));

    // Rung ticks: spaced like the ladder's easing so they match Kodee's speed.
    const ticks = [3, 4, 6, 8, 10, 13, 16][level];
    for (let k = 0; k < ticks; k++) {
      const at = climbTimeFraction((k + 0.5) / ticks) * climbSeconds;
      this.note(N.G4 * 2 ** ((k * 2) / 12), at, 0.05, { type: 'square', volume: 0.11 });
    }

    // Overtakes: a bright ding-ding per player passed, each a bit higher.
    overtakeAtSeconds.forEach((at, i) => {
      const lift = 2 ** ((i * 2) / 12);
      this.note(N.E6 * lift, at, 0.09, { volume: 0.32 });
      this.note(N.A6 * lift, at + 0.08, 0.16, { type: 'sine', volume: 0.3 });
    });

    this.fanfare(tier, climbSeconds);
  }

  /** Time's up: a long falling tone. */
  /**
   * Last seconds of a question (`secondsLeft` 5 … 1): a heartbeat thump and an alarm beep each second.
   * The beep climbs in pitch and, in the last 2 seconds, doubles up.
   */
  panic(secondsLeft: number): void {
    const urgency = Math.min(4, Math.max(0, 5 - secondsLeft)); // 0 at 5 s … 4 at 1 s
    // Heartbeat: "lub-dub".
    this.note(70, 0, 0.12, { type: 'sine', to: 45, volume: 0.45 });
    this.note(62, 0.16, 0.12, { type: 'sine', to: 40, volume: 0.35 });
    // Alarm beep.
    const pitch = 700 + urgency * 110;
    const volume = 0.1 + urgency * 0.03;
    this.note(pitch, 0, 0.09, { type: 'square', volume });
    if (urgency >= 3) this.note(pitch * 1.06, 0.22, 0.09, { type: 'square', volume });
  }

  timeout(): void {
    this.note(N.A4, 0, 0.55, { type: 'sine', to: 220, volume: 0.32 });
    this.note(330, 0.02, 0.5, { type: 'triangle', to: 165, volume: 0.18 });
  }

  /** Summary screen. */
  finished(): void {
    [N.C5, N.E5, N.G5].forEach((f, i) => this.note(f, i * 0.11, 0.14, { volume: 0.26 }));
    this.chord([N.C5, N.E5, N.G5, N.C6], 0.33, 0.7, { type: 'triangle', volume: 0.16, vibrato: 4 });
  }

  // ---- tier fanfares: each rarer tier is longer, brighter and fuller ----

  private fanfare(tier: TierKey, at: number): void {
    switch (tier) {
      case 'student':
        this.note(N.C5, at, 0.12, { volume: 0.26 });
        this.note(N.E5, at + 0.1, 0.2, { volume: 0.26 });
        break;
      case 'intern':
        this.arpeggio([N.C5, N.E5, N.G5], at, 0.09, 0.26);
        break;
      case 'junior':
        this.arpeggio([N.C5, N.E5, N.G5, N.C6], at, 0.08, 0.26);
        this.note(N.C6, at + 0.32, 0.3, { type: 'sine', volume: 0.22 });
        break;
      case 'medior':
        this.arpeggio([N.E5, N.G5, N.B5, N.E6], at, 0.07, 0.24);
        this.chord([N.E5, N.G5, N.B5], at + 0.3, 0.45, { volume: 0.15 });
        break;
      case 'senior':
        this.arpeggio([N.G4, N.B4, N.D5, N.G5, N.B5, N.D6], at, 0.06, 0.24);
        this.chord([N.G5, N.B5, N.D6], at + 0.38, 0.55, { volume: 0.15, vibrato: 4 });
        this.sparkle([N.G6, N.D6, N.G6], at + 0.45);
        break;
      case 'staff':
        // Brass-like call, then a held major chord with a sparkle run.
        [0, 0.12, 0.24].forEach((d) => this.note(N.C5, at + d, 0.1, { type: 'sawtooth', volume: 0.12 }));
        this.note(N.G5, at + 0.36, 0.18, { type: 'sawtooth', volume: 0.12 });
        this.chord([N.C5, N.E5, N.G5, N.C6], at + 0.5, 0.75, { type: 'triangle', volume: 0.16, vibrato: 5 });
        this.sparkle([N.C6, N.E6, N.G6, N.C7], at + 0.55);
        break;
      case 'jetbrillion':
        // A full run up, a big chord, and a shimmering tremolo on top.
        this.arpeggio([N.C5, N.D5, N.E5, N.G5, N.A5, N.C6, N.D6, N.E6, N.G6, N.C7], at, 0.045, 0.2);
        this.chord([N.C5, N.E5, N.G5, N.C6, N.E6], at + 0.48, 1.1, { type: 'triangle', volume: 0.15, vibrato: 6 });
        this.note(N.C5 / 2, at + 0.48, 1.1, { type: 'sawtooth', volume: 0.1 });
        for (let i = 0; i < 12; i++) {
          this.note(i % 2 ? N.G6 : N.C7, at + 0.55 + i * 0.06, 0.06, { type: 'sine', volume: 0.14 });
        }
        break;
    }
  }

  private arpeggio(freqs: readonly number[], at: number, step: number, volume: number): void {
    freqs.forEach((f, i) => this.note(f, at + i * step, step * 1.6, { volume }));
  }

  private chord(freqs: readonly number[], at: number, duration: number, options: NoteOptions): void {
    for (const f of freqs) this.note(f, at, duration, options);
  }

  private sparkle(freqs: readonly number[], at: number): void {
    freqs.forEach((f, i) => this.note(f, at + i * 0.07, 0.12, { type: 'sine', volume: 0.16 }));
  }

  // ---- synthesis ----

  /** One enveloped note, `delay` seconds from now. */
  private note(freq: number, delay: number, duration: number, options: NoteOptions = {}): void {
    if (!this.enabled()) return;
    const context = this.getContext();
    if (!context || !this.output) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const { type = 'triangle', volume = 0.25, to, vibrato, struck } = options;
    const start = context.currentTime + Math.max(0, delay);
    const end = start + duration;

    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), end);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.01);
    if (!struck) gain.gain.setValueAtTime(Math.max(0.0002, volume), Math.max(start + 0.01, end - duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    if (vibrato) {
      const lfo = context.createOscillator();
      const depth = context.createGain();
      lfo.frequency.value = 6;
      depth.gain.value = vibrato;
      lfo.connect(depth).connect(osc.frequency);
      this.track(lfo, start, end);
    }

    osc.connect(gain).connect(this.output);
    this.track(osc, start, end);
  }

  private track(osc: OscillatorNode, start: number, end: number): void {
    osc.onended = () => this.active.delete(osc);
    this.active.add(osc);
    osc.start(start);
    osc.stop(end + 0.02);
  }

  private stopAll(): void {
    for (const osc of this.active) {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
    }
    this.active.clear();
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
    if (this.context) return this.context;
    try {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = MASTER_VOLUME;
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 10;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;
      master.connect(compressor).connect(context.destination);
      this.context = context;
      this.output = master;
      return context;
    } catch {
      return null;
    }
  }

  private readSetting(): boolean {
    try {
      return localStorage.getItem(SOUND_SETTING_KEY) !== 'false';
    } catch {
      return true;
    }
  }
}
