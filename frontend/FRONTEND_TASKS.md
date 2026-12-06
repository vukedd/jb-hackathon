| F10.6 | Finish screen: whole-world map | ✅ | `<app-office-map world>`: framed Madrid … Boston (8:3), every office a dot with its name, no buildings, other players as dots, smaller Kodee without a name tag; the results card is 1000 px wide on ≥ 1024 px. Next (README #19): a zoomed Europe view, or zoom to where the player travelled. || F7.2 | Office trip map (Dokle-style) | ✅ | `shared/office-map` + `game/journey/offices.ts`: meters = game km along Belgrade → Munich → Prague → Berlin → Warsaw → Amsterdam (HQ) → London → Madrid → Paphos → Limassol → Yerevan → Shanghai → Foster City → Marlton → Boston (6000 km = a perfect game). Map: `public/map/world.svg` (Natural Earth 110m, public domain; Americas drawn on a copy to the east). **Follow mode** (Home, Play): a fixed zoom centred on Kodee, the map glides under him (`PHONE_VIEW_WIDTH` 120 on phones, `WIDE_VIEW_WIDTH` 300 on wider screens); HUD in the top-left corner = km, last office, next office (no other players). **During a game no other players are drawn** (they are on the finish screen and the leaderboard). Polish (README #19): labels can still crowd in Europe. || F3.3 | Ladder | ⛔ unused | Replaced by the office trip map (F7.2). `shared/ladder/**` is no longer used anywhere: delete it (README open issue #5). || F3.2 | Kodee: 7 states | ✅ | **Animation lane.** Redrawn from JetBrains' official asset pack (`kotlin_mascot_2.zip`, linked from the [Kotlin Mascot Guidelines](https://resources.jetbrains.com/storage/products/kotlin/docs/Kotlin_Mascot_Guidelines.pdf) v2.1): body and ears, visor, ring eyes, smile and legs use the official paths (viewBox 150, color `#7F52FF`). States: idle waves and blinks, climbing (travelling) hops with arms going, nervous frowns, sweats and glances, panicking has "frightened" eyes and flailing arms, **facepalm** (wrong guess, was "faceplant") puts a hand over the eyes, frowns and shakes his head, disappointed has "sad" brows and a tear, celebrating has "happy" ∩∩ eyes and both arms up. Guideline rules: don't change proportions, the 4° tilt is built into the drawing, eyes and mouth move together. |# Jetbrillion: Frontend Status Board

> Source of truth for **what is done** and **who owns what**. Update it in the same commit as the work.
> Spec: `../JETBRILLION_PLAN.md` (repo root, the only copy) · Project status, how to run, open issues: `../README.md` · Angular rules: `ai_agent_instructions.md`.
>
> Status: ✅ done · 🟡 works, needs polish · ⬜ to do · 🔒 blocked

Last updated: 2026-12-05 (F10: full-screen map with Krillion-style overlays).

---

## How to run

```bash
cd frontend
npm start          # http://localhost:4200, uses the built-in mock server (no Go server needed)
npm run start:api  # http://localhost:4200 against the real Go server on :8080 (proxy.conf.json, mock off)
npm test           # unit tests (Vitest)
npm run e2e        # Playwright E2E with the mock + fake API (first time: npx playwright install chromium)
npm run e2e:api    # Playwright E2E against the real Go server serving the prod build (needs Go)
npx ng build       # production build (service worker on, mock server stripped out)
```

The Go server side (`go run ./cmd/jetbrillion serve` in `backend/`) is described in `../README.md`.

- **Setup screen:** hold the **JETBRILLION** title on Home for 3 s.
- **Dev mock server:** `src/app/core/api/mock-backend.interceptor.ts` answers same-origin `/api/v1/*` from `contract/fixtures`. Active only in dev builds and only while the server URL is blank. Its fake database is in localStorage (`jetbrillion-dev-mock-server`). The app itself uses IndexedDB only.
- **Offline test:** DevTools → Network → Offline. Play a game, then go back online and the outbox flushes.

---

## Agent lanes (who may edit what)

Run each agent in its own git worktree/branch. **Stay inside your folders.** If you need an interface change, write it in the plan and stop.

| Lane | Owns (edit only these) | Fixed interfaces you build against |
|------|------------------------|-------------------------------------|
| **Core** (engine, data, sync) | `src/app/core/**`, `src/app/game/**`, `app.config.ts`, `app.routes.ts` | Plan Part 1 + §3.6–3.9 |
| **Animation** | `src/app/shared/kodee/**`, `src/app/shared/office-map/**` (SVG/CSS; TS only for visuals) | `<app-kodee [state]="KodeeState">` · `<app-office-map [me] [players] [kodeeState] [travelMs] follow>` |
| **Screens / UI** | `src/app/features/**` (HTML/CSS), `src/styles.css`, `src/app/app.html/.css`, `shared/timer-bar`, `shared/leaderboard-table` | `GameEngine` signals (`game/engine/game-engine.service.ts`) |
| **Content** | `../contract/tools/build-fixtures.mjs` → regenerates `../contract/fixtures/question-sets.json` | Plan §1.4, §2.5. Run `node contract/tools/build-fixtures.mjs .` from the repo root, then `npm test` (fixtures.spec checks the rules) |
| **QA / E2E** | `e2e/**`, `playwright.config.ts` | The running app |

`KodeeState` = `'idle' | 'climbing' | 'nervous' | 'panicking' | 'faceplant' | 'disappointed' | 'celebrating'` (`game/engine/game.models.ts`).

---

## F0: Groundwork

| # | Task | Status | Notes |
|---|------|--------|-------|
| F0.1 | Folder layout per plan §3.2 | ✅ | Prototype code moved/replaced. Folder name `frontend/` recorded in the plan. |
| F0.2 | Shared constants | ✅ | `core/config/game.config.ts` (+ `FALLBACK_TIERS`, `INTRO_MS`, `climbMsFor()`/`CARD_MS`, `METERS_PER_RUNG`). |
| F0.3 | API types | ✅ | `core/api/api.models.ts` |
| F0.4 | Contract fixtures | ✅ | `contract/normalize_cases.json`, `contract/fixtures/*.json`, generator `contract/tools/build-fixtures.mjs`. Server team confirmed them (2026-12-05 merge). `normalize_cases.json` is now hand-maintained (the server's 25 cases + `Kolmogorov–Arnold network`); the generator no longer writes it. |
| F0.5 | Dependencies | ✅ | `idb`, `@angular/pwa`/`@angular/service-worker`, `@playwright/test`, `@fontsource/jetbrains-mono` + `@fontsource/silkscreen` (reason: offline fonts). |

## F1 (C1): Data layer, setup, offline content

| # | Task | Status | Notes |
|---|------|--------|-------|
| F1.1 | IndexedDB (`core/storage/db.ts`) | ✅ | `AppStorage` (abstract) → `IdbStorage`; `MemoryStorage` for tests. Startup prune (today − 1). |
| F1.2 | Device settings | ✅ | `core/config/device-settings.ts`. Dev builds default the key to `dev-tablet` (the backend's `.env.example` accepts it). |
| F1.3 | API client + interceptor | ✅ | `api.client.ts`, `server-url.interceptor.ts` (was `device-key.interceptor.ts`; the device key was removed 2026-12-06), dev mock `mock-backend.interceptor.ts` (prod: `.prod.ts` stub via fileReplacements). |
| F1.4 | Today in Belgrade | ✅ | `game/engine/clock.ts` (`belgradeDate`, `addDays`). |
| F1.5 | Question-set repository | ✅ | `core/content/question-set.repository.ts` |
| F1.6 | Connectivity service | ✅ | `core/sync/connectivity.service.ts` (online flag + `/healthz`). |
| F1.7 | Setup screen `/setup` | ✅ | Long-press the Home title for 3 s. Test connection, Save & sync, status, Sync now, Clear dead letters. |

## F2 (C2): Engine, matching, scoring

| # | Task | Status | Notes |
|---|------|--------|-------|
| F2.1 | Clock (Real/Fake) | ✅ | `FakeClock.advance()` runs frames; `jump()` skips without frames. |
| F2.2 | Matching (normalize, Jaro–Winkler, matcher) | ✅ | Replaces the prototype's Levenshtein. |
| F2.3 | Scoring + tier presentation | ✅ | `game/scoring/scoring.ts`: meters, badge/accent/description, career level by distance. |
| F2.4 | Game engine | ✅ | `game/engine/game-engine.service.ts`, deadline-based, rAF loop, provided by the Play page. |
| F2.5 | Placeholder play page | ✅ | Superseded by F3.7. |

## F3 (C3): Screens

| # | Task | Status | Notes |
|---|------|--------|-------|
| F3.1 | Routes + IDE shell | ✅ | `/`, `/leaderboard`, `/username`, `/play` (guard → `/username`), `/setup`. Tabs: Welcome.kt, Game.kt, Leaderboard.kt. |
| F3.2 | Kodee: 7 states | 🟡 | **Animation lane.** Redrawn from JetBrains' official asset pack (`kotlin_mascot_2.zip`, linked from the [Kotlin Mascot Guidelines](https://resources.jetbrains.com/storage/products/kotlin/docs/Kotlin_Mascot_Guidelines.pdf) v2.1): body and ears, visor, ring eyes, smile and legs use the official paths (viewBox 150, color `#7F52FF`). Faces follow the official emotions: idle waves and blinks, climbing goes hand over hand, nervous frowns, sweats and glances, panicking has "frightened" eyes and flailing arms, faceplant has "shocked" eyes, disappointed has "sad" brows and a tear, celebrating has "happy" ∩∩ eyes and both arms up. Guideline rules: don't change proportions, the 4° tilt is built into the drawing, eyes and mouth move together, avoid low-contrast backgrounds. Still to polish: the faceplant fall looks basic. |
| F3.3 | Ladder | ⛔ deleted | Replaced by the office trip map (F7.2); `shared/ladder/**` deleted in PR #12. |
| F3.4 | Timer bar | ✅ | `shared/timer-bar`, scaleX only, amber ≤ 15 s, red pulse ≤ 5 s. |
| F3.5 | Home | ✅ | Start (disabled "Setting up…" without content), Leaderboard, tier legend, dev-only design controls, update banner. |
| F3.6 | Username | ✅ | Rules in `core/config/username-rules.ts`; the blocklist is the shared `contract/username_blocklist.json`, matched on normalized text exactly like the server. |
| F3.7 | Play page (intro, question, result card, summary, email, thanks) | 🟡 | Working end to end. Phones: on the summary the side map is a collapsing header (big → 150 px, then fixed at the top). Summary: tap a question for all its answers and their km; the trip map shows the whole trip; Instagram and careers link cards (open in a new tab: on kiosk tablets that leaves the game). **Screens lane:** visual polish, landscape-tablet tuning, a nicer intro. |
| F3.8 | Leaderboard page + table | ✅ | |

## F4 (C4): Sync and leaderboard

| # | Task | Status | Notes |
|---|------|--------|-------|
| F4.1 | Outbox | ✅ | Backoff, dead letters, 401 stop, contact 404 retry, single flight, email-during-flush race handled. |
| F4.2 | Leaderboard repository + merge | ✅ | `mergeLeaderboard()` is pure and tested. |
| F4.3 | PWA offline shell | ✅ | `ngsw-config.json` prefetches the app, fonts (`/media/**`) and icons; `/api/**` is not cached. Self-hosted fonts. |
| F4.4 | Sync orchestration | ✅ | `core/sync/sync.service.ts`: init before first render; sync on start, `online` and every 60 s. |

## F5 (C5): Kiosk polish and E2E

| # | Task | Status | Notes |
|---|------|--------|-------|
| F5.1 | Idle reset directive | ✅ | Username, Summary, Email, Leaderboard. |
| F5.2 | Kiosk settings | ✅ | `user-scalable=no`, manifest `fullscreen` + `landscape`, 48 px touch targets, input attributes. |
| F5.3 | Connectivity dot | ✅ | Status bar, no wording. |
| F5.4 | Update prompt (Home only) | ✅ | `core/sync/app-update.service.ts` |
| F5.5 | Playwright E2E | ✅ | `e2e/happy-path`, `e2e/timeout` (dev server + mock), `e2e/offline` (prod build + service worker + `e2e/serve.mjs` fake API that counts submissions). All 3 of the plan's §3.13 scenarios. |
| F5.6 | Real-device testing | ⬜ | Needs the booth tablets. |

---

## Open work (pick these up)

The one up-to-date list of open issues, decisions and ideas is **README.md → "Open issues"** (updated 2026-12-06).
Frontend items there: #1 input security, #2 blocklist false positives, #6 leaderboard card on desktop,
#11 QR code instead of links on shared tablets, #13 mute toggle, #14 font, #15 tab names, #19 finish map zoom, #20 landscape tablets, #21 sprites, #22 real devices.

## F7: Hackathon features (everyone on the ladder, office map, JetBrains Air tips)

| # | Task | Status | Notes |
|---|------|--------|-------|
| F7.1 | Every player on the ladder | ✅ | `LeaderboardRepository.refresh` asks for `PLAYERS_LIMIT` (100) entries; tables still show the top 5. `rivalsFor()` returns everyone. The ladder draws a flag where each player landed, with players within 25 m grouped ("ana_dev +2"), and the HUD shows "↑ refactor_rita in 75 m · you're #4". Home, Leaderboard and Play ladders. |
| F7.2 | Office trip map (Dokle-style) | 🟡 | `shared/office-map` + `game/journey/offices.ts`: meters = game km along Belgrade → Munich → Prague → Berlin → Warsaw → Amsterdam (HQ) → London → Madrid → Paphos → Limassol → Yerevan → Shanghai → Foster City → Marlton → Boston (6000 km = a perfect game). The camera frames you and your next office (or the European part on the leaderboard); players further ahead show as "→ name · km · city" chips. Shown on the summary and the leaderboard page. Map: `public/map/world.svg` (Natural Earth 110m, public domain, Mercator; Americas drawn on a copy to the east so the route crosses the Pacific). **Phones (< 640 px), follow mode:** fixed closer zoom (`PHONE_VIEW_WIDTH` = 120 map units) centred on Kodee, so the map glides under him while he travels; on the play page the map also takes the free height under the question (`play.page.css`). Polish: labels can still touch in very crowded spots; maybe an "✈ reached Munich!" moment on the result card; a map tab. |
| F7.3 | "JetBrains Air suggests" on the result card | ✅ | Contract: optional `answers[].fact` and `questions[].tip` (plan §1.4). Facts live in `contract/tools/facts.mjs` (155/156 answers; the generator fails on a fact for an unknown answer). The card shows the fact (or tip). The "rarer pick" line was removed on 2026-12-05 (user: the tip should only be a fun fact about the answer, never give away rarer answers). `RESOLVED_MS` 4000 → 7000 so there is time to read; tap still skips. |

### F7.4: The trip replaces the ladder (user decision, 2026-12-05)

The game is now about **travelling**, not climbing. Every accepted answer moves Kodee along the office route by that many km.

| What | Where |
|------|-------|
| Side panel on every page is `<app-office-map class="side">` (the global slot is `.page > .side` in `styles.css`) | Play (`follow`, animates over `engine.climbMs()` (= `climbMsFor(km)`, longer trips take longer) with the same easing as the sounds via `climbProgress()`), Home (`follow`, Kodee waits in Belgrade, design controls move him), Username (`follow`), Leaderboard (overview, everyone) |
| Follow-mode HUD: "✈ 357 km · 📍 Prague · next office: Berlin in 143 km · ↑ tabs_not_spaces in 25 km · you're #9" | `office-map.html` |
| Players Kodee passes turn green ✔ at the moment of the overtake ding; offices pop when reached | `office-map.css` |
| Result card: "📍 Kodee reached Warsaw · R&D center" for every office passed by that answer | `question-view` `newOffices` |
| Summary map replays the whole trip (2.5 s) | `summary-view.html` |
| Wording + units: km everywhere on screen ("Start the trip ✈", "Let's go ✈", "Thanks for travelling"). API fields are still `meters`/`distance`. | features/* |

**Ladder:** `shared/ladder/**` is no longer used by any page. Its files are kept on purpose (they were never committed). Delete them once nobody wants the ladder back. Sound cue names (`climb()`, "rung ticks") were left as they are.

## F8: Connected to the real backend (2026-12-05)

| # | Task | Status | Notes |
|---|------|--------|-------|
| F8.1 | Merge `origin/main` (Go server) into `frontend` | ✅ | Contract conflicts resolved: frontend fixtures kept, normalize cases = union. |
| F8.2 | Server follows the client contract | ✅ | Leaderboard `limit` max 100; optional `fact`/`tip` in YAML + API. |
| F8.3 | One content source | ✅ | `build-fixtures.mjs` writes `content/sets/*.yaml` and the fixture in the server's exact JSON (same version hash); backend golden test checks it. |
| F8.4 | Same username rules on both sides | ✅ | Shared blocklist file, normalized matching, `p{Nd}` digits, length in code points. Before: `x²` passed the client, the server refused it, the game became a dead letter. |
| F8.5 | Dev + E2E against the real server | ✅ | `npm run start:api` (proxy, mock off), `npm run e2e:api`, `npm run e2e` script added (it was documented but missing). |
| F8.6 | Docker image builds the client | 🟡 | `backend/Dockerfile` builds `frontend/` and sets `STATIC_DIR`. Not built yet (Docker Desktop was not running). |

## F9: Pixel-art office buildings on the map (2026-12-05, Animation lane)

**Goal (user):** on the trip map, every JetBrains office shows a pixel-art drawing of the **outside of the real building** the office is in, standing on its city.

**Where we left off:** the first version works and is visible on the map. Unit tests pass (107/107). **Nothing is committed yet.** Files:

- `src/app/shared/office-map/buildings.ts` (new): the drawings. One `BuildingSprite` per office key from `game/journey/offices.ts` (`name`, `source`, `rows`). Each row is a string; each character is one pixel whose colour class is in `PIXEL_CLASSES` (`.` = transparent, `K` = outline, `W` = window that lights up). `toSprite()` merges runs of one colour into one SVG path per colour; `SPRITES` is precomputed.
- `src/app/shared/office-map/buildings.spec.ts` (new): every office has a building, rows are equally long, only known pixel letters, run-merging works.
- `office-map.ts`: `offices()` adds `sprite`, `box` and `transform` (building's bottom centre stands on the office point). `SPRITE_PIXEL = 0.45` label units per pixel (≈2.9 CSS px, size stays the same at any zoom). Building boxes are added to `taken` so player labels avoid them.
- `office-map.html`: the old square office marker is replaced by `<g [attr.transform]> <g class="building"> @for layer → <path [class] [attr.d]>`. Two nested groups on purpose: the CSS pop animation sets `transform` and would override the SVG `transform` attribute.
- `office-map.css`: `.px-*` colour classes. Not reached = `filter: saturate(0.7) brightness(0.85)` and dark windows; reached = amber windows (`.office.reached .px-window`) + glow; `office-pop` now scales `.building` from its bottom centre (off under reduced motion).

**How to see it:** `npm start`, open http://localhost:4200. The map is the right-hand panel on Home. The **Design controls** buttons ("Travel +500 km", "Jump to Shanghai", "Reset") move Kodee; windows light up as he reaches each office. Hover a building for its name and address.

| # | Task | Status | Notes |
|---|------|--------|-------|
| F9.1 | A pixel building stands on every office | ✅ | See files above. |
| F9.2 | Draw from the real buildings | 🟡 | 10 sprites are now photo-based; 3 are from written descriptions and Paphos + Yerevan remain approximate (table below). |
| F9.3 | Kodee covers the building he stands on | ✅ | `kodeeAt` flags when `shownKm` is within 12 km of an office; `.kodee.at-office` shifts him beside the facade (56 px desktop, 36 px phone strip). |
| F9.4 | Barcelona office | ⛔ closed | Not on JetBrains' official office list (2026-12-06); all 15 listed offices are on the map. |
| F9.5 | Check the other screens | 🟡 | Checked Home, Play and Leaderboard at 1280×800 and 390×844. Follow HUD fits the phone strip; the European overview's office/player labels collide on Leaderboard and the phone strip. Label spacing still needs polish. |
| F9.6 | E2E | ⬜ | Optional: assert `.office .building` exists in `e2e/`. |
| F9.7 | Commit + push | ⬜ | Only when the user says so. Don't commit `.idea/`. |

### The buildings (user's list, 2026-12-05)

To redraw one: get an exterior photo, edit its rows in `buildings.ts`, set `source: 'photo'`, run `npm test`, look at it in the browser. Keep the palette small; add a colour by adding a letter to `PIXEL_CLASSES` and a `.px-*` rule in `office-map.css`.

| Key | Building | Source now | What's known |
|-----|----------|-----------|--------------|
| amsterdam (HQ) | Terrace Tower, Gelrestraat 16, Zuidas (BIG, 2021) | photo | Dark-framed glass boxes stacked like stairs, trees on each terrace step. [zuidas.nl](https://zuidas.nl/en/project/terrace-tower) |
| munich | MY.O, Christoph-Rapparini-Bogen 23 | photo | Matte green plaster, tall arched windows on top floor, grid of windows, arched arcades at the ground. [heinze.de](https://www.heinze.de) MY.O page |
| prague | Kavčí Hory Office Park, Na Hřebenech II 1718/8 | photo | White blocks (6 + 11 floors), ribbon windows. [sipral.cz](https://www.sipral.cz) |
| warsaw | Hala Koszyki, Koszykowa 61 | photo | 1909 cream market-hall front with a big arched glass window, modern office block behind. |
| fostercity | 989 E Hillsdale Blvd (Parkside Towers) | photo (next door) | White stone office park, curved tower, dark ribbon windows. Photo is of 1001 E Hillsdale: [Commons](https://commons.wikimedia.org/wiki/File:1001_E._Hillsdale_Blvd.jpg) |
| london | 1 Mark Square, Shoreditch (WeWork) | description | 6-storey brick building. [Knight Frank](https://www.knightfrank.co.uk/office-space/space/london-shoreditch-1-mark-square-fos1902042/) |
| madrid | Paseo de la Castellana 43 (WeWork) | description | Granite and glass, ground + 7 floors. [LoopNet](https://loopnet.com/Listing/Paseo-Castellana-43-Madrid/28657958) |
| boston | Watch Factory, 221 Crescent St, Waltham | description | 1870s–1910s brick mill on the Charles River, clock tower. [Wikipedia](https://en.wikipedia.com/wiki/American_Waltham_Watch_Company_Historic_District) |
| belgrade | Belgrade Office Park, Đorđa Stanojevića 12, Novi Beograd | photo | White concrete and green-tinted glass, from [IO Partners](https://www.iopartners.com/rs/nekretnina/belgrade-office-park). |
| berlin | Cuvrystraße 53, Haus F (Cuvry Campus) | photo | Brick wings, tall narrow windows and stepped massing, from [Janinhoff](https://janinhoff.de/en/architecture/commercial/cuvry-campusnew-spree-loft-berlin). Moving later to HAINWERK, Revaler Str. 2 (timber hybrid). |
| paphos | 24 Nicodemou Mylona St | approximate | No reliable exterior photo found. |
| limassol | Avenue 15, Makariou III 181 | photo | Glass-and-concrete tower with vertical facade fins, from [Cyprus Property Gallery](https://cypruspropertygallery.com/rent-en/avenue15-shop4-en). |
| yerevan | Grigor Lusavorich St 9 | approximate | Drawn as orange tuff stone (typical of the street, from a Commons street photo), not checked for no. 9. |
| shanghai | Agile International Plaza, 525 Xizang Zhong Rd | photo | Curved glass tower over a podium, from [Shanghai Architectural Design & Research Institute](https://www.siadr.com/projectdetails/5c3d884fe4d1cc078237ecd2/). |
| marlton | 10 Lake Center Dr | photo | Three-storey beige office with reflective windows, from [LoopNet](https://www.loopnet.com/Listing/10-Lake-Center-Executive-Pky-Marlton-NJ/22431257/). |

Research notes: Yerevan Plaza has street imagery but none verified as the building at no. 9; Paphos search results identify the JetBrains office location but yielded no reliable exterior image. Other photo references above informed the sprite redraws.

## F10: Full-screen map with overlays, Krillion-style (2026-12-05, Screens lane)

On tablet/desktop (≥640 px) the trip map fills the whole page and the content floats over it, like krillion.io (full-screen scene, floating title, big start button; during play the question card at the top and the answer bar at the bottom). Phones (<640 px) keep the map strip on top.

| # | Task | Status | Notes |
|---|------|--------|-------|
| F10.1 | Shared layout | ✅ | `src/styles.css`: `.page > app-office-map.side` is absolutely positioned over the whole page; `.pane` is a transparent overlay with a soft radial dark wash (pointer events only on its children). The map HUD becomes a compact box top-left. `.overlay-card` = dark floating card (name, leaderboard). |
| F10.2 | Home | ✅ | Title + description at the top, Start (large) + Leaderboard + tiers + chips at the bottom (`.hero-top` / `.hero-bottom`, `display: contents` on phones). Dev controls are a folded `<details>` panel bottom-left. |
| F10.3 | Play | ✅ | Question pills + card at the top; timer, answer box and hints pushed to the bottom (`app-timer-bar { margin-top: auto }`). Intro centred; summary, email and thanks are dark cards. The summary keeps its own whole-trip map (`class="tall"`, from main) inside the card, since the background map only follows Kodee. |
| F10.4 | Camera keeps Kodee in the open middle | ✅ | `office-map.ts` camera: follow mode with aspect ≥ 1.2 centres vertically on Kodee. |
| F10.5 | Polish | ⬜ | Office labels and the title can overlap on some positions; check on a real tablet (portrait 768×1024 has aspect < 1.2, so the old framing applies there). |
| F10.6 | Finish screen: whole-world map | 🟡 | `<app-office-map world>`: one full world width (x 1500 → 5100), every office a dot with its name, no buildings. Crowded European names are left out (dot + hover only). Next: a zoomed Europe inset (agreed idea, later). HUD no longer shows "you're #N". |
| F10.7 | Phones get the same full-screen layout | ✅ (partly undone) | Name and leaderboard pages on phones: full-screen map + overlay. **The welcome page and the game on phones went back to the original design** (map strip on top, content below; collapsing map on the finish screen), on request: phone overrides at the end of `home.css` and `play.page.css`. |
| F10.8 | Reading vs answering look (tablet/desktop) | ✅ | Reading: map slightly dimmed + 1 px blur. Answering **and Kodee travelling after an accepted answer**: map clear, dark wash only behind the bottom block (`.page.reading` / `.page.map-clear`, `mapClear()` in `play.page.ts`). |
| F10.9 | Podium leaderboard | ✅ | `shared/leaderboard-table`: top 3 on a podium (2nd · 1st · 3rd, medals, "🎁 The top 3 win a JetBrains prize"), places 4–5 as rows, "⋯ N more players" (`[total]`), your own row below when outside the top 5. Leaderboard page + summary. E2E selectors now `.me`. |
| F10.10 | New km per level (with backend) | ✅ | 100 / 200 / 350 / 500 / 650 / 800 / 1000 (was 10 … 1000). Changed in `backend/internal/game/tiers.go`, `contract/tools/build-fixtures.mjs`, `FALLBACK_TIERS`, plan §0; demo leaderboard rescaled. Unit 109/109, `go test` OK, `npm run e2e` 3/3, `npm run e2e:api` 1/1. Runs saved before the change keep their old km. |
| F10.11 | Phone testing over the LAN | ✅ | `npm run start:api -- --host 0.0.0.0`, open `http://<PC IP>:4200`. Plain http has no `crypto.randomUUID`, so `game/engine/uuid.ts` falls back to `getRandomValues`. No service worker on http (offline mode needs https or localhost). |
| F10.12 | Polish after play-testing | ✅ | Welcome page: levels and feature chips removed. Web camera follows Kodee centred (`WIDE_VIEW_WIDTH`). No other players on the map during the game (finish screen + leaderboard still show them). Finish world map: framed Madrid…Boston, 8:3, wider results card on ≥1024 px, smaller Kodee. Wrong guess: Kodee face-palms (`facepalm`, was `faceplant`). Sounds: bell when answering starts, "next" when the result closes, heartbeat + alarm on the last 5 s. |
| F10.13 | Email before the results page | ✅ | Game end → email screen with a short result (level, km, place today; "You're in the top 3" headline when on the podium) → results page (answers, world map, podium, Instagram/careers, "✔ Thanks" when an email was sent) → "Done · next player". The thanks screen and `THANK_YOU_MS` are gone; `engine.playAgain()` returns Home. Result card shows only the last office reached. Send is the big email button, Skip the small one. |
| F10.14 | Load-test tools | ✅ | `scripts/crowd-test.mjs` (N real browsers play together) and `scripts/crowd-api-test.mjs` (N virtual players). 2026-12-06 on Render: 150 players at once, every game scored correctly, sending a game < 0.1 s. |
| F10.15 | JetBrains question last + flying hint; email for everyone | ✅ | Order: data structures → Git → math constants → Big-O → ML → JetBrains products (finale). In the last `HINT_AT_MS` (10 s) of a question listed in `QUESTION_HINTS` (game.config.ts) a plane tows a "Psst… try JetBrains Air!" banner across the screen (`engine.flyingHint()`, rendered in play.page). Email screen: always "Stay in touch with us" (no top-3-only heading); thanks line "We'll stay in touch". |
| F10.16 | Unique usernames per day (with backend) | ✅ | Name screen: taken today → "…already on today's leaderboard. Try another one, like andrija2." Checks this device's cached board, then `GET /api/v1/usernames/available` (2.5 s timeout; offline or error = allowed). A name this device played today (`PlayerSession.playedHere`, localStorage `jetbrillion.myNames`) may be reused. Leaderboard = one row per name, its best run (server `session.Service.Leaderboard`, client `mergeLeaderboard`, dev mock). Names compared by `usernameKey()` = Go `session.UsernameKey` (NFKD, no accents, lowercase, letters of any script + digits). Plan §1.7a. |
| F10.17 | "Scan to play" QR code | ✅ | `shared/join-qr` draws a QR in the browser (`qrcode`, MIT; no QR website, works offline) for `DeviceSettings.joinLink()`: the setup screen's "QR link", else this page's address if it is public https, else `DEFAULT_JOIN_URL` (Render). Home: "📱 Play on your phone" opens a QR popup (Esc/tap outside closes). `/join`: full-screen version for a TV at the booth. |

## Test log

| Date | Suite | Result |
|------|-------|--------|
| 2026-12-06 | Device key removed (players join from their phones via QR): no `X-Device-Key`, no key field or "key invalid" badge on the setup screen, a 401 is now just a retry; `device-key.interceptor.ts` → `server-url.interceptor.ts`. Backend no longer needs `DEVICE_KEYS` | 108/108 unit (removed the 401 test), prod build OK, backend `go test ./...` OK. E2E not rerun (port 4200 was taken by the phone test server); both e2e specs now expect the sets to load on first launch with no setup |
| 2026-12-05 | After F10 (full-screen map overlay) | 107/107 unit, build OK, `npm run e2e` 3/3 (happy path now checks Kodee on the full-screen map; the summary's small map is hidden on desktop) |
| 2026-12-05 | Office map zoomed far out (finish screen's whole trip, view > 600 map units): no buildings, offices are small dots with the name beside it (first free spot right/left/above/below; Belgrade and the last office reached always named, a name with no free spot is left out, hover shows it); other players are small dots without names; thinner route, smaller Kodee | Unit + prod build OK. Finish map at 390×844: no overlaps (Amsterdam and Prague shown as dots only). Normal-zoom maps keep the buildings. |
| 2026-12-05 | Finish screen: whole-trip map (`class="tall"`, 4:3, frames every office reached, not the next one), tap a question to see every answer + km (furthest first, yours marked), "Stay in touch" cards (Instagram @jetbrains, JetBrains careers; pixel-art icon + Kodee) | Unit + prod build OK. Browser at 390×844, full game: map, an opened question and the cards checked. European offices overlap at this zoom (see F9.5). |
| 2026-12-05 | Finish screen on phones: collapsing map header (`play.page.ts/.css`: starts at 50% of the screen, shrinks 1:1 with scrolling, stays fixed at 150 px) | Unit + prod build OK. Browser at 390×844, full game: scroll 0 / 150 / 700 px checked. Wider screens unchanged. |
| 2026-12-05 | Travel time grows with distance (`climbMsFor`, was a fixed 1200 ms: JetBrillion flew 100× faster than Student) | 109/109 unit (+ `game.config.spec.ts`; engine spec checks `climbMs` and `phaseTotalMs`), prod build OK. Browser at 390×844: Student → card after 1.3 s, JetBrillion → 4.3 s. E2E not rerun. |
| 2026-12-05 | Phone map zoom + follow camera | 107/107 unit. Played 3 questions at 390×844 against the real server: Kodee stays centred, map pans during travel, buildings readable. Desktop/tablet camera unchanged. |
| 2026-12-05 | After F9.3 + F9.2 photo redraws | 107/107 unit tests passed. Manually checked Home, Play and Leaderboard at 1280×800 and 390×844; found label collisions on the European overview. |
| 2026-12-05 | `npm test` (unit), after F9 buildings | 12 files, 107 tests passed |
| 2026-12-05 | `npm test` (unit) | 8 files, 59 tests passed |
| 2026-12-05 | `ng build` (prod) | OK, 97 kB initial transfer, no fixture content in the bundle |
| 2026-12-05 | `npm run e2e` (Chromium, 1280×800) | 3/3 passed: happy path (50 s), wrong guesses + timeout (33 s), offline game → submitted exactly once when back online (60 s) |
| 2026-12-05 | After F6.1 (sound): unit + prod build + dev E2E | 59/59 unit, build OK (98 kB), happy path + timeout passed |
| 2026-12-05 | After F6.2 (climb audio + rival flags) | 69/69 unit, build OK (99.8 kB), happy path + timeout passed; flag positions measured against Kodee in the browser |
| 2026-12-05 | Answer box auto-focus fix | Before: the input never got focus when answering opened (focus() ran before `disabled` was removed). Now `afterRenderEffect`, plus typing anywhere jumps into the box. E2E types with the keyboard only (no `fill()`), and checks the name, answer and email fields are focused. It failed with the old code and passes now. 69/69 unit, build OK |
| 2026-12-05 | After F7.4 (trip replaces the ladder) | 75/75 unit (+ `climbProgress` inverse test), build OK (104 kB), E2E 3/3. Happy path checks the side map HUD ("1485 km", "London", "refactor_rita in 75 km"), ticked-off players and the summary replay; the timeout test checks Kodee's states on the map |
| 2026-12-05 | After F7 (ladder players, office map, Air tips) | 74/74 unit (+ `offices.spec.ts`), build OK (105 kB; map SVG 39 kB, prefetched by the service worker), E2E 3/3 (dev + prod offline). Happy path now checks 7 flags / 6 passed, "refactor_rita in 75 m", the Air box on every card and "1485 km from Belgrade" |
| 2026-12-05 | After F8 (real backend) | 90/90 unit, build OK (104 kB), `npm run e2e` dev 2/2, `npm run e2e:api` 1/1 (setup → full game with the Air box on every card → email → server scores 300 km and lists it). Backend: `go vet` + `go test ./...` all OK |
| 2026-12-05 | After the official Kodee redraw (F3.2) | 69/69 unit, build OK (100.5 kB), happy path + timeout passed; all 7 states screenshotted and compared with the official art |

## F6: Audio feedback

| # | Task | Status | Notes |
|---|------|--------|-------|
| F6.1 | Sound effects and user control | ✅ | Added `core/audio/sound-effects.service.ts`: synthesized Web Audio cues for wrong guesses (descending wobble), accepted answers (success chime + rising climb motif), timeouts (falling tone) and completed games (short fanfare). Added a global accessible SOUND ON/OFF header control, persisted in localStorage; sound unlocks on player interaction and mute stops active tones. Wired guess/timeout cues in `features/play/question-view` and the finish cue in `features/play/summary-view`. Uses no audio files or new dependency. |
| F6.2 | Krillion-style climb audio + rival flags | ✅ | **Louder** (~4×, master gain → compressor so stacked notes don't clip). **Start sounds:** blip on Home "Start", launch whoosh on "Let's climb". **Climb:** rising rung ticks during the travel time `climbMsFor(km)` (3 for Student … 16 for JetBrillion), timed to the ladder easing (`CLIMB_EASING` in `game.config.ts`, shared by CSS and audio). **Overtakes:** a ding-ding for every player on today's board Kodee passes (`game/scoring/overtakes.ts`), and those players are flags on the ladder (`<app-ladder [rivals]>`) that turn green at the moment he passes them. **Tier fanfares:** a different one per tier (blip → arpeggios → chords → brass call → full run + shimmer for JetBrillion), played when the result card appears. Tests: `overtakes.spec.ts`, `sound-effects.service.spec.ts` (fake AudioContext), E2E checks 3 of 4 flags passed. |
