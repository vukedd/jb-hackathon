import { TestBed } from '@angular/core/testing';
import { TIER_KEYS } from '../api/api.models';
import { SoundEffectsService } from './sound-effects.service';

/** Records every note (oscillator start frequency + time) instead of playing it. */
class FakeAudioContext {
  static notes: { freq: number; at: number; type: string }[] = [];
  static stopped = 0;
  currentTime = 0;
  state = 'running';
  destination = {};

  resume = () => Promise.resolve();

  createGain() {
    const param = () => ({ value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    return { gain: param(), connect: (n: unknown) => n };
  }

  createDynamicsCompressor() {
    const p = () => ({ value: 0 });
    return { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p(), connect: (n: unknown) => n };
  }

  createOscillator() {
    let freq = 0;
    const osc = {
      type: 'sine',
      onended: null as null | (() => void),
      frequency: {
        value: 0,
        setValueAtTime: (f: number) => (freq = f),
        exponentialRampToValueAtTime() {},
      },
      connect: (n: unknown) => n,
      start: (at: number) => {
        if (freq) FakeAudioContext.notes.push({ freq, at, type: osc.type });
      },
      stop: () => FakeAudioContext.stopped++,
    };
    return osc;
  }
}

describe('SoundEffectsService', () => {
  let sound: SoundEffectsService;
  const original = (window as { AudioContext?: unknown }).AudioContext;

  beforeEach(() => {
    localStorage.removeItem('jetbrillion-sound-enabled');
    (window as { AudioContext?: unknown }).AudioContext = FakeAudioContext;
    FakeAudioContext.notes = [];
    FakeAudioContext.stopped = 0;
    TestBed.configureTestingModule({});
    sound = TestBed.inject(SoundEffectsService);
  });

  afterEach(() => {
    (window as { AudioContext?: unknown }).AudioContext = original;
    localStorage.removeItem('jetbrillion-sound-enabled');
  });

  const notesFor = (play: () => void) => {
    FakeAudioContext.notes = [];
    play();
    return FakeAudioContext.notes;
  };

  it('every tier has its own climb + fanfare, and rarer tiers play more notes', () => {
    const signatures = TIER_KEYS.map((tier) =>
      JSON.stringify(notesFor(() => sound.climb(tier, [], 1.2)).map((n) => [Math.round(n.freq), n.type])),
    );
    expect(new Set(signatures).size).toBe(TIER_KEYS.length);

    const counts = TIER_KEYS.map((tier) => notesFor(() => sound.climb(tier, [], 1.2)).length);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
  });

  it('the tier fanfare starts when the climb ends', () => {
    const notes = notesFor(() => sound.climb('student', [], 1.2));
    const fanfare = notes.filter((n) => n.type === 'triangle');
    expect(Math.min(...fanfare.map((n) => n.at))).toBeCloseTo(1.2, 5);
  });

  it('plays a ding pair at each overtake time', () => {
    const without = notesFor(() => sound.climb('medior', [], 1.2)).length;
    const notes = notesFor(() => sound.climb('medior', [0.3, 0.8], 1.2));
    expect(notes.length).toBe(without + 4);
    expect(notes.some((n) => n.at === 0.3)).toBe(true);
    expect(notes.some((n) => n.at === 0.8)).toBe(true);
  });

  it('muting stops everything and plays nothing until turned back on', () => {
    sound.climb('jetbrillion', [0.5], 1.2);
    sound.toggle();
    expect(sound.enabled()).toBe(false);
    expect(FakeAudioContext.stopped).toBeGreaterThan(0);
    expect(notesFor(() => sound.wrong())).toEqual([]);
    expect(localStorage.getItem('jetbrillion-sound-enabled')).toBe('false');
    sound.toggle();
    expect(notesFor(() => sound.wrong()).length).toBeGreaterThan(0);
  });

  it('the panic beep gets higher as time runs out, and doubles up at the end', () => {
    const beeps = (s: number) => notesFor(() => sound.panic(s)).filter((n) => n.type === 'square');
    expect(beeps(1)[0].freq).toBeGreaterThan(beeps(5)[0].freq);
    expect(beeps(1).length).toBeGreaterThan(beeps(5).length);
  });

  it('has launch, click, bell, next, wrong, timeout and finished cues', () => {
    const cues = [
      () => sound.launch(),
      () => sound.click(),
      () => sound.bell(),
      () => sound.next(),
      () => sound.panic(5),
      () => sound.panic(1),
      () => sound.wrong(),
      () => sound.timeout(),
      () => sound.finished(),
    ];
    for (const cue of cues) {
      expect(notesFor(cue).length).toBeGreaterThan(0);
    }
  });
});
