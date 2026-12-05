import normalizeCases from '../../../../../contract/normalize_cases.json';
import type { Question } from '../../core/api/api.models';
import { AnswerMatcher } from './answer-matcher';
import { jaroWinkler } from './jaro-winkler';
import { normalize } from './normalize';

const q = (answers: [string, string[]?][], ignorePrefixes?: string[]): Question => ({
  id: 'q',
  position: 1,
  category: 'CS',
  prompt: 'test',
  ignorePrefixes,
  answers: answers.map(([text, aliases = []]) => ({ id: normalize(text), text, aliases, tier: 'student' })),
});

const accepted = (m: AnswerMatcher, raw: string): string | null => {
  const r = m.match(raw);
  return r.kind === 'accepted' ? r.answer.text : null;
};

describe('normalize (contract/normalize_cases.json)', () => {
  for (const { input, expected } of normalizeCases) {
    it(`${JSON.stringify(input)} → ${JSON.stringify(expected)}`, () => {
      expect(normalize(input)).toBe(expected);
    });
  }
});

describe('jaroWinkler', () => {
  it('matches known reference values', () => {
    expect(jaroWinkler('martha', 'marhta')).toBeCloseTo(0.961, 3);
    expect(jaroWinkler('dwayne', 'duane')).toBeCloseTo(0.84, 2);
    expect(jaroWinkler('dixon', 'dicksonx')).toBeCloseTo(0.813, 3);
    expect(jaroWinkler('same', 'same')).toBe(1);
    expect(jaroWinkler('abc', '')).toBe(0);
  });

  it('scores the plan example "Intilj" vs "IntelliJ" at about 0.90', () => {
    expect(jaroWinkler('intilj', 'intellij')).toBeCloseTo(0.9, 2);
  });
});

describe('AnswerMatcher (plan §3.7)', () => {
  it('"Intilj" fuzzy-matches IntelliJ', () => {
    const m = new AnswerMatcher(q([['IntelliJ IDEA', ['IntelliJ']]]));
    expect(accepted(m, 'Intilj')).toBe('IntelliJ IDEA');
  });

  it('"cherry pick", "cherrypick" and "Cherry-Pick" all match cherry-pick exactly', () => {
    const m = new AnswerMatcher(q([['cherry-pick']]));
    for (const raw of ['cherry pick', 'cherrypick', 'Cherry-Pick']) {
      const r = m.match(raw);
      expect(r.kind).toBe('accepted');
      expect(r.kind === 'accepted' && r.exact).toBe(true);
    }
  });

  it('"git rebase" matches rebase when ignorePrefixes is ["git"]', () => {
    const m = new AnswerMatcher(q([['rebase']], ['git']));
    expect(accepted(m, 'git rebase')).toBe('rebase');
    expect(accepted(m, 'rebase')).toBe('rebase');
    expect(m.match('git').kind).toBe('wrong'); // the prefix alone is not stripped
  });

  it('"cp" does not match "cd" (short inputs must be exact)', () => {
    const m = new AnswerMatcher(q([['cd']]));
    expect(m.match('cp').kind).toBe('wrong');
    expect(accepted(m, 'cd')).toBe('cd');
  });

  it('"C#", "C++" and "C" match three different answers', () => {
    const m = new AnswerMatcher(q([['C'], ['C++'], ['C#']]));
    expect(accepted(m, 'c')).toBe('C');
    expect(accepted(m, 'c++')).toBe('C++');
    expect(accepted(m, 'C#')).toBe('C#');
  });

  it('empty input is "empty", not wrong', () => {
    const m = new AnswerMatcher(q([['Kotlin']]));
    expect(m.match('   ').kind).toBe('empty');
    expect(m.match('!!!').kind).toBe('empty');
  });

  it('rejects clearly wrong answers', () => {
    const m = new AnswerMatcher(q([['IntelliJ IDEA', ['IntelliJ']], ['WebStorm'], ['Fleet']]));
    expect(m.match('Visual Studio').kind).toBe('wrong');
    expect(m.match('Eclipse').kind).toBe('wrong');
  });

  it('accepts small typos and aliases', () => {
    const m = new AnswerMatcher(q([['WebStorm'], ['Hash map', ['dictionary']]]));
    expect(accepted(m, 'webstrom')).toBe('WebStorm');
    expect(accepted(m, 'Dictionary')).toBe('Hash map');
  });
});
