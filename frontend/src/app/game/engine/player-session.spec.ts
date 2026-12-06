import { PlayerSession } from './player-session';

describe('PlayerSession: names played on this device', () => {
  beforeEach(() => localStorage.removeItem('jetbrillion.myNames'));

  it('remembers names per day, compared by usernameKey', () => {
    const p = new PlayerSession();
    expect(p.playedHere('2026-12-10', 'andrija1')).toBe(false);
    p.rememberPlayed('2026-12-10', 'andrija1');
    expect(p.playedHere('2026-12-10', 'Andrija 1')).toBe(true);
    expect(p.playedHere('2026-12-11', 'andrija1')).toBe(false);
    p.rememberPlayed('2026-12-11', 'ana');
    expect(p.playedHere('2026-12-10', 'andrija1')).toBe(false); // only the current day is kept
    expect(p.playedHere('2026-12-11', 'ana')).toBe(true);
  });
});
