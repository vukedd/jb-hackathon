// Single source of the question content. Generates content/sets/<date>.yaml (what the Go server
// serves), contract/fixtures/question-sets.json (the golden copy of the server's response) and
// contract/fixtures/leaderboard.json.
// Usage (from the repo root): node contract/tools/build-fixtures.mjs .
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FACTS, TIPS } from './facts.mjs';

const root = process.argv[2];
const normalize = (s) =>
  s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9+#]/g, '');

const TIERS = [
  { key: 'student', label: 'Student', meters: 100 },
  { key: 'intern', label: 'Intern', meters: 200 },
  { key: 'junior', label: 'Junior', meters: 350 },
  { key: 'medior', label: 'Medior', meters: 500 },
  { key: 'senior', label: 'Senior', meters: 650 },
  { key: 'staff', label: 'Staff', meters: 800 },
  { key: 'jetbrillion', label: 'One in a JetBrillion', meters: 1000 },
];

// tier -> list of "text|alias|alias"
const Q = [
  // Order = difficulty curve: an easy warm-up first, building up to the hardest at #5, then a medium,
  // fun one to finish on (so the game does not end on a timeout).
  {
    id: 'jetbrains-products',
    category: 'CS',
    prompt: 'Name a JetBrains product (IDE, tool or language)',
    answers: {
      student: ['IntelliJ IDEA|IntelliJ|IDEA', 'Kotlin'],
      intern: ['PyCharm', 'WebStorm', 'Android Studio'],
      junior: ['Rider', 'GoLand', 'PhpStorm', 'CLion', 'Toolbox App|Toolbox'],
      medior: ['DataGrip', 'RubyMine', 'RustRover', 'YouTrack', 'TeamCity'],
      senior: ['Qodana', 'Space', 'Code With Me', 'Gateway', 'Compose Multiplatform'],
      staff: ['Fleet', 'Junie', 'Writerside', 'DataSpell', 'Ktor', 'Aqua', 'Kotlin Multiplatform|KMP'],
      jetbrillion: ['MPS|Meta Programming System', 'Datalore', 'Grazie', 'JetBrains Air|Air', 'AppCode', 'Exposed'],
    },
  },
  {
    id: 'data-structures',
    category: 'CS',
    prompt: 'Name a data structure',
    answers: {
      student: ['Array', 'List|linked list|ArrayList', 'Stack', 'Queue'],
      intern: ['Hash map|hashmap|hash table|dictionary|map', 'Set|hash set'],
      junior: ['Tree|binary tree', 'Graph', 'Heap|priority queue'],
      medior: ['Trie|prefix tree', 'Deque', 'Binary search tree|BST'],
      senior: ['Red-black tree', 'AVL tree', 'B-tree', 'Disjoint set|union find|DSU'],
      staff: ['Bloom filter', 'Skip list', 'Segment tree', 'Fenwick tree|binary indexed tree|BIT'],
      jetbrillion: ['Rope', 'Van Emde Boas tree|vEB tree', 'Treap', 'Finger tree', 'HyperLogLog'],
    },
  },
  {
    id: 'git-commands',
    category: 'CS',
    prompt: 'Name a Git command',
    ignorePrefixes: ['git'],
    answers: {
      student: ['clone', 'commit', 'push', 'pull', 'add'],
      intern: ['status', 'init', 'log', 'diff', 'branch'],
      junior: ['merge', 'checkout', 'switch', 'fetch', 'remote'],
      medior: ['rebase', 'stash', 'cherry-pick', 'reset', 'tag', 'restore'],
      senior: ['bisect', 'reflog', 'revert', 'blame', 'show'],
      staff: ['worktree', 'submodule', 'sparse-checkout', 'gc', 'filter-branch', 'shortlog'],
      jetbrillion: ['rerere|reuse recorded resolution', 'fsck', 'range-diff', 'notes', 'replace', 'bundle'],
    },
  },
  {
    id: 'math-constants',
    category: 'Maths',
    prompt: 'Name a famous mathematical constant or number',
    answers: {
      student: ['Pi', "e|Euler's number"],
      intern: ['Golden ratio|phi', 'Square root of 2|sqrt 2|root 2', 'i|imaginary unit'],
      junior: ['Euler–Mascheroni constant|gamma|Euler Mascheroni'],
      medior: ["Apéry's constant|zeta 3", 'Feigenbaum constant', "Avogadro's number|Avogadro"],
      senior: ["Catalan's constant", "Khinchin's constant", 'Champernowne constant'],
      staff: ['Glaisher–Kinkelin constant', "Conway's constant", 'Plastic number|plastic ratio', "Graham's number"],
      jetbrillion: ["Chaitin's constant|omega", "Mills' constant", "Skewes's number|Skewes number", 'TREE(3)'],
    },
  },
  {
    id: 'big-o',
    category: 'Maths',
    prompt: 'Name a time complexity class',
    answers: {
      student: ['O(n)|linear', 'O(1)|constant'],
      intern: ['O(n^2)|quadratic', 'O(log n)|logarithmic'],
      junior: ['O(n log n)|linearithmic|n log n'],
      medior: ['O(2^n)|exponential', 'factorial|O(n factorial)'],
      senior: ['O(n^3)|cubic', 'O(sqrt n)|square root'],
      staff: ['O(log log n)|double logarithmic', 'O(n log log n)', 'polynomial|O(n^k)'],
      jetbrillion: ['inverse Ackermann|O(alpha(n))|alpha(n)', 'iterated logarithm|log star|O(log star n)', 'quasi-polynomial'],
    },
  },
  {
    id: 'ml-models',
    category: 'AI',
    prompt: 'Name a machine learning model or algorithm',
    answers: {
      student: ['Linear regression', 'Neural network|NN'],
      intern: ['Decision tree', 'Logistic regression', 'K-means|kmeans'],
      junior: ['Random forest', 'Support vector machine|SVM', 'K-nearest neighbors|KNN|k nearest neighbours', 'Naive Bayes'],
      medior: ['Transformer', 'Convolutional neural network|CNN', 'Recurrent neural network|RNN', 'LSTM|long short-term memory'],
      senior: ['Gradient boosting|XGBoost', 'GAN|generative adversarial network', 'Autoencoder', 'PCA|principal component analysis'],
      staff: ['Diffusion model', 'Variational autoencoder|VAE', 'Mixture of experts|MoE', 'DBSCAN'],
      jetbrillion: ['Kolmogorov–Arnold network|KAN', 'Restricted Boltzmann machine|RBM', 'Hopfield network', 'Mamba|state space model'],
    },
  },
];

const usedFacts = new Set();
const questions = Q.map((q, i) => {
  const seen = new Map();
  const answers = [];
  for (const [tier, list] of Object.entries(q.answers)) {
    for (const entry of list) {
      const [text, ...rawAliases] = entry.split('|');
      const id = normalize(text);
      if (!id) throw new Error(`empty id: ${q.id}/${text}`);
      const own = new Set();
      const aliases = [];
      for (const form of [text, ...rawAliases]) {
        const k = normalize(form);
        if (!k) throw new Error(`empty normalized form: ${q.id}/${form}`);
        if (own.has(k)) continue; // redundant spelling of the same answer
        if (seen.has(k)) throw new Error(`collision in ${q.id}: "${form}" vs "${seen.get(k)}" -> ${k}`);
        seen.set(k, form);
        own.add(k);
        if (form !== text) aliases.push(form);
      }
      const factKey = `${q.id}:${text}`;
      usedFacts.add(factKey);
      answers.push({ id, text, aliases, tier, ...(FACTS[factKey] ? { fact: FACTS[factKey] } : {}) });
    }
  }
  return {
    id: q.id,
    position: i + 1,
    category: q.category,
    prompt: q.prompt,
    ...(q.ignorePrefixes ? { ignorePrefixes: q.ignorePrefixes } : {}),
    ...(TIPS[q.id] ? { tip: TIPS[q.id] } : {}),
    answers,
  };
});

// A fact for an answer that doesn't exist is a typo: fail loudly.
const unusedFacts = Object.keys(FACTS).filter((k) => !usedFacts.has(k));
if (unusedFacts.length) throw new Error(`facts for unknown answers: ${unusedFacts.join(', ')}`);

// Shape every question exactly like the Go server's JSON (internal/content/types.go):
// ignorePrefixes is always present, tip/fact only when set. Key order matters for the version hash.
const serverQuestions = questions.map((q) => ({
  id: q.id,
  position: q.position,
  category: q.category,
  prompt: q.prompt,
  ignorePrefixes: q.ignorePrefixes ?? [],
  ...(q.tip ? { tip: q.tip } : {}),
  answers: q.answers.map((a) => ({ id: a.id, text: a.text, aliases: a.aliases, tier: a.tier, ...(a.fact ? { fact: a.fact } : {}) })),
}));

// Same as Go's json.Marshal: it escapes <, >, & and U+2028/U+2029.
const goJSON = (v) =>
  JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

// The server's computeVersion: first 8 hex chars of SHA-256 over the set with an empty version.
const versionFor = (date) =>
  createHash('sha256').update(goJSON({ id: date, date, version: '', questions: serverQuestions })).digest('hex').slice(0, 8);

// Every day from the first dev day through the end of the fair gets the same set,
// so the real server always has content for "today". Swap in per-day sets later.
const FIRST_DATE = '2026-12-05';
const LAST_DATE = '2026-12-12';
const DATES = [];
for (let d = new Date(`${FIRST_DATE}T12:00:00Z`); d <= new Date(`${LAST_DATE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
  DATES.push(d.toISOString().slice(0, 10));
}

// content/sets/<date>.yaml: what the Go server loads (plan §2.5). JSON strings are valid
// YAML double-quoted strings, so every value is quoted as the plan asks.
const q = (s) => JSON.stringify(s);
const flow = (list) => `[${list.map(q).join(', ')}]`;
function toYaml(date) {
  const lines = [
    '# GENERATED by contract/tools/build-fixtures.mjs: edit the questions there, then run',
    '#   node contract/tools/build-fixtures.mjs .',
    `id: ${q(date)}`,
    `date: ${q(date)}`,
    'questions:',
  ];
  for (const qu of questions) {
    lines.push(`  - id: ${q(qu.id)}`, `    category: ${q(qu.category)}`, `    prompt: ${q(qu.prompt)}`);
    if (qu.ignorePrefixes) lines.push(`    ignorePrefixes: ${flow(qu.ignorePrefixes)}`);
    if (qu.tip) lines.push(`    tip: ${q(qu.tip)}`);
    lines.push('    answers:');
    for (const a of qu.answers) {
      const parts = [`text: ${q(a.text)}`, `tier: ${q(a.tier)}`];
      if (a.aliases.length) parts.push(`aliases: ${flow(a.aliases)}`);
      if (a.fact) parts.push(`fact: ${q(a.fact)}`);
      lines.push(`      - { ${parts.join(', ')} }`);
    }
  }
  return lines.join('\n') + '\n';
}

const setsDir = join(root, 'content', 'sets');
mkdirSync(setsDir, { recursive: true });
for (const d of DATES) writeFileSync(join(setsDir, `${d}.yaml`), toYaml(d));

// The golden fixture: exactly what GET /api/v1/question-sets?from=2026-12-10&days=1 returns.
// backend/internal/httpapi TestQuestionSetsGolden fails if the two ever disagree.
const date = '2026-12-10';
const version = versionFor(date);
const set = { id: date, date, version, questions: serverQuestions };

mkdirSync(join(root, 'contract', 'fixtures'), { recursive: true });
writeFileSync(
  join(root, 'contract', 'fixtures', 'question-sets.json'),
  JSON.stringify({ tiers: TIERS, sets: [set] }, null, 2) + '\n',
);

writeFileSync(
  join(root, 'contract', 'fixtures', 'leaderboard.json'),
  JSON.stringify(
    {
      date,
      entries: [
        { id: 'a1f6c2de-0000-4000-8000-000000000001', username: 'kotlin_kat', distance: 3550, finishedAt: '2026-12-10T08:02:11.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000002', username: 'ana_dev', distance: 2700, finishedAt: '2026-12-10T08:16:41.877Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000003', username: 'bytewizard', distance: 1700, finishedAt: '2026-12-10T08:31:05.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000004', username: 'nullptr', distance: 950, finishedAt: '2026-12-10T08:44:50.000Z' },
        // More players, so the ladder flags and the office map look like a busy hackathon in dev.
        { id: 'a1f6c2de-0000-4000-8000-000000000005', username: 'lambda_lena', distance: 4650, finishedAt: '2026-12-10T09:02:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000006', username: 'refactor_rita', distance: 2950, finishedAt: '2026-12-10T09:10:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000007', username: 'monad_milan', distance: 2050, finishedAt: '2026-12-10T09:18:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000008', username: 'gc_pause', distance: 1450, finishedAt: '2026-12-10T09:25:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000009', username: 'tabs_not_spaces', distance: 1200, finishedAt: '2026-12-10T09:31:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000010', username: 'segfault_sava', distance: 700, finishedAt: '2026-12-10T09:40:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000011', username: 'null_safe_nina', distance: 450, finishedAt: '2026-12-10T09:47:00.000Z' },
        { id: 'a1f6c2de-0000-4000-8000-000000000012', username: 'compose_kaya', distance: 300, finishedAt: '2026-12-10T09:55:00.000Z' },
      ],
    },
    null,
    2,
  ) + '\n',
);

// contract/normalize_cases.json is maintained by hand (both the Go and TS tests read it).

console.log('version', version, 'sets', DATES.join(' '), 'answers per question:', questions.map((q) => `${q.id}=${q.answers.length}`).join(', '));
