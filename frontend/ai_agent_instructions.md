# AI Agent Instructions for "JetBrillion" (Angular Development)

You are an expert in TypeScript, modern Angular, and performant web application design. Follow these directives strictly while building the **JetBrillion** hackathon frontend application.

## 1. Official Angular Best Practices

### Modern Angular Standards & Conventions

* **Standalone Components:** Always use standalone components. Do NOT set `standalone: true` inside decorators (it is default).

* **Default Change Detection:** Do NOT explicitly write `changeDetection: ChangeDetectionStrategy.OnPush` (it is default).

* **Signals State Management:** Use signals (`signal()`, `computed()`, `linkedSignal()`) for local and global state.

  * Do NOT use `.mutate()`. Always use `.set()` or `.update()`.

  * Use `computed()` for derived state (e.g., current rank index, Kodee animation state).

* **Inputs & Outputs:** Use `input()`, `output()`, and `model()` signal functions instead of `@Input()` and `@Output()` decorators.

* **Dependency Injection:** Use the `inject()` function instead of constructor injection.

* **Host Bindings:** Do NOT use `@HostBinding` or `@HostListener`. Define host properties inside the `host` object of `@Component` or `@Directive`.

* **Templates & Control Flow:**

  * Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`.

  * Do NOT use `ngClass` or `ngStyle`. Use standard class (`[class.active]="..."`) and style bindings (`[style.transform]="..."`) instead.

  * Do NOT import `CommonModule`. Import only the necessary pipes/directives used in templates.

## 2. JetBrillion Application Context & UX Metaphor

* **Concept:** A rapid 2–3 minute trivia game for CS students climbing the developer career ladder into **JetBrains Air**, guided by **Kodee** (JetBrains' mascot).

* **UI Metaphor & Theme:** Dark JetBrains IDE layout.

  * Backgrounds: `#1E1F22` (main), `#2B2D30` (panels), `#393B40` (borders).

  * Accents: Orange (`#FC801D`), Purple (`#7F52FF`), Yellow (`#FDB60D`), Cyan (`#00E5FF`).

  * Fonts: `JetBrains Mono` for code/IDE UI, `Silkscreen` for pixel/game titles.

* **Career Ladder Ranks (6 Tiers):**

  1. `Student` (Bottom / Localhost)

  2. `L1 - Intern`

  3. `L2 - Junior`

  4. `L3 - Medior`

  5. `L4 - Senior`

  6. `L5 - Staff Principal` (In the Air)

## 3. Frontend Architecture & Animation Directives

### A. UI Layout & Responsiveness

1. Structure the UI into a single IDE window with a simulated editor container, top window tabs (`Welcome.kt`, `Game.kt`), and a bottom status bar.

2. **Desktop View (≥ 640px):**

   * **Left Pane:** Menu / Game controller / Prompts / IDE Editor screen.

   * **Right Pane:** Vertical Terraria-style pixel biome ladder with Kodee climbing alongside.

3. **Mobile View (< 640px):**

   * Adapt the vertical ladder to a compact horizontal top/bottom bar preserving Kodee's position indicator.

### B. Kodee Mascot & CSS Animation Engine

* Mascot rendering: Render `src/assets/kodee.svg` (solid `#7F52FF` body, cat ears, black visor, large expressive eyes).

* State Machine: Define a strongly typed state `'idle' | 'climbing' | 'cheering' | 'panic'`.

* Animation Specs (Use pure CSS `@keyframes` and GPU-accelerated `transform` / `opacity`):

  * `'idle'`: Subtle vertical breathing/bobbing (`translateY`).

  * `'climbing'`: Smooth upward translation between ladder rungs with arm/leg step rotations.

  * `'cheering'`: Celebratory bounce and slight scale pulse on high-score or rare answers.

  * `'panic'`: Fast horizontal jitter/shake when the round timer drops below 5 seconds.

### C. Game State & Offline-First Resiliency

* Run game loop (7 rounds + Bug Boss finale) entirely client-side driven by Angular Signals.

* Maintain a 25-second countdown timer signal per prompt.

* Incorporate basic Levenshtein / string normalization for instant offline answer verification.

## 4. Development & Testing Triggers

Include a hidden/dev overlay or demo control bar to test transitions independent of backend APIs:

* Buttons to force rank state changes (`0` through `5`).

* Buttons to switch Kodee animation states directly (`idle`, `climbing`, `cheering`, `panic`).

* One-click instant session reset (`Next Player`).