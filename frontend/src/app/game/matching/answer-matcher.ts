import type { Answer, Question } from '../../core/api/api.models';
import { FUZZY_MIN_LENGTH, FUZZY_THRESHOLD } from '../../core/config/game.config';
import { jaroWinkler } from './jaro-winkler';
import { normalize } from './normalize';

export type MatchResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'wrong'; readonly normalized: string }
  | { readonly kind: 'accepted'; readonly answer: Answer; readonly exact: boolean };

/** Pre-built lookup for one question (plan §3.7). */
export class AnswerMatcher {
  private readonly index = new Map<string, Answer>();
  private readonly prefixes: readonly string[];

  constructor(question: Question) {
    for (const answer of question.answers) {
      for (const form of [answer.text, ...answer.aliases]) {
        const key = normalize(form);
        if (key && !this.index.has(key)) this.index.set(key, answer);
      }
    }
    this.prefixes = (question.ignorePrefixes ?? []).map(normalize).filter((p) => p.length > 0);
  }

  match(raw: string): MatchResult {
    let n = normalize(raw);
    for (const p of this.prefixes) {
      if (n.startsWith(p) && n.length > p.length) {
        n = n.slice(p.length);
        break;
      }
    }

    if (n === '') return { kind: 'empty' };

    const exact = this.index.get(n);
    if (exact) return { kind: 'accepted', answer: exact, exact: true };

    // Short inputs must match exactly: stops "cp" matching "cd".
    if (n.length < FUZZY_MIN_LENGTH) return { kind: 'wrong', normalized: n };

    let bestScore = 0;
    let best: Answer | undefined;
    for (const [key, answer] of this.index) {
      const score = jaroWinkler(n, key);
      if (score > bestScore) {
        bestScore = score;
        best = answer;
      }
    }

    if (best && bestScore >= FUZZY_THRESHOLD) return { kind: 'accepted', answer: best, exact: false };
    return { kind: 'wrong', normalized: n };
  }
}
