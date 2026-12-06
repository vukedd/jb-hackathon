# Jetbrillion: Implementation Plan

> **Audience:** the server team, the client team and the coding agents working for them.
> **Location:** `JETBRILLION_PLAN.md` at the repository root is the only copy (merged on 2026-12-05 from the former `frontend/` and `backend/docs/` copies). Status and how-to-run: `README.md`; frontend task board: `frontend/FRONTEND_TASKS.md`.
> **Rule for agents:** this file is the source of truth. If an implementation needs to deviate from the API contract (Part 1), update this file in the same change and flag it to the other team. Do not invent endpoints, fields or folders that are not described here without doing so.

---

## 0. Product summary

Jetbrillion is a Krillion-style booth game for the JetBrains job-fair stand, played on staff-provided tablets. A player answers **6 questions** (CS, Maths, AI). For each question they type answers; the **more niche** an accepted answer, the further Kodee travels: from the Belgrade office through every JetBrains office on a map (Dokle-style; 1 point = 1 km).

| Tier key       | Label                 | Meters |
|----------------|-----------------------|-------:|
| `student`      | Student               | 100    |
| `intern`       | Intern                | 200    |
| `junior`       | Junior                | 350    |
| `medior`       | Medior                | 500    |
| `senior`       | Senior                | 650    |
| `staff`        | Staff                 | 800    |
| `jetbrillion`  | One in a JetBrillion  | 1000   |

Changed 2026-12-05 from 10 / 25 / 50 / 150 / 250 / 500 / 1000: a 100× spread made common answers barely move Kodee. Now 1:10 like Krillion; six answers at one level land near an office (Student ≈ Warsaw, Intern = London, Junior = Limassol, Medior = Shanghai, Senior ≈ Foster City, Staff ≈ Marlton, JetBrillion = Boston).

### Session flow

```
Home ──► Username ──► Intro (Kodee in Belgrade, at the start of the trip)
                          │
          ┌───────────────┘
          ▼
   ┌─► Reading (5 s) ──► Answering (25 s) ──► Resolved ──┐
   │                                                     │
   └──────────────────── next question (×6) ◄────────────┘
                          │
                          ▼
   Summary (breakdown + top 5) ──► Email (optional) ──► Thank you (4 s) ──► Home
```

### Answer rules

- A guess that matches an answer on the list (exactly or through fuzzy matching) is **accepted**. The question ends immediately and the player gets that answer's tier.
- A guess that is not on the list is **wrong**. Kodee face-palms, the input clears, and the player **keeps guessing** until the timer runs out. Wrong guesses cost only time: no penalty, no limit.
- If the timer runs out without an accepted answer, Kodee is **disappointed** and the question scores **0 m**.
- Submitting an empty input does nothing (no facepalm).

### Kodee states while answering (based on time remaining)

| Remaining time | Kodee state |
|----------------|-------------|
| > 15 s         | `idle`      |
| 15 s – 5 s     | `nervous`   |
| ≤ 5 s          | `panicking` |
| wrong guess    | `facepalm` (about 900 ms, then back to the time-based state) |
| accepted       | `climbing`  |
| timed out      | `disappointed` |

### Architecture in one paragraph

The client downloads today's question set (and the next few days) with **all answers and tiers**, stores it in IndexedDB, and runs the whole game offline, including fuzzy matching. The network is needed only to **submit results**, **attach an email** and **refresh the leaderboard**. Submissions go through a persistent **outbox** and are retried until the server confirms them. The server **re-scores** every submission from answer IDs, so the client never sends a meter total.

### Shared constants

Both sides must use these values. The client keeps them in `src/app/core/config/game.config.ts`; the server keeps the ones it needs in `internal/game/constants.go`.

| Constant               | Value     | Used by |
|------------------------|-----------|---------|
| `QUESTIONS_PER_SESSION`| 6         | both    |
| `READ_MS`              | 5000      | client  |
| `ANSWER_MS`            | 25000     | both (server validates `timeMs ≤ ANSWER_MS`) |
| `NERVOUS_AT_MS`        | 15000 (remaining) | client |
| `PANIC_AT_MS`          | 5000 (remaining)  | client |
| `FACEPALM_MS`         | 900       | client  |
| `RESOLVED_MS`          | 7000 (pause after a timeout; was 2000 → 4000 → 7000 so the result card and the JetBrains Air fact fit; the player can tap to skip ahead). After an accepted answer the pause is `climbMsFor(km) + CARD_MS` (5800), so the card's reading time starts when Kodee arrives | client |
| `THANK_YOU_MS`         | 4000      | client  |
| `IDLE_RESET_MS`        | 45000 (non-game screens) | client |
| `PREFETCH_DAYS`        | 3         | client  |
| `SYNC_INTERVAL_MS`     | 60000     | client  |
| `LEADERBOARD_SIZE`     | 5         | both    |
| `FUZZY_THRESHOLD`      | 0.88 (Jaro–Winkler) | client |
| `FUZZY_MIN_LENGTH`     | 4         | client  |
| `USERNAME_MIN/MAX`     | 2 / 16    | both    |
| `TIMEZONE`             | `Europe/Belgrade` | both (defines "today") |

### Decisions taken (defaults; change here if the team decides otherwise)

| Topic | Decision |
|-------|----------|
| Leaderboard scope | **Daily**: the top 5 for the question set of a given date. |
| Repeat players | **Every run is its own entry.** Usernames are not unique (they cannot be checked offline), so best-per-username would merge different people. |
| Ties | **The earlier result keeps the spot.** Order is `distance DESC, finishedAt ASC`. |
| Player outside the top 5 | A separate row with `—` instead of a rank. No rank is ever calculated. |
| Stale leaderboard while offline | Accepted; it corrects itself on the next sync. |
| Email consent | Left out of the demo. Keep a placeholder in the email screen for the real fair. |
| Database | **SQLite** (`modernc.org/sqlite`, WAL mode). Storage sits behind an interface (Part 2 §2.4). |
| Folders | The Angular app lives in **`frontend/`**, the Go server in **`backend/`** (this plan said `client/` and `server/` before). `contract/` and `content/` stay at the repo root. |
| Question content | **One source:** `contract/tools/build-fixtures.mjs` (+ `facts.mjs`). It writes `content/sets/<date>.yaml` (what the server serves) and `contract/fixtures/question-sets.json` (the server's exact response for 2026-12-10; the backend golden test checks they agree). Until the fair dates are known, every date from 2026-12-05 to 2026-12-12 gets the same set. |
| Result screen | After an accepted answer Kodee travels for `climbMsFor(km)` (client-only; grows with the square root of the distance, 900 ms + up to 3100 ms: Student ≈ 1.2 s, Senior ≈ 2.5 s, JetBrillion 4 s), then a Krillion-style card shows the answer, tier badge + label, a flavour line and `+meters`. Timeout shows "TIME'S UP". Auto-advances after `RESOLVED_MS`; tap to skip ahead. |
| Trip map (replaces the ladder, 2026-12-05) | Kodee travels a fixed route of JetBrains offices from Belgrade; every point is 1 km (`game/journey/offices.ts`). Offices sit at game km tuned to the career levels (Munich 150 … Boston 6000). Shown live in the side panel on every page (`shared/office-map`), with today's players as pins. The API still says `meters`/`distance`; only the screens say km. |
| ~~Ladder~~ | Superseded by the trip map. Was: endless, measured in meters (1 rung = 10 m). Biome layers start at each **career level**: `QUESTIONS_PER_SESSION × tier.meters` (Intern 150 m … One in a JetBrillion 6000 m). The summary title is the career level reached by the total distance. |
| Tier presentation | Badge (`L0`…`L5`, `★`), accent colour and flavour line per tier are client-side only (`game/scoring/scoring.ts`), keyed by tier key. Not part of the API. |

---

## Part 1: Shared API contract

Base path: `/api/v1`. JSON only, `camelCase` fields, timestamps in RFC 3339 UTC, dates as `YYYY-MM-DD` in `Europe/Belgrade`.

### 1.1 Authentication

The public API (`/api/v1/*` and `/healthz`) needs **no authentication**. Players join from their own phones through a QR code, so there is no shared secret anyone could keep: a key in the QR link would be public anyway. (Until 2026-12-06 every request needed an `X-Device-Key` header entered on the tablet setup screen; that was removed.) An old client that still sends `X-Device-Key` is simply accepted.

Consequence: anyone with the URL can download the question sets, including the answer lists, and submit sessions. The server still re-scores every submission, so a client can't send its own distance, and `hide-session` (§1.9) removes bad entries from the leaderboard.

Only the admin endpoints are protected, with `X-Admin-Key`.

### 1.2 Error format

```json
{
  "error": {
    "code": "validation_failed",
    "message": "answers[2].questionId does not belong to set 2026-12-10",
    "details": [{ "field": "answers[2].questionId", "reason": "unknown_question" }]
  }
}
```

| HTTP | `code` | When |
|------|--------|------|
| 400  | `validation_failed` | Structurally invalid body |
| 401  | `unauthorized` | Missing or wrong key |
| 404  | `not_found` | Unknown session or question set |
| 413  | `payload_too_large` | Body > 64 KB |
| 500  | `internal` | Anything else |

### 1.3 `GET /healthz`

No auth. Returns `200 {"status":"ok"}`. The client uses it as a cheap connectivity check.

### 1.4 `GET /api/v1/question-sets?from=2026-12-10&days=3`

Returns the sets for `from` through `from + days - 1`. `from` defaults to today, `days` defaults to 3 (maximum 7). Dates without a set are **omitted**, not returned as errors (`"sets": []` if none). An invalid `from` (reason `invalid_date`) or a `days` outside 1–7 (reason `out_of_range`) returns `400 validation_failed`.

```json
{
  "tiers": [
    { "key": "student", "label": "Student", "meters": 100 },
    { "key": "intern", "label": "Intern", "meters": 200 },
    { "key": "junior", "label": "Junior", "meters": 350 },
    { "key": "medior", "label": "Medior", "meters": 500 },
    { "key": "senior", "label": "Senior", "meters": 650 },
    { "key": "staff", "label": "Staff", "meters": 800 },
    { "key": "jetbrillion", "label": "One in a JetBrillion", "meters": 1000 }
  ],
  "sets": [
    {
      "id": "2026-12-10",
      "date": "2026-12-10",
      "version": "9f2c1ab4",
      "questions": [
        {
          "id": "git-commands",
          "position": 1,
          "category": "CS",
          "prompt": "Name a Git command",
          "ignorePrefixes": ["git"],
          "tip": "The Git tool window in JetBrains IDEs can do an interactive rebase without the terminal.",
          "answers": [
            { "id": "clone", "text": "clone", "aliases": [], "tier": "student", "fact": "git clone copies the whole repository, including its full history." },
            { "id": "cherrypick", "text": "cherry-pick", "aliases": [], "tier": "medior" },
            { "id": "rerere", "text": "rerere", "aliases": [], "tier": "jetbrillion" }
          ]
        }
      ]
    }
  ]
}
```

Field notes:

- `id` of a set is its date. There is one set per date.
- `fact` (per answer) and `tip` (per question) are optional, display-only strings for the "JetBrains Air suggests" box on the result card. The server returns them only when set (`omitempty`) and never scores with them.
- `version` is a short hash of the set's content. The client replaces its cached copy when the version changes.
- `answers[].id` is the **normalized form of `text`** (see §1.8). It is unique within its question and is what the client sends back.
- `ignorePrefixes` are stripped from the start of the player's normalized input before matching, so "git rebase" matches "rebase". Always present; `[]` when the question has none (likewise `aliases`).
- `tiers` is sent so the client never hardcodes meters. The client still keeps a fallback copy for first launch.

### 1.5 `POST /api/v1/sessions`

Submits one finished game. **Idempotent on `id`.**

Request:

```json
{
  "id": "7b1e4c1e-1f0b-4f7a-9a59-0f4a1a7f1c2d",
  "username": "ana_dev",
  "questionSetId": "2026-12-10",
  "questionSetVersion": "9f2c1ab4",
  "startedAt": "2026-12-10T09:14:03.120Z",
  "finishedAt": "2026-12-10T09:16:41.877Z",
  "answers": [
    { "questionId": "git-commands", "answerId": "cherrypick", "wrongGuesses": 2, "timeMs": 11840 },
    { "questionId": "big-o",        "answerId": null,         "wrongGuesses": 5, "timeMs": 25000 }
  ]
}
```

Rules:

- `id` is a UUID generated by the client when the game starts. It is the session's primary key and the idempotency key.
- `answers` has exactly `QUESTIONS_PER_SESSION` entries, in question order. `answerId: null` means the question timed out.
- The client **does not send a distance**. The server computes it.

Response, `201 Created` (new) or `200 OK` (this `id` was already stored; the stored record is returned and the new body is ignored, **even if it would no longer validate**, so a stored session can never end up in the dead-letter queue). The `id` is compared case-insensitively and stored lower-case.

```json
{ "id": "7b1e4c1e-1f0b-4f7a-9a59-0f4a1a7f1c2d", "distance": 1310 }
```

### 1.6 `POST /api/v1/sessions/{id}/contact`

Attaches the optional email to a session. Sending it again overwrites the email (safe to retry).

```json
{ "email": "ana@example.com" }
```

Responses: `204 No Content`; `404` if the session is not stored yet (the client keeps it queued and retries after the session is sent); `400` if the email is invalid (reason `invalid_email`: must be a bare address such as `ana@example.com`, no display name, a dotted domain, at most 254 characters) or the path id is not a UUID (reason `invalid_uuid`). Error responses never echo the email.

### 1.7 `GET /api/v1/leaderboard?date=2026-12-10&limit=5`

`date` defaults to today, `limit` defaults to 5 (maximum 100: the client asks for 100 to draw every player of the day on the office map; the tables still show the top 5). Hidden sessions are excluded. An invalid `date` (reason `invalid_date`) or a `limit` outside 1–100 (reason `out_of_range`) returns `400 validation_failed`. A date with no sessions returns `"entries": []`.

```json
{
  "date": "2026-12-10",
  "entries": [
    { "id": "7b1e…", "username": "ana_dev", "distance": 1310, "finishedAt": "2026-12-10T09:16:41.877Z" }
  ]
}
```

Order: `distance DESC, finishedAt ASC`, **one entry per username** (its best run; names compared by the username key below). **Emails are never returned by any public endpoint.** `id` is included so the client can remove duplicates when merging local results.

### 1.7a `GET /api/v1/usernames/available?name=andrija1&date=2026-12-10`

Usernames are unique per day. Returns `{ "available": false }` when someone already played under that name that day, else `{ "available": true }`. `date` defaults to today; a missing or blank `name` (reason `required`) or an invalid `date` (reason `invalid_date`) returns `400 validation_failed`.

**Username key** (server `session.UsernameKey`, client `usernameKey()` in `username-rules.ts`): NFKD, drop combining marks, lowercase, keep only letters (any script) and digits. So `Andrija 1`, `andrija1` and `ANDRIJA-1` are one player; Cyrillic names stay distinct.

Client: the name screen checks this device's cached board, then asks the server (2.5 s timeout). A name this device already played under today may be reused (the leaderboard keeps the best run). Offline or on a server error the name is allowed, so offline play keeps working; submissions are never rejected for a taken name.

### 1.8 Answer normalization (both sides must match exactly)

The client uses this for matching. The server uses it for content validation (collision checks) and to derive `answers[].id`.

1. Unicode NFKD, then remove combining marks (`é` → `e`).
2. Lowercase.
3. Remove every character that is not `a–z`, `0–9`, `+` or `#`. Keeping `+` and `#` makes `C`, `C++` and `C#` three different answers.
4. An empty result means "no input".

Examples: `"Cherry Pick"` → `cherrypick`, `"cherry-pick"` → `cherrypick`, `"C++"` → `c++`, `"IntelliJ IDEA"` → `intellijidea`, `"  Dijkstra's "` → `dijkstras`.

The shared test vectors live in `contract/normalize_cases.json`. **Both the Go and TypeScript implementations must pass all of them.** Add a vector whenever a bug is found.

```json
[
  { "input": "Cherry Pick", "expected": "cherrypick" },
  { "input": "C++", "expected": "c++" },
  { "input": "C#", "expected": "c#" },
  { "input": "Éxample", "expected": "example" },
  { "input": "   ", "expected": "" }
]
```

### 1.9 Admin (optional, server milestone S4)

- `POST /api/v1/admin/sessions/{id}/hide` with `X-Admin-Key`. Hides a session from the leaderboard (for offensive usernames). Returns `204` (also when already hidden); `401` for a missing or wrong admin key; `404` for an unknown session, and for every admin request when `ADMIN_KEY` is empty (admin disabled); `400 invalid_uuid` for a malformed id. A tablet retrying a hidden session still gets `200`.

---

## Part 2: Server (Go)

### 2.1 Stack

- Go (current stable), **standard library `net/http`** with method-and-path routing (`mux.HandleFunc("GET /api/v1/leaderboard", …)`). No web framework.
- `log/slog` for structured logs, configuration through environment variables.
- `gopkg.in/yaml.v3` for content files.
- `golang.org/x/text/unicode/norm` for the NFKD step of normalization (§1.8); the standard library has no Unicode normalization.
- Database driver: `modernc.org/sqlite` (pure Go, no cgo).
- Migrations: plain `.sql` files embedded with `embed`, run at startup by a small runner (or `pressly/goose`).
- Keep dependencies to this list unless there is a clear reason to add one.

### 2.2 Repository layout

```
jb-hackathon/                    ← repository root
├── JETBRILLION_PLAN.md          ← this file
├── README.md                    ← status, how to run and test, open issues
├── contract/
│   ├── normalize_cases.json     ← shared normalization test vectors (hand-maintained)
│   ├── username_blocklist.json  ← shared username blocklist (§2.6)
│   ├── fixtures/                ← client mocks + server golden test
│   │   ├── question-sets.json   ← GENERATED by tools/build-fixtures.mjs; do not hand-edit
│   │   └── leaderboard.json     ← GENERATED (dev mock players)
│   └── tools/
│       ├── build-fixtures.mjs   ← question content source: run `node contract/tools/build-fixtures.mjs .`
│       └── facts.mjs            ← "JetBrains Air suggests" facts and tips
├── content/
│   └── sets/                    ← GENERATED <date>.yaml, one per day (what the server serves)
├── backend/                     ← Go server (module `jetbrillion`)
│   ├── Dockerfile               ← build from the repo root: docker build -f backend/Dockerfile . (builds frontend/ too)
│   ├── requests.http            ← every endpoint with checks (JetBrains HTTP client; http-client.env.json)
│   ├── testdata/content/        ← fixed sample set the Go tests use (never the real content/)
│   └── deploy/                  ← docker-compose.yml + Caddyfile (HTTPS), .env.example
└── frontend/                    ← Angular client
```

```
backend/
├── cmd/jetbrillion/
│   └── main.go                  # subcommands: serve (default) | validate-content | export-contacts | hide-session
├── internal/
│   ├── config/                  # env parsing → Config struct
│   ├── content/
│   │   ├── types.go             # QuestionSet, Question, Answer
│   │   ├── loader.go            # reads CONTENT_DIR/sets/*.yaml into memory
│   │   ├── validator.go         # rules from §2.5
│   │   ├── normalize.go         # §1.8
│   │   └── normalize_test.go    # runs ../../contract/normalize_cases.json
│   ├── game/
│   │   ├── constants.go
│   │   ├── tiers.go             # tier table: key, label, meters
│   │   └── scoring.go           # answers → meters → distance
│   ├── session/
│   │   └── service.go           # validate submission, score, persist, contact, leaderboard
│   ├── store/
│   │   ├── store.go             # interfaces + domain types
│   │   └── sqlite/              # implementation + migrations/*.sql
│   └── httpapi/
│       ├── router.go
│       ├── dto.go               # request/response structs (match Part 1 exactly)
│       ├── errors.go            # §1.2 error format
│       ├── questionsets.go
│       ├── sessions.go
│       └── leaderboard.go
├── go.mod
└── Dockerfile
```

Dependencies only point inward: `httpapi → session → (content, game, store)`. `content` and `game` depend on nothing else in the project.

### 2.3 Configuration

| Env var | Default | Notes |
|---------|---------|-------|
| `PORT` | `8080` | |
| `CONTENT_DIR` | `../content` | Folder that contains `sets/` |
| `DB_DSN` | `file:jetbrillion.db?_pragma=journal_mode(WAL)` | |
| `ADMIN_KEY` | (empty = admin disabled) | |
| `TIMEZONE` | `Europe/Belgrade` | |
| `STATIC_DIR` | (empty) | If set, the server also serves the built Angular app, with SPA fallback to `index.html` |
| `CORS_ORIGIN` | (empty) | Only needed when the client is not served from the same origin |
| `USERNAME_BLOCKLIST` | `../contract/username_blocklist.json` | The server refuses to start if the file is missing or invalid |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error`. One log line per request (method, path, status, duration; never bodies, headers, emails or keys). `/healthz` is logged only at `debug` |

Locally the server also reads `backend/.env` (copy `.env.example`; it is gitignored); real environment variables win. The example allows `CORS_ORIGIN=http://localhost:4200`.

With `STATIC_DIR` set: existing files are served as-is; paths without a file extension (client routes such as `/leaderboard`) get `index.html`; missing paths with an extension are a real `404`, never HTML; `/api/*` never falls back to the app; `index.html`, `ngsw.json` and `ngsw-worker.js` are sent with `Cache-Control: no-cache`. The server refuses to start if `STATIC_DIR` has no `index.html`. With `CORS_ORIGIN` set, that one origin may call the API (methods `GET, POST`, header `Content-Type`); preflights are answered before routing.

Serving the client from the Go server (`STATIC_DIR`) is the recommended setup: one origin, no CORS, and one HTTPS certificate. HTTPS is **required**, because service workers and `crypto.randomUUID()` only work in secure contexts.

### 2.4 Storage

Question content is **read-only and lives in memory** (loaded from YAML at startup). The database stores only sessions, their answers and contacts.

**Decision:** SQLite in WAL mode. The booth runs a single server, the write load is a few sessions per minute, there is nothing to operate, and backup is one command (`backup`, §2.7).

```sql
CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,          -- client UUID (idempotency key)
  username        TEXT NOT NULL,
  set_id          TEXT NOT NULL,             -- = set date
  set_version     TEXT NOT NULL,
  distance        INTEGER NOT NULL,          -- computed by the server at insert time
  started_at      TIMESTAMP NOT NULL,
  finished_at     TIMESTAMP NOT NULL,
  received_at     TIMESTAMP NOT NULL,
  device          TEXT NOT NULL,             -- unused since device keys were removed (2026-12-06); always ''
  hidden          BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_sessions_leaderboard
  ON sessions (set_id, hidden, distance DESC, finished_at ASC);

CREATE TABLE session_answers (
  session_id      TEXT NOT NULL REFERENCES sessions(id),
  question_id     TEXT NOT NULL,
  position        INTEGER NOT NULL,
  answer_id       TEXT,                      -- NULL = timed out
  tier            TEXT,                      -- NULL = timed out or unknown answer
  meters          INTEGER NOT NULL,
  wrong_guesses   INTEGER NOT NULL,
  time_ms         INTEGER NOT NULL,
  PRIMARY KEY (session_id, question_id)
);

-- Personal data kept in its own table: easy to export, easy to delete.
CREATE TABLE contacts (
  session_id      TEXT PRIMARY KEY REFERENCES sessions(id),
  email           TEXT NOT NULL,
  created_at      TIMESTAMP NOT NULL,
  updated_at      TIMESTAMP NOT NULL
);
```

Store interface (`internal/store/store.go`):

```go
type Store interface {
    // InsertSession stores the session and its answers in one transaction.
    // If the id already exists it stores nothing and returns inserted=false.
    InsertSession(ctx context.Context, s Session) (inserted bool, err error)
    GetSession(ctx context.Context, id string) (Session, error) // ErrNotFound
    UpsertContact(ctx context.Context, sessionID, email string) error // ErrNotFound if no session
    Leaderboard(ctx context.Context, setID string, limit int) ([]LeaderboardEntry, error)
    HideSession(ctx context.Context, id string) error
    ListContacts(ctx context.Context) ([]Contact, error)
}
```

Timestamps are written as fixed-width RFC 3339 UTC text with milliseconds (`2026-12-10T09:16:41.877Z`), so text order equals time order for the tie-break.

Leaderboard query:

```sql
SELECT id, username, distance, finished_at
FROM sessions
WHERE set_id = ? AND hidden = FALSE
ORDER BY distance DESC, finished_at ASC
LIMIT ?;
```

Idempotent insert: `INSERT … ON CONFLICT (id) DO NOTHING`, then check the affected row count. If it is 0, load and return the existing session with `200`.

### 2.5 Content files and validation

One YAML file per date in `content/sets/`. Quote every string, so values like `null`, `1.10` or `true` stay strings. **The files are generated** by `contract/tools/build-fixtures.mjs`: edit the questions there and run `node contract/tools/build-fixtures.mjs .` from the repo root, never edit the YAML by hand. Optional display-only fields: `tip` per question, `fact` per answer.

```yaml
id: "2026-12-10"
date: "2026-12-10"
questions:
  - id: "git-commands"
    category: "CS"
    prompt: "Name a Git command"
    ignorePrefixes: ["git"]
    answers:
      - { text: "clone",       tier: "student" }
      - { text: "commit",      tier: "student" }
      - { text: "cherry-pick", tier: "medior" }
      - { text: "bisect",      tier: "senior" }
      - { text: "rerere",      tier: "jetbrillion", aliases: ["reuse recorded resolution"] }
  - id: "big-o"
    category: "CS"
    prompt: "Name a time complexity class"
    answers:
      - { text: "O(n)",       tier: "student", aliases: ["linear"] }
      - { text: "inverse Ackermann", tier: "jetbrillion", aliases: ["O(alpha(n))"] }
```

Note: non-Latin letters are dropped by normalization, so `"O(α(n))"` normalizes to `on` and would collide with `O(n)`. Spell such answers out in Latin letters.

`go run ./cmd/jetbrillion validate-content` must pass in CI (`.github/workflows/backend.yml`: gofmt, vet, `go test -race`, validate-content, docker build), and the server refuses to start if content is invalid. Rules:

- `id` equals `date` equals the file name; the date parses as a valid date.
- Exactly `QUESTIONS_PER_SESSION` questions; question IDs unique within the set; `prompt` and `category` not empty.
- Every `tier` is one of the 7 tier keys.
- The normalized `text` is not empty and becomes the answer `id`.
- **No collisions:** the normalized forms of all `text` and `aliases` values are unique within a question (two answers must not normalize to the same key).
- Warning (not an error) for fewer than 30 answers in a question, and for any date in the configured fair period that has no set.

Content-editing rule for the fair: **once a set's day has started, never change an answer's `text`**, because that changes its ID. Add aliases instead. Changing tiers or adding answers is fine. Careful: the generator rewrites **every** date, including today's, so during the fair change answer texts only for future days.

`version` is the first 8 hex characters of SHA-256 over the set's canonical JSON form (the loaded set, including derived answer IDs and positions, with an empty `version`, encoded like Go's `json.Marshal`), computed at load time. Comments and formatting in the YAML do not change it. The generator computes the same hash for the fixture; `TestQuestionSetsGolden` fails if the generator and the server ever disagree (`go test ./internal/httpapi -run Golden -update` takes the server's output instead).

### 2.6 Submission handling (`session.Service.Submit`)

1. Decode with `http.MaxBytesReader` (64 KB) and `DisallowUnknownFields`.
2. Validate structure (these return `400`):
   - `id` is a UUID; `username` is trimmed, `USERNAME_MIN` to `USERNAME_MAX` characters (counted as Unicode code points), letters (any script, so `Đorđe` is fine), decimal digits (`unicode.IsDigit`; the client uses `\p{Nd}`, so `x²` is refused on both sides), space, `_` or `-`.
   - `questionSetVersion` is not empty. `startedAt` and `finishedAt` are present.
   - `questionSetId` exists in the loaded content.
   - `answers` has exactly 6 entries; `answers[i].questionId` equals the set's question `i`.
   - `0 ≤ timeMs ≤ ANSWER_MS`; `wrongGuesses ≥ 0`; `startedAt ≤ finishedAt`.
3. Score each answer with `game.Score`:
   - `answerId == null` → 0 m, tier null.
   - `answerId` found in the question → that tier's meters.
   - `answerId` **not found** (the content changed since the tablet cached it) → **0 m and a warning log, not a rejection**. A rejection would leave the submission stuck in the outbox forever.
4. Sum the meters into `distance`; set `received_at` and `device`.
5. `InsertSession`; respond `201`, or `200` with the stored record if it already existed.

Username blocklist: `contract/username_blocklist.json` (a JSON array of strings), shared by server and client (`frontend/src/app/core/config/username-rules.ts` imports the same file). A username is rejected (`400 validation_failed`, reason `username_not_allowed`) when `normalize(username)` (§1.8) contains `normalize(entry)` for any entry, so `FUCK`, `f u c k`, `f-u-c-k` and `fück` all match `fuck`. Client and server must use exactly this rule: a name the client accepts but the server refuses ends up as a dead letter. Known cost: substring matching causes false positives (`pick a card` contains `picka`; see the open issues in `README.md`); add common names that must pass to `TestSharedBlocklist` before adding an entry.

### 2.7 CLI subcommands

- `serve`: the default.
- `validate-content`: exits non-zero on errors; prints warnings.
- `export-contacts --out contacts.csv`: columns `email,username,distance,set_date,finished_at`, for the recruiting team. `--out -` writes to stdout; the file is created with mode `0600`. Cells starting with `= + - @` get a leading `'` so spreadsheets do not run them as formulas.
- `hide-session <id>`: the same as the admin endpoint, for operators with shell access.
- `backup [--out file.db]`: a consistent copy of the database with `VACUUM INTO`, safe while the server is running (copying the `.db` file by hand can miss writes still in the `-wal` file). Never overwrites; the default file name has a timestamp; mode `0600`. In Docker: `docker compose exec app /app/jetbrillion backup --out /data/backup.db`, then `docker compose cp app:/data/backup.db .`
- `healthcheck`: exits 0 if the local server answers `/healthz`; used by the Docker `HEALTHCHECK` (the image has no curl).

### 2.8 Testing (required)

- `content`: normalization against `contract/normalize_cases.json`; validator cases (collision, wrong tier, wrong count, ID/date mismatch).
- `game`: scoring table tests, including unknown answer IDs and timeouts.
- `session`: submission validation table tests; idempotency (submitting twice gives `inserted=false` and the same distance).
- `store`: run against an in-memory SQLite database (`file::memory:?cache=shared`): insert, conflict, leaderboard ordering with ties, hidden sessions excluded, contact upsert, contact for an unknown session.
- `httpapi`: `httptest` tests for each endpoint and error code; golden test comparing `GET /question-sets` (real `content/`) with `contract/fixtures/question-sets.json`.
- Tests other than the golden test and `TestRealContentIsValid` load `backend/testdata/content`, a fixed sample, so changing the real questions never breaks them.

### 2.9 Server milestones

| # | Scope | Done when |
|---|-------|-----------|
| S1 | Skeleton, config, `/healthz`, content loader + validator + normalization, `GET /question-sets` | Client can fetch real sets; `validate-content` runs in CI |
| S2 | Store + migrations, `POST /sessions` with scoring and idempotency, `GET /leaderboard` | A full game can be submitted twice and appears once on the leaderboard |
| S3 | `POST /sessions/{id}/contact`, `export-contacts`, static file serving with SPA fallback | The whole app runs from one binary over HTTPS |
| S4 | Admin hide endpoint + CLI, username blocklist, request logging, graceful shutdown, Dockerfile | Ready for the booth |

---

## Part 3: Client (Angular + TypeScript)

### 3.1 Stack

- Current Angular, **standalone components**, **signals** for state, `OnPush` change detection everywhere.
- `@angular/pwa` (Angular service worker) for offline app-shell caching.
- `idb` (a small promise wrapper around IndexedDB) for persistent data. **No localStorage** for game data.
- Unit tests with the Angular CLI default runner; **Playwright** for end-to-end tests, including offline mode.
- Kodee animations: one `KodeeComponent` that maps states to assets (sprite sheets, SVG + CSS, or Lottie). The asset format is open; the component API is fixed (§3.7).

### 3.2 Folder structure

```
frontend/src/app/
├── app.config.ts
├── app.routes.ts
├── core/
│   ├── config/
│   │   ├── game.config.ts        # shared constants from Part 0
│   │   └── device-settings.ts    # server URL (from the setup screen)
│   ├── api/
│   │   ├── api.models.ts         # TS types that match Part 1 exactly
│   │   ├── api.client.ts         # HttpClient calls
│   │   └── server-url.interceptor.ts
│   ├── storage/
│   │   └── db.ts                 # IndexedDB schema + typed accessors (§3.4)
│   ├── content/
│   │   └── question-set.repository.ts   # fetch, cache, choose today's set (§3.5)
│   ├── sync/
│   │   ├── outbox.service.ts     # queue + flush loop (§3.8)
│   │   └── connectivity.service.ts
│   └── leaderboard/
│       └── leaderboard.repository.ts    # cached top 5 + merge with local results (§3.9)
├── game/
│   ├── engine/
│   │   ├── game-engine.service.ts       # state machine (§3.6)
│   │   ├── clock.ts                     # Clock interface + real/fake implementations
│   │   └── game.models.ts
│   ├── matching/
│   │   ├── normalize.ts                 # §1.8
│   │   ├── jaro-winkler.ts
│   │   └── answer-matcher.ts            # §3.7
│   └── scoring/
│       └── scoring.ts                   # tier → meters, for display only
├── features/
│   ├── home/
│   ├── username/
│   ├── play/                    # hosts the whole game: intro → questions → summary → email → thanks
│   │   ├── play.page.ts
│   │   ├── question-view/
│   │   ├── summary-view/
│   │   ├── email-view/
│   │   └── thanks-view/
│   ├── leaderboard/
│   └── setup/                   # hidden staff screen
└── shared/
    ├── kodee/                   # KodeeComponent
    ├── office-map/              # OfficeMapComponent: the trip map (side panel + summary + leaderboard)
    ├── ladder/                  # (unused since the trip map; kept for now)
    ├── leaderboard-table/       # used by the leaderboard page and the summary
    ├── timer-bar/
    └── idle-reset.directive.ts
```

### 3.3 Routes

| Path | Component | Notes |
|------|-----------|-------|
| `/` | Home | Buttons: **Start the trip**, **Leaderboard** |
| `/leaderboard` | Leaderboard page | Today's top 5 from cache; refreshes in the background when online |
| `/username` | Username | Then goes to `/play` |
| `/play` | Play page | The **whole game runs inside this one route**, driven by the engine's phase. No route changes mid-game. |
| `/setup` | Setup | Not linked; opened by holding the logo on Home for 3 seconds |

`/play` without a username in the engine redirects to `/username`.

### 3.4 IndexedDB schema (`core/storage/db.ts`)

Database `jetbrillion`, version 1:

| Store | Key | Value |
|-------|-----|-------|
| `questionSets` | `date` | `QuestionSet` (as from the API) + `fetchedAt` |
| `tiers` | `'current'` | `Tier[]` |
| `leaderboards` | `date` | `{ date, entries, fetchedAt }` |
| `outbox` | `session.id` | `OutboxEntry` (§3.8) |
| `deadLetter` | `session.id` | `OutboxEntry` + `error` (rejected with `400`; kept for staff inspection) |
| `settings` | `'device'` | `{ serverUrl }` |

Remove question sets and leaderboards older than today − 1 at startup.

### 3.5 Content: fetching and choosing today's set

- On startup, on the `online` event, and every `SYNC_INTERVAL_MS`: `GET /question-sets?from=<today>&days=PREFETCH_DAYS`. For each returned set, overwrite the cache if the `version` differs. Save `tiers`.
- "Today" is computed in `Europe/Belgrade` with `Intl.DateTimeFormat`, not from the tablet's local time zone.
- Choosing the set when a game starts:
  1. The cached set whose `date` is today.
  2. Otherwise, the newest cached set with `date` before today.
  3. Otherwise, the newest cached set.
  4. Otherwise, there is no content: Home shows "Setting up…" and the start button is disabled.
- The leaderboard date for a game is **the date of the set that was played**.

### 3.6 Game engine (`game-engine.service.ts`)

A single injectable service, scoped to the Play page, that owns all game state as signals. Components only read signals and call methods; they **contain no timing or game logic**.

```ts
// 'idle' = engine created, no game started yet (client addition).
type Phase = 'idle' | 'intro' | 'reading' | 'answering' | 'resolved' | 'summary' | 'email' | 'thanks';
type ResolvedOutcome = 'accepted' | 'timeout';
type KodeeState = 'climbing' | 'idle' | 'nervous' | 'panicking'
                | 'facepalm' | 'disappointed' | 'celebrating';

interface AnswerResult {
  questionId: string;
  answerId: string | null;
  answerText: string | null;   // display only
  tier: TierKey | null;
  meters: number;
  wrongGuesses: number;
  timeMs: number;
}

interface SessionResult {
  id: string;                  // crypto.randomUUID(), created in start()
  username: string;
  questionSetId: string;
  questionSetVersion: string;
  setDate: string;
  startedAt: string;
  finishedAt: string;
  answers: AnswerResult[];
  distance: number;            // display only; the server recomputes it
}
```

Public API:

```ts
start(username: string): boolean       // picks the set, creates the session id, phase = 'intro'; false = no content
submitGuess(raw: string): GuessOutcome // 'empty' | 'wrong' | 'accepted' (only while answering)
submitEmail(email: string | null): void
// signals: phase, questionIndex, currentQuestion, remainingMs, kodeeState,
//          results, totalDistance, lastOutcome
```

Phase transitions:

| From | Trigger | To |
|------|---------|----|
| `intro` | intro animation finished (about 2 s) | `reading` (question 1) |
| `reading` | `READ_MS` elapsed | `answering`; set deadline = now + `ANSWER_MS` |
| `answering` | accepted guess | `resolved` (`accepted`); record `timeMs` |
| `answering` | deadline reached | `resolved` (`timeout`); `answerId = null`, `timeMs = ANSWER_MS` |
| `resolved` | `RESOLVED_MS` elapsed (timeout) or `climbMsFor(km) + CARD_MS` (accepted) | `reading` (next question) or `summary` after question 6 |
| `summary` | entering summary | **write the session to the outbox right away**, before the email screen, so it is not lost if the player walks off |
| `summary` | player taps Continue | `email` |
| `email` | submitted or skipped | `thanks`; if an email was given, attach it to the outbox entry |
| `thanks` | `THANK_YOU_MS` elapsed | reset the engine, navigate to `/` |

Timing rules:

- All timers are **deadline-based**: `remainingMs = deadline − clock.now()`, recalculated on each `requestAnimationFrame` tick. Never count down by adding up interval ticks; they drift and pause in background tabs.
- `Clock` is injected (`RealClock` uses `performance.now()`; `FakeClock` in tests) so every phase and Kodee threshold can be unit-tested without real waiting.
- The timer does **not** pause on a wrong guess.

`kodeeState` is a `computed()`:

```
intro            → 'climbing'
reading          → 'idle'
answering        → facepalm active (< FACEPALM_MS since last wrong guess) ? 'facepalm'
                   : remaining > NERVOUS_AT_MS ? 'idle'
                   : remaining > PANIC_AT_MS   ? 'nervous'
                   : 'panicking'
resolved/accepted→ 'climbing' for climbMsFor(km), then 'celebrating' (while the result card shows)
resolved/timeout → 'disappointed'
summary+         → 'celebrating'
```

### 3.7 Answer matching (`answer-matcher.ts`)

When a set is chosen, build an index for each question: a `Map<normalizedKey, Answer>` containing every answer's `text` and `aliases`.

```
match(raw, question):
  n = normalize(raw)
  for p in question.ignorePrefixes (normalized):
      if n starts with p and n.length > p.length: n = n without p; break
  if n == ""                          → 'empty'   (no facepalm)
  if index has n                      → accepted(answer)
  if n.length < FUZZY_MIN_LENGTH      → 'wrong'   (stops "cp" matching "cd")
  best = key with the highest jaroWinkler(n, key)
  if score(best) ≥ FUZZY_THRESHOLD    → accepted(answer of best)
  else                                → 'wrong'
```

Required unit tests:

- All vectors in `contract/normalize_cases.json`.
- `"Intilj"` matches `IntelliJ` (the spec's own example; Jaro–Winkler ≈ 0.90).
- `"cherry pick"`, `"cherrypick"` and `"Cherry-Pick"` all match `cherry-pick` exactly.
- `"git rebase"` matches `rebase` when `ignorePrefixes: ["git"]`.
- `"cp"` does **not** match `cd`.
- `"C#"`, `"C++"` and `"C"` match three different answers.

`FUZZY_THRESHOLD` is a constant so staff can tune it after test sessions. Look-alike answers are out of scope.

### 3.8 Outbox and sync (`outbox.service.ts`)

```ts
interface OutboxEntry {
  session: SessionPayload;     // body for POST /sessions (Part 1 §1.5)
  sessionSent: boolean;
  contact: { email: string } | null;
  contactSent: boolean;
  attempts: number;
  nextAttemptAt: number;       // epoch ms, for backoff
  createdAt: number;
  distance: number;            // client-computed, only to show unsent runs on the leaderboard; never sent
}
```

- `enqueue(result)` is called on entering `summary`. `attachEmail(id, email)` is called from the email screen.
- `flush()` runs on startup, on the `online` event, every `SYNC_INTERVAL_MS`, and right after `enqueue`/`attachEmail`. Only one flush runs at a time.
- For each entry whose `nextAttemptAt ≤ now`, oldest first:
  1. If `!sessionSent`: `POST /sessions`. On `200` or `201`, set `sessionSent = true`.
  2. If `sessionSent && contact && !contactSent`: `POST /sessions/{id}/contact`. On `204`, set `contactSent = true`. On `404`, retry later.
  3. Remove the entry once the session is sent **and** (there is no contact **or** the contact is sent).
- Network errors and `5xx`: `attempts++`, exponential backoff (5 s, 10 s, 20 s … capped at 5 min).
- `400`: move the entry to `deadLetter`. Never retry it.
- After a successful flush, refresh the leaderboard for the affected dates.

### 3.9 Leaderboard (`leaderboard.repository.ts` + `leaderboard-table`)

- `refresh(date)`: `GET /leaderboard?date=…&limit=5`, then cache it.
- `topFor(date, current?: SessionResult)` returns what the screens show:
  1. Start from the cached entries for `date`.
  2. Add this tablet's **unsent** outbox sessions for `date` and the current result, if given.
  3. Remove duplicates by `id`.
  4. Sort by `distance DESC, finishedAt ASC`, so on a tie the earlier result keeps its spot.
  5. Take the top 5.
  6. If `current` is in the top 5, return it with `highlight: true`. Otherwise also return `outsideRow = { username, distance }`, shown below the table with `—` instead of a rank.
- The summary shows the per-question breakdown (prompt, the player's answer, tier badge, meters), the total, then the leaderboard table.

### 3.10 Setup screen (`/setup`, staff only)

- Field: server URL (blank means same origin). A **Test connection** button calls `/healthz`, then `GET /question-sets`.
- Status: cached set dates and versions, last sync time, pending outbox count, dead-letter count, online/offline.
- Buttons: **Sync now**, **Clear dead letters** (with confirmation).

### 3.11 Kiosk and tablet requirements

- Answer input: `autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"`, `enterkeyhint="go"`. **Autocorrect would otherwise turn `kubectl` into something else.** Keep focus on the input while answering; clear it after every guess.
- Email input: `type="email" inputmode="email"`, with a large **Skip** button.
- Username input: the same length and character rules as the server (§2.6), and the blocklist check before the game starts.
- Disable pinch zoom (`<meta name="viewport" … user-scalable=no>`), landscape layout first, touch targets of at least 48 px.
- `IdleResetDirective` on Username, Summary, Email and the Leaderboard page: no touch for `IDLE_RESET_MS` → back to Home. **The game screens don't need it**, because the timers end the game on their own.
- PWA manifest with `display: "fullscreen"` so staff can install it to the home screen.
- A small connectivity dot in a corner (staff only), with no wording that worries players.

### 3.12 Offline (PWA)

- `ngsw-config.json`: prefetch the app shell and all assets, including the Kodee animations and fonts. Do **not** cache `/api/**` in the service worker; IndexedDB handles API data.
- First launch needs a network connection once: to load the app, then complete setup, which downloads sets.
- Show "new version available, reload?" only on Home, never mid-game.

### 3.13 Testing (required)

- **Unit:** normalization vectors, matcher cases (§3.7), Jaro–Winkler values, engine transitions and Kodee thresholds with `FakeClock`, outbox status-code handling with a mocked `HttpClient`, leaderboard merge (ties, duplicates, outside row).
- **End-to-end (Playwright):** `npm run e2e` runs 1–3 below against the dev mock and a fake API; `npm run e2e:api` (`playwright.api.config.ts`, needs Go) plays a full game against the real Go server serving the production build.
  1. Happy path: username → 6 questions using fixture content → summary → email → thanks → home.
  2. Offline: load online, run setup, go offline (`context.setOffline(true)`), reload, play a full game, check the summary shows the merged leaderboard, go back online, check that the submission reaches a mock server exactly once.
  3. Wrong guesses, then timeout: question scores 0 and Kodee is in the disappointed state.

### 3.14 Client milestones

| # | Scope | Done when |
|---|-------|-----------|
| C1 | Scaffold, routes, setup screen, API client + interceptor, IndexedDB, question-set fetch/cache/choose (use `contract/fixtures` until server S1 is ready) | A set is cached and survives a reload without network |
| C2 | Game engine + matcher + scoring with plain placeholder UI | A full game can be played start to finish; unit tests pass |
| C3 | Real screens: Home, Username, question view with timer bar, Kodee states, ladder (since replaced by the office trip map), summary, email, thanks | Matches the flow in Part 0 |
| C4 | Outbox + sync, leaderboard merge + outside row, PWA offline shell | E2E offline scenario passes |
| C5 | Kiosk polish: idle reset, input attributes, fullscreen manifest, performance on the actual booth tablets | Tested on the real devices |

---

## Part 4: Working agreements (for people and agents)

1. **The contract comes first.** Part 1 and `contract/` are agreed before either side builds against them. A contract change is one commit that updates this file, `contract/fixtures` and both implementations (or opens a task for the other team).
2. **Parallel work:** the client develops against `contract/fixtures/*.json` through the mock interceptor (`npm start`), or against the real server through the dev-server proxy (`npm run start:api`, `frontend/proxy.conf.json`).
3. **Folders are fixed.** New code goes in the folder this plan prescribes. If no folder fits, extend this plan first.
4. **Logic lives in services, not components.** Components render signals and forward user events.
5. **Tests are not optional** for: normalization, matching, scoring, submission validation, idempotency, the outbox and the leaderboard merge.
6. **No new dependencies** beyond those listed in §2.1 and §3.1 without a one-line reason in the pull request.
7. **No personal data in logs.** Never log emails. Log usernames only at debug level.
8. **Content is code:** question sets go through pull requests and must pass `validate-content`.

## Part 5: Open items

| Item | Owner | Default if not decided |
|------|-------|------------------------|
| Hosting and HTTPS certificate for the booth | Server | **Done:** `backend/deploy/` runs the server behind Caddy. With a public domain: Let's Encrypt. On a booth LAN without one: Caddy's local CA, whose root certificate must be installed on each tablet once. Not yet tried end to end. |
| Kodee asset format and the actual animations | Client + design | Placeholder SVGs per state |
| Fair dates (for the content validator's coverage warning) | Content | **Unknown.** Placeholder: 2026-12-05 to 2026-12-12 (`FIRST_DATE`/`LAST_DATE` in `build-fixtures.mjs`), same questions every day. Needed: the real dates and a different set per fair day. |
| Email consent text for the real fair | Product | Not in the demo |
| ~~Optional: after each question, show the 1–2 most niche answers~~ | Product | **Done** in the result card: "JetBrains Air suggests" shows the answer's `fact` (or the question's `tip`) and one One-in-a-JetBrillion answer you could have given. |
| Office trip (Dokle-style map) | Client | Meters = game km along a fixed route of JetBrains offices from Belgrade (`game/journey/offices.ts`). Shown on the summary and the leaderboard page. Map art: Natural Earth 110m land (public domain) in `public/map/world.svg`. |
