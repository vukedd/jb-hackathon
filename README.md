# Jetbrillion

A Krillion-style booth game for the JetBrains job-fair stand, played on the booth tablet or on players' own phones (scan the QR code). Players answer 6 questions (CS, Maths, AI, JetBrains). The more niche an accepted answer, the further Kodee travels along a route of the 15 JetBrains offices, from Belgrade to Boston. The game runs fully offline once loaded, and a Go server collects the results and serves the leaderboard.

Live: **https://jb-hackathon.onrender.com/** · Scan-to-play screen: **/join**

This file is the **handover for the team and coding agents**: what is done and how to run and test it.

| Read this | For |
|-----------|-----|
| [`JETBRILLION_PLAN.md`](JETBRILLION_PLAN.md) | The spec and API contract. **Source of truth**; change it in the same commit as any contract change. |
| [`frontend/FRONTEND_TASKS.md`](frontend/FRONTEND_TASKS.md) | Frontend task board, agent lanes (who may edit what), test log |
| [`frontend/ai_agent_instructions.md`](frontend/ai_agent_instructions.md) | Angular rules for agents |
| [`backend/requests.http`](backend/requests.http) | Every API endpoint with checks (JetBrains HTTP client) |

Last updated: 2026-12-06.

---

## Repository map

```
JETBRILLION_PLAN.md   spec + API contract (the only copy)
contract/             shared by both sides
  tools/build-fixtures.mjs   question content source (+ facts.mjs)  →  generates content/ and fixtures/
  fixtures/                  question-sets.json (= the server's exact response), leaderboard.json (dev mock)
  normalize_cases.json       answer normalization test vectors (Go and TS tests both run them)
  username_blocklist.json    username blocklist (server and client read the same file)
content/sets/*.yaml   GENERATED question sets, one per day; what the server serves
backend/              Go server: API, SQLite, static hosting of the built app, CLI, Dockerfile, deploy/
frontend/             Angular PWA: the game, offline storage, outbox sync, office trip map, Kodee
  scripts/                   load tests: crowd-test.mjs (N real browsers), crowd-api-test.mjs (N virtual players)
air-sessions/         JetBrains Air session logs used to build the project (see its README)
```

Branches: `main` (what Render deploys), `frontend` (frontend + integration work, merged into `main` through PRs), `backend`.

## Status

| Area | State |
|------|-------|
| **Backend** | Plan milestones S1–S4 done: all endpoints, SQLite with idempotent submits, server-side scoring, contacts and CSV export, admin hide, username blocklist, unique usernames per day (one leaderboard entry per name, its best run), request logging, static hosting with SPA fallback, `backup` and `healthcheck` commands, Dockerfile, CI workflow. |
| **Frontend** | Plan milestones C1–C5 done except testing on the real tablets. The game is playable end to end on tablets and phones, works offline (IndexedDB + service worker + outbox), and has the office trip map with pixel-art office buildings, 7 Kodee states, sound, the "JetBrains Air suggests" result card, a flying "try JetBrains Air" hint on the last question, the email screen, the results page with every answer, and a "scan to play" QR code (home popup and `/join`). Details in `FRONTEND_TASKS.md`. |
| **Integration** | Done and tested: a full game against the real Go server serving the production build (`npm run e2e:api`). |
| **Content** | 6 questions, 371 answers (42–77 per question), each with a fun fact. Order: data structures → Git → math constants → Big-O → ML → JetBrains products. The same set for every day from 2026-12-05 to 2026-12-12. |
| **Deploy** | Hosted on Render (https://jb-hackathon.onrender.com/). Load-tested 2026-12-06: 150 players at once, every game scored, sending a game < 0.1 s. `backend/deploy/` (Docker Compose + Caddy) is an alternative, not tried. |

## How to run

You need Node 24+ and Go 1.26+ (`winget install GoLang.Go`; open a new terminal afterwards). Run `npm ci` once in `frontend/`. Commands below are PowerShell; in bash use `export STATIC_DIR=...`.

**1. Frontend only, with the built-in mock server** (fastest for UI work, no Go needed):
```powershell
cd frontend; npm start                        # http://localhost:4200
```

**2. Frontend + real backend, with hot reload** (two terminals):
```powershell
cd backend; copy .env.example .env            # once; .env is gitignored
go run ./cmd/jetbrillion serve                # http://localhost:8080 (API only)
cd frontend; npm run start:api                # http://localhost:4200, proxies /api and /healthz to :8080, mock off
```

**3. Like the booth: one server, one origin** (production build, service worker on):
```powershell
cd frontend; npx ng build
cd ../backend; $env:STATIC_DIR="../frontend/dist/frontend/browser"; go run ./cmd/jetbrillion serve
```
Open http://localhost:8080. There is no device key: the app downloads the question sets on first launch. (Holding the JETBRILLION title for 3 s opens the staff setup screen: server URL, the QR code's link, sync status.)

**4. Docker** (from the repo root; builds the server and the client into one image):
```powershell
docker build -f backend/Dockerfile -t jetbrillion .
docker run -p 8080:8080 -v jetbrillion-data:/data jetbrillion
```
For the booth with HTTPS, see `backend/deploy/docker-compose.yml` and `Caddyfile`.

> **Testing on a phone or tablet:** run option 2 with `npm run start:api -- --host 0.0.0.0` and open `http://<your-pc-ip>:4200` on the same Wi-Fi; the game works over plain http. Offline mode (service worker) needs HTTPS, so test that on https://jb-hackathon.onrender.com/ (or the Caddy setup, option 4).

## How to test

| What | Command | Last result (2026-12-06) |
|------|---------|--------------------------|
| Backend: vet + all tests | `cd backend; go vet ./...; go test ./...` | all pass |
| Content validity | `cd backend; go run ./cmd/jetbrillion validate-content ../content` | 8 sets OK |
| Frontend unit tests | `cd frontend; npm test` | 131/131 |
| E2E with the mock and a fake API | `cd frontend; npm run e2e` (first time: `npx playwright install chromium`) | 3/3 |
| E2E against the real Go server | `cd frontend; npm run e2e:api` | 1/1 |
| API by hand | open `backend/requests.http`, pick the `dev` environment, Run All | |
| N real browsers play together | `cd frontend; node scripts/crowd-test.mjs <url> 6` | 6/6 on Render |
| Server load (N virtual players) | `cd frontend; node scripts/crowd-api-test.mjs <url> 150` | 150/150 on Render |

Things to try by hand: wrong guesses (Kodee face-palms), letting the timer run out (Kodee panics in the last 5 s), the JetBrains Air hint in the last 10 s of the last question, going offline in DevTools mid-game and back online (the outbox submits exactly once), a blocked username, a name someone else already used today ("try andrija2"), the leaderboard page, "📱 Play on your phone" and `/join` (scan the QR code), the setup screen (Sync now, dead letters).

## Operator cheat sheet (server)

```powershell
go run ./cmd/jetbrillion hide-session <session-id>          # remove an offensive name from the leaderboard
go run ./cmd/jetbrillion export-contacts --out contacts.csv  # emails for the recruiting team (file mode 0600)
go run ./cmd/jetbrillion backup                              # consistent DB copy while running
```
In Docker, prefix these with `docker compose exec app /app/jetbrillion ...`. Configuration lives in environment variables (`JETBRILLION_PLAN.md` §2.3); locally the server reads `backend/.env`.

## How to change things

- **Questions, answers, facts:** edit `contract/tools/build-fixtures.mjs` / `facts.mjs`, then run `node contract/tools/build-fixtures.mjs .` from the repo root. It regenerates `content/sets/*.yaml` and the fixtures. Then run `go test ./...` in `backend/` (the golden test checks that the server and the fixture agree) and `npm test` in `frontend/`. **Never edit the YAML by hand.** During the fair, never change an existing answer's text for today (its ID would change); add an alias instead.
- **API contract:** update `JETBRILLION_PLAN.md` Part 1, both implementations and `contract/` in one commit.
- **Shared constants** (time limits, sizes): `frontend/src/app/core/config/game.config.ts` and `backend/internal/game/constants.go` must match (plan Part 0).
- **Backend tests** use the fixed sample in `backend/testdata/content`, so changing the real questions never breaks them.
- **Frontend work by agents:** stay inside your lane (`FRONTEND_TASKS.md`) and update the board in the same commit.
