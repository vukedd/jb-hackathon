# Jetbrillion

A Krillion-style booth game for the JetBrains job-fair stand, played on staff tablets. Players answer 6 questions (CS, Maths, AI). The more niche an accepted answer, the further Kodee travels along a route of JetBrains offices, starting in Belgrade. The game runs fully offline on the tablet, and a Go server collects the results and serves the leaderboard.

This file is the **handover for the team and coding agents**: what is done, how to run and test it, and what is still open.

| Read this | For |
|-----------|-----|
| [`JETBRILLION_PLAN.md`](JETBRILLION_PLAN.md) | The spec and API contract. **Source of truth**; change it in the same commit as any contract change. |
| [`frontend/FRONTEND_TASKS.md`](frontend/FRONTEND_TASKS.md) | Frontend task board, agent lanes (who may edit what), test log |
| [`frontend/ai_agent_instructions.md`](frontend/ai_agent_instructions.md) | Angular rules for agents |
| [`backend/requests.http`](backend/requests.http) | Every API endpoint with checks (JetBrains HTTP client) |

Last updated: 2026-12-05.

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
```

Branches: `main` (backend merged in PR #1), `backend`, `frontend` (frontend + integration; not merged into `main` yet).

## Status

| Area | State |
|------|-------|
| **Backend** | Plan milestones S1–S4 done: all endpoints, SQLite with idempotent submits, server-side scoring, contacts and CSV export, admin hide, username blocklist, request logging, static hosting with SPA fallback, `backup` and `healthcheck` commands, Dockerfile, CI workflow. |
| **Frontend** | Plan milestones C1–C5 done except testing on the real tablets. The game is playable end to end, works offline (IndexedDB + service worker + outbox), and has the office trip map, 7 Kodee states, sound, and the "JetBrains Air suggests" result card. Details in `FRONTEND_TASKS.md`. |
| **Integration** | Done 2026-12-05 and tested: a full game against the real Go server serving the production build (`npm run e2e:api`). |
| **Content** | 6 questions, 156 answers, 155 facts. The same set for every day from 2026-12-05 to 2026-12-12 (the fair dates are not known yet). |
| **Deploy** | `backend/deploy/` (Docker Compose + Caddy for HTTPS) exists; **not tried end to end yet**. |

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
Open http://localhost:8080. There is no device key: the app downloads the question sets on first launch. (Holding the JETBRILLION title for 3 s still opens the staff setup screen, for a different server URL and sync status.)

**4. Docker** (from the repo root; builds the server and the client into one image):
```powershell
docker build -f backend/Dockerfile -t jetbrillion .
docker run -p 8080:8080 -v jetbrillion-data:/data jetbrillion
```
For the booth with HTTPS, see `backend/deploy/docker-compose.yml` and `Caddyfile`.

> **Testing on a real tablet:** browsers allow `crypto.randomUUID()` and service workers only on `localhost` or HTTPS. Over plain `http://192.168.x.x` the game cannot start, so use the Caddy setup (option 4) for devices.

## How to test

| What | Command | Last result (2026-12-05) |
|------|---------|--------------------------|
| Backend: vet + all tests | `cd backend; go vet ./...; go test ./...` | all pass |
| Content validity | `cd backend; go run ./cmd/jetbrillion validate-content ../content` | 8 sets OK |
| Frontend unit tests | `cd frontend; npm test` | 90/90 |
| E2E with the mock and a fake API | `cd frontend; npm run e2e` (first time: `npx playwright install chromium`) | 3/3 |
| E2E against the real Go server | `cd frontend; npm run e2e:api` | 1/1 |
| API by hand | open `backend/requests.http`, pick the `dev` environment, Run All | |

Things to try by hand: wrong guesses (Kodee faceplants), letting the timer run out, going offline in DevTools mid-game and back online (the outbox submits exactly once), a blocked username, the leaderboard page, the setup screen (Sync now, dead letters).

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

## Open issues

| # | Issue | Owner |
|---|-------|-------|
| 1 | **Fair dates unknown.** All 8 placeholder days (2026-12-05 … 12) serve the same 6 questions. Needed: the real dates (`FIRST_DATE`/`LAST_DATE` in `build-fixtures.mjs`) and a different set per fair day. | Content |
| 2 | ~~Questions below 30 answers~~ **Done 2026-12-06:** every question now has 42–77 answers (products 57, data structures 67, git 77, math 52, big-O 42, ML 76); the validator shows 0 warnings. Every answer has a fun fact for the result card. | Content |
| 3 | **Blocklist false positives:** substring matching blocks real names: `shit` → *Kshitij*, `peder` → *Peder*, `admin` → *badminton*, `picka` → *Pickard*. Needs an allowlist or word-boundary rules (same change on both sides), plus the names added to `TestSharedBlocklist`. | Backend + Frontend |
| 4 | **The generator rewrites every day**, including today: a careless content edit during the fair changes answer IDs mid-day. Consider freezing past and current days. | Content |
| 5 | **No `.gitattributes`:** Windows checks out CRLF, so local `gofmt -l` flags every Go file (CI on Linux is fine). Add `*.go text eol=lf` (or `* text=auto eol=lf`). | Anyone |
| 6 | **Docker image and HTTPS deploy not tried** (`backend/deploy`), including installing Caddy's local CA on the tablets. | Backend |
| 7 | **Real-tablet testing** (performance, landscape layout, kiosk mode). | QA |
| 8 | Unused ladder code (`frontend/src/app/shared/ladder/**`); mute toggle per player or on the setup screen; email consent text for the real fair. | Frontend / Product |
| 9 | `frontend` is not merged into `main` yet: open a PR once the team has reviewed it. | Team |
