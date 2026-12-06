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
Open http://localhost:8080. There is no device key: the app downloads the question sets on first launch. (Holding the JETBRILLION title for 3 s still opens the staff setup screen, for a different server URL and sync status.)

**4. Docker** (from the repo root; builds the server and the client into one image):
```powershell
docker build -f backend/Dockerfile -t jetbrillion .
docker run -p 8080:8080 -v jetbrillion-data:/data jetbrillion
```
For the booth with HTTPS, see `backend/deploy/docker-compose.yml` and `Caddyfile`.

> **Testing on a real tablet:** browsers allow `crypto.randomUUID()` and service workers only on `localhost` or HTTPS. Over plain `http://192.168.x.x` the game cannot start, so use the Caddy setup (option 4) for devices.

## How to test

| What | Command | Last result (2026-12-06) |
|------|---------|--------------------------|
| Backend: vet + all tests | `cd backend; go vet ./...; go test ./...` | all pass |
| Content validity | `cd backend; go run ./cmd/jetbrillion validate-content ../content` | 8 sets OK |
| Frontend unit tests | `cd frontend; npm test` | 129/129 |
| E2E with the mock and a fake API | `cd frontend; npm run e2e` (first time: `npx playwright install chromium`) | 3/3 |
| E2E against the real Go server | `cd frontend; npm run e2e:api` | 1/1 |
| API by hand | open `backend/requests.http`, pick the `dev` environment, Run All | |
| N real browsers play together | `cd frontend; node scripts/crowd-test.mjs <url> 6` | 6/6 on Render |
| Server load (N virtual players) | `cd frontend; node scripts/crowd-api-test.mjs <url> 150` | 150/150 on Render |

Things to try by hand: wrong guesses (Kodee face-palms), letting the timer run out, going offline in DevTools mid-game and back online (the outbox submits exactly once), a blocked username, the leaderboard page, the setup screen (Sync now, dead letters).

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

The one up-to-date list (updated 2026-12-06). Board details per task: `frontend/FRONTEND_TASKS.md`.

### Can be done now (no decision needed)

| # | Issue | Owner |
|---|-------|-------|
| 1 | **Simple input security** for answers, names and email (length limits, odd characters, what the server accepts). Next topic. | Backend + Frontend |
| 2 | **Blocklist false positives:** substring matching blocks real names: `shit` → *Kshitij*, `peder` → *Peder*, `admin` → *badminton*, `picka` → *Pickard*. Needs word-boundary rules or an allowlist (same change on both sides), plus the names added to `TestSharedBlocklist`. | Backend + Frontend |
| 3 | **Test players on Render:** ~170 `load_*` / `crowd_*` runs from the load tests on 2026-12-06. Delete them (or use the admin hide) before real players play. | Backend |
| 4 | **No `.gitattributes`:** Windows checks out CRLF, so local `gofmt -l` flags every Go file (CI on Linux is fine). Add `*.go text eol=lf` (or `* text=auto eol=lf`). | Anyone |
| 5 | ~~Unused ladder code~~ **Done 2026-12-06** (PR #12): `shared/ladder/**` deleted. | Frontend |
| 6 | **Leaderboard page on desktop:** the card is slightly cut off at the bottom (scrolls). | Frontend |

### Needs a decision

| # | Question | Owner |
|---|----------|-------|
| 7 | **Prizes and cheating:** the API is open (no device key since PR #7) and the app downloads every answer with its level, so a perfect 6000 km run can be faked with a script. Acceptable, or staff confirm winners at the booth / limit submissions? | Product |
| 8 | **https for players' phones:** offline mode (service worker) needs https. Render gives https: is the Render address the one used at the fair (QR code)? | Product + Backend |
| 9 | **Fair dates unknown.** All 8 placeholder days (2026-12-05 … 12) serve the same 6 questions. Needed: the real dates (`FIRST_DATE`/`LAST_DATE` in `build-fixtures.mjs`) and a different set per fair day. | Content |
| 10 | ~~Questions below 30 answers~~ **Done 2026-12-06** (PR #11): every question now has 42–77 answers (products 57, data structures 67, git 77, math 52, big-O 42, ML 76); the validator shows 0 warnings. Every answer has a fun fact for the result card. | Content |
| 11 | **Instagram / careers links on shared booth tablets** open outside the game: show a QR code there instead? | Product |
| 12 | **Email consent text** for the real fair (legal wording). | Product |
| 13 | **Mute toggle:** reset for each new player (kiosk) or move to the setup screen? | Product |
| 14 | **Font:** keep the pixel font (Silkscreen) or switch to JetBrains Sans / Inter? | Product |
| 15 | **Tab names:** keep "Welcome.kt / Game.kt / Leaderboard.kt" or plain names? | Product |
| 16 | ~~Barcelona office~~ **Closed 2026-12-06:** not on JetBrains' official office list (15 offices, all on the map). | Product |

### Later / nice to have

| # | Idea | Owner |
|---|------|-------|
| 17 | **Content safety during the fair:** the generator rewrites every day, including today, so an edit mid-day changes answer IDs (and reordering questions rejects today's unsent games). Freeze past and current days. | Content |
| 18 | **Question difficulty from real data:** average km and timeouts per question, to order each day's questions (today: easy → hardest at #5 → medium finish, by judgement). | Content |
| 19 | **Finish map:** a zoomed Europe view, or zoom to where the player travelled; office labels still crowd in Europe. | Frontend |
| 20 | **Landscape-tablet layout** and a nicer intro screen. | Frontend |
| 21 | **Building sprites:** Paphos and Yerevan are approximate (FRONTEND_TASKS F9.2). | Frontend |
| 22 | **Real-device testing:** booth tablets (performance, kiosk mode) and players' phones at the fair. | QA |
| 23 | **Docker / Caddy deploy** (`backend/deploy`) not tried; only needed if not using Render. | Backend |
