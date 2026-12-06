import type { LeaderboardEntry } from '../api/api.models';
import { mergeLeaderboard } from './leaderboard.repository';

const e = (id: string, distance: number, finishedAt = '2026-12-10T09:00:00Z', username = id): LeaderboardEntry => ({
  id,
  username,
  distance,
  finishedAt,
});

describe('mergeLeaderboard (plan §3.9)', () => {
  it('sorts by distance DESC and keeps the earlier result on a tie', () => {
    const view = mergeLeaderboard(
      [e('late', 500, '2026-12-10T10:00:00Z'), e('early', 500, '2026-12-10T08:00:00Z'), e('top', 900)],
      [],
      null,
    );
    expect(view.rows.map((r) => r.id)).toEqual(['top', 'early', 'late']);
    expect(view.rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it('merges unsent local runs and removes duplicates by id', () => {
    const view = mergeLeaderboard([e('a', 300), e('b', 200)], [e('a', 300), e('local', 250)], null);
    expect(view.rows.map((r) => r.id)).toEqual(['a', 'local', 'b']);
  });

  it('highlights the current run inside the top 5', () => {
    const current = e('me', 700);
    const view = mergeLeaderboard([e('a', 900), e('b', 100)], [], current);
    expect(view.rows.find((r) => r.id === 'me')?.highlight).toBe(true);
    expect(view.outsideRow).toBeNull();
  });

  it('shows the current run as an outside row (no rank) when not in the top 5', () => {
    const server = [e('a', 900), e('b', 800), e('c', 700), e('d', 600), e('e', 500)];
    const view = mergeLeaderboard(server, [], e('me', 10, '2026-12-10T09:00:00Z', 'ana_dev'));
    expect(view.rows.length).toBe(5);
    expect(view.rows.some((r) => r.highlight)).toBe(false);
    expect(view.outsideRow).toEqual({ username: 'ana_dev', distance: 10 });
  });

  it('a tie with an earlier server entry pushes the current run out of the top N', () => {
    const view = mergeLeaderboard([e('a', 100, '2026-12-10T08:00:00Z')], [], e('me', 100, '2026-12-10T09:00:00Z'), 1);
    expect(view.rows.map((r) => r.id)).toEqual(['a']);
    expect(view.outsideRow?.distance).toBe(100);
  });

  it('one row per username (its best run), names compared like the server', () => {
    const view = mergeLeaderboard(
      [e('a1', 900, '2026-12-10T09:00:00Z', 'andrija1'), e('b', 800, '2026-12-10T09:00:00Z', 'bo')],
      [e('a2', 1200, '2026-12-10T09:10:00Z', 'Andrija 1')],
      null,
      5,
    );
    expect(view.rows.map((r) => [r.id, r.rank])).toEqual([
      ['a2', 1],
      ['b', 2],
    ]);
  });

  it("highlights the player's best row even when the current run is worse", () => {
    const current = e('now', 300, '2026-12-10T10:00:00Z', 'andrija1');
    const view = mergeLeaderboard([e('best', 1200, '2026-12-10T09:00:00Z', 'andrija1'), e('b', 800)], [], current, 5);
    expect(view.rows.map((r) => [r.id, r.highlight])).toEqual([
      ['best', true],
      ['b', false],
    ]);
    expect(view.outsideRow).toBeNull();
  });
});
