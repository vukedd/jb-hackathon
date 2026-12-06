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
  // Order = difficulty curve: an easy warm-up, the hardest (Big-O) at #4, and the JetBrains question last:
  // at the booth it is the fun finale, and a hint flies over ("JetBrains Air", a One in a JetBrillion answer;
  // see QUESTION_HINTS in frontend game.config.ts).
  // Tiers: student = what most people say first … jetbrillion = what almost nobody thinks of.
  {
    id: 'data-structures',
    category: 'CS',
    prompt: 'Name a data structure',
    answers: {
      student: ['Array', 'List|linked list|ArrayList', 'Stack', 'Queue'],
      intern: ['Hash map|hashmap|hash table|dictionary|map', 'Set|hash set', 'Tuple', 'Struct|record'],
      junior: ['Tree|binary tree', 'Graph', 'Heap|priority queue|binary heap|min heap|max heap', 'Dynamic array|vector', 'Matrix|2D array|multidimensional array'],
      medior: ['Trie|prefix tree', 'Deque', 'Binary search tree|BST', 'Doubly linked list', 'Circular buffer|ring buffer|circular queue', 'Adjacency list', 'Adjacency matrix', 'Bit array|bitset|bitmap|bit vector'],
      senior: ['Red-black tree', 'AVL tree', 'B-tree', 'Disjoint set|union find|DSU', 'B+ tree', 'Splay tree', 'Interval tree', 'LRU cache', 'Multiset|bag', 'Sorted set|tree set|TreeMap|sorted map'],
      staff: ['Bloom filter', 'Skip list', 'Segment tree', 'Fenwick tree|binary indexed tree|BIT', 'Suffix array', 'Suffix tree', 'Sparse table', 'K-d tree|kd tree', 'Quadtree|quad tree', 'Octree', 'R-tree', 'Merkle tree|hash tree', 'Binomial heap', 'Radix tree|Patricia trie|compressed trie'],
      jetbrillion: ['Rope', 'Van Emde Boas tree|vEB tree', 'Treap', 'Finger tree', 'HyperLogLog', 'Fibonacci heap', 'Count-min sketch', 'Pairing heap', 'Cuckoo hash table|cuckoo hashing', 'Cuckoo filter', 'Wavelet tree', 'Cartesian tree', 'Link-cut tree', 'Scapegoat tree', 'Leftist heap', 'Suffix automaton', 'Hash array mapped trie|HAMT', 'XOR linked list', 'Gap buffer', 'Piece table', 'LSM tree|log-structured merge tree', 'Zipper'],
    },
  },
  {
    id: 'git-commands',
    category: 'CS',
    prompt: 'Name a Git command',
    ignorePrefixes: ['git'],
    answers: {
      student: ['clone', 'commit', 'push', 'pull', 'add'],
      intern: ['status', 'init', 'log', 'diff', 'branch', 'config', 'rm', 'mv'],
      junior: ['merge', 'checkout', 'switch', 'fetch', 'remote', 'clean', 'help'],
      medior: ['rebase', 'stash', 'cherry-pick', 'reset', 'tag', 'restore', 'apply', 'describe', 'grep'],
      senior: ['bisect', 'reflog', 'revert', 'blame', 'show', 'format-patch', 'am', 'archive', 'mergetool', 'difftool', 'gui'],
      staff: ['worktree', 'submodule', 'sparse-checkout', 'gc', 'filter-branch', 'shortlog', 'cat-file', 'ls-files', 'rev-parse', 'rev-list', 'merge-base', 'prune', 'maintenance', 'ls-remote', 'request-pull'],
      jetbrillion: ['rerere|reuse recorded resolution', 'fsck', 'range-diff', 'notes', 'replace', 'bundle', 'hash-object', 'update-ref', 'for-each-ref', 'ls-tree', 'commit-tree', 'write-tree', 'symbolic-ref', 'interpret-trailers', 'send-email', 'instaweb', 'fast-import', 'repack', 'count-objects', 'name-rev', 'svn', 'scalar'],
    },
  },
  {
    id: 'math-constants',
    category: 'Maths',
    prompt: 'Name a famous mathematical constant or number',
    answers: {
      student: ['Pi', "e|Euler's number", 'Zero|0', 'Infinity|inf'],
      intern: ['Golden ratio|phi', "Square root of 2|sqrt 2|root 2|Pythagoras' constant", 'i|imaginary unit', 'Googol', 'Tau|2pi|2 pi'],
      junior: ['Euler–Mascheroni constant|gamma|Euler Mascheroni', 'Googolplex', "Square root of 3|sqrt 3|root 3|Theodorus' constant", 'Natural logarithm of 2|ln 2|log 2', 'Aleph-null|aleph zero|aleph 0|aleph naught'],
      medior: ["Apéry's constant|zeta 3", 'Feigenbaum constant', "Avogadro's number|Avogadro", 'Silver ratio', '1729|Hardy–Ramanujan number|taxicab number', "Gelfond's constant|e^pi|e to the pi"],
      senior: ["Catalan's constant", "Khinchin's constant", 'Champernowne constant', "Ramanujan's constant", 'Twin prime constant', "Gauss's constant", "Liouville's constant", 'Cube root of 2|Delian constant'],
      staff: ['Glaisher–Kinkelin constant', "Conway's constant", 'Plastic number|plastic ratio', "Graham's number", "Brun's constant", "Kaprekar's constant|6174", 'Dottie number', 'Lemniscate constant', 'Supergolden ratio', 'Omega constant'],
      jetbrillion: ["Chaitin's constant|omega", "Mills' constant", "Skewes's number|Skewes number", 'TREE(3)', 'Meissel–Mertens constant', 'Gompertz constant', "Lévy's constant", 'Copeland–Erdős constant', 'Landau–Ramanujan constant', "Cahen's constant", 'Golomb–Dickman constant', "Viswanath's constant", "Rayo's number", 'Universal parabolic constant'],
    },
  },
  {
    id: 'big-o',
    category: 'Maths',
    prompt: 'Name a time complexity class',
    answers: {
      student: ['O(n)|linear|linear time|n', 'O(1)|constant|constant time|1'],
      intern: ['O(n^2)|quadratic|n^2|n squared', 'O(log n)|logarithmic|log n|logarithmic time'],
      junior: ['O(n log n)|linearithmic|n log n|loglinear', 'NP|nondeterministic polynomial'],
      medior: ['O(2^n)|exponential|2^n|O(e^n)', 'factorial|O(n factorial)|n factorial', 'polynomial|O(n^k)|P|polynomial time', 'NP-complete', 'NP-hard'],
      senior: ['O(n^3)|cubic|n^3|n cubed', 'O(sqrt n)|square root', 'O(V + E)|V + E|O(E + V)', 'O(n * m)|O(nm)', 'amortized constant|amortized O(1)', 'sublinear', 'EXPTIME|EXP', 'O(log^2 n)|log squared'],
      staff: ['O(log log n)|double logarithmic', 'O(n log log n)', 'O(n^n)', 'O(n log^2 n)', 'O(n^4)|quartic', 'O(n^1.5)|O(n sqrt n)', 'pseudo-polynomial', 'subexponential', 'double exponential|O(2^(2^n))', 'polylogarithmic|polylog', 'co-NP', 'BPP', 'BQP'],
      jetbrillion: ['inverse Ackermann|O(alpha(n))|alpha(n)', 'iterated logarithm|log star|O(log star n)', 'quasi-polynomial', 'O(n^2.37)|O(n^2.373)', 'superpolynomial', 'ZPP', 'RP', 'NEXPTIME', '2-EXPTIME', 'P-complete'],
    },
  },
  {
    id: 'ml-models',
    category: 'AI',
    prompt: 'Name a machine learning model or algorithm',
    answers: {
      student: ['Linear regression', 'Neural network|NN'],
      intern: ['Decision tree', 'Logistic regression', 'K-means|kmeans', 'GPT|ChatGPT', 'Large language model|LLM'],
      junior: ['Random forest', 'Support vector machine|SVM', 'K-nearest neighbors|KNN|k nearest neighbours', 'Naive Bayes', 'Perceptron', 'Gradient descent|SGD|stochastic gradient descent', 'Backpropagation|backprop', 'Polynomial regression'],
      medior: ['Transformer', 'Convolutional neural network|CNN', 'Recurrent neural network|RNN', 'LSTM|long short-term memory', 'BERT', 'Multilayer perceptron|MLP', 'Q-learning', 'Hierarchical clustering', 'Ridge regression', 'Lasso|lasso regression', 'AdaBoost', 'ResNet'],
      senior: ['Gradient boosting|XGBoost', 'GAN|generative adversarial network', 'Autoencoder', 'PCA|principal component analysis', 'GRU|gated recurrent unit', 'YOLO', 'Word2Vec', 'LightGBM', 'Elastic net', 'Gaussian mixture model|GMM', 'Hidden Markov model|HMM', 'Bayesian network', 'Deep Q-network|DQN', 't-SNE', 'Linear discriminant analysis|LDA', 'AlphaGo|AlphaZero', 'U-Net'],
      staff: ['Diffusion model', 'Variational autoencoder|VAE', 'Mixture of experts|MoE', 'DBSCAN', 'CatBoost', 'UMAP', 'Isolation forest', 'Extra trees|extremely randomized trees', 'Graph neural network|GNN', 'Vision transformer|ViT', 'Siamese network', 'PPO|proximal policy optimization', 'Apriori', 'Mean shift', 'Spectral clustering', 'Gaussian process', 'Monte Carlo tree search|MCTS'],
      jetbrillion: ['Kolmogorov–Arnold network|KAN', 'Restricted Boltzmann machine|RBM', 'Hopfield network', 'Mamba|state space model', 'Self-organizing map|SOM|Kohonen map', 'Echo state network|reservoir computing', 'Neural ODE', 'Capsule network|CapsNet', 'Conditional random field|CRF', 'Liquid neural network', 'NeRF|neural radiance field', 'Spiking neural network|SNN', 'Deep belief network|DBN', 'Normalizing flow', 'RWKV'],
    },
  },
  {
    id: 'jetbrains-products',
    category: 'CS',
    prompt: 'Name a JetBrains product (IDE, tool or language)',
    answers: {
      student: ['IntelliJ IDEA|IntelliJ|IDEA|IntelliJ IDEA Ultimate|IntelliJ IDEA Community', 'Kotlin'],
      intern: ['PyCharm|PyCharm Community|PyCharm Professional', 'WebStorm', 'Android Studio', 'ReSharper'],
      junior: ['Rider', 'GoLand', 'PhpStorm', 'CLion', 'Toolbox App|Toolbox', 'JetBrains Mono', 'JetBrains AI Assistant|AI Assistant'],
      medior: ['DataGrip', 'RubyMine', 'RustRover', 'YouTrack', 'TeamCity', 'dotPeek', 'IdeaVim', 'JetBrains Academy|Hyperskill'],
      senior: ['Qodana', 'Space', 'Code With Me', 'Gateway', 'Compose Multiplatform|Compose for Desktop', 'dotTrace', 'dotMemory', 'dotCover', 'Hub', 'Kotlin Notebook'],
      staff: ['Fleet', 'Junie', 'Writerside', 'DataSpell', 'Ktor', 'Aqua', 'Kotlin Multiplatform|KMP', 'Upsource', 'Projector', 'Amper', 'Kover', 'Dokka', 'PyCharm Edu|IntelliJ IDEA Edu|EduTools'],
      jetbrillion: ['MPS|Meta Programming System', 'Datalore', 'Grazie', 'JetBrains Air|Air', 'AppCode', 'Exposed', 'Mellum', 'Koog', 'CodeCanvas', 'Ring UI', 'dotUltimate', 'ReSharper C++', 'Big Data Tools'],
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
