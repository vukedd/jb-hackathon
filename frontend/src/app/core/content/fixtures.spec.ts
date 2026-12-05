import fixtureLeaderboard from '../../../../../contract/fixtures/leaderboard.json';
import fixtureSets from '../../../../../contract/fixtures/question-sets.json';
import { TIER_KEYS, type LeaderboardResponse, type QuestionSetsResponse } from '../api/api.models';
import { QUESTIONS_PER_SESSION } from '../config/game.config';
import { normalize } from '../../game/matching/normalize';

/** Mirrors the server's content validator (plan §2.5) so the fixtures stay usable. */
describe('contract fixtures', () => {
  const res = fixtureSets as unknown as QuestionSetsResponse;

  it('parse into the API types and list all 7 tiers', () => {
    expect(res.tiers.map((t) => t.key)).toEqual([...TIER_KEYS]);
    expect((fixtureLeaderboard as LeaderboardResponse).entries.length).toBeGreaterThan(0);
  });

  for (const set of res.sets) {
    it(`set ${set.date} follows the content rules`, () => {
      expect(set.id).toBe(set.date);
      expect(set.questions.length).toBe(QUESTIONS_PER_SESSION);
      expect(new Set(set.questions.map((q) => q.id)).size).toBe(set.questions.length);

      for (const q of set.questions) {
        expect(q.prompt).not.toBe('');
        expect(q.category).not.toBe('');
        const keys = new Map<string, string>();
        for (const a of q.answers) {
          expect(TIER_KEYS).toContain(a.tier);
          expect(a.id).toBe(normalize(a.text));
          for (const form of [a.text, ...a.aliases]) {
            const key = normalize(form);
            expect(key, `${q.id}: "${form}" normalizes to empty`).not.toBe('');
            expect(keys.has(key), `${q.id}: "${form}" collides with "${keys.get(key)}"`).toBe(false);
            keys.set(key, form);
          }
        }
        for (const tier of TIER_KEYS) {
          expect(q.answers.some((a) => a.tier === tier), `${q.id} has no ${tier} answer`).toBe(true);
        }
      }
    });
  }
});
