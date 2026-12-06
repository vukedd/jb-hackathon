# JetBrains Air session logs

Logs of the JetBrains Air sessions used to build JetBrillion, exported from the IDE
(Agent Sessions → right-click → Copy Session Info → Session Log). Each `.airsession` file is a ZIP
with `manifest.json` (title, project), `events.jsonl` (the whole session) and `diagnostics/`.

| File | Session |
|------|---------|
| `Continue_F9_office_m_20261206-044705.airsession` | Continue F9: office map animation |
| `Sound_effects_for_An_20261206-044732.airsession` | Sound effects for the Angular game |
| `my_college_pushed_so_20261206-044716.airsession` | Pull a teammate's backend changes from GitHub and connect them with the frontend |
| `Chromium_overview_20261206-044737.airsession` | Chromium overview |

To read one: unzip it (rename to `.zip` if needed) and open `events.jsonl`.
