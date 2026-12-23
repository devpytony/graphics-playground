# Design: Rasterization Experiment

## Context

Graphics Playground is a static React 19 + TypeScript + Vite SPA styled with a shared monospace dark-theme token system (`src/styles/tokens.css`). Its existing `Mathematical Curves` module (`src/modules/curves/`) establishes the core architectural pattern: pure mathematical modules with Vitest suites, DPR-aware Canvas 2D rendering in `y-up` coordinates, a workbench layout (`workbench-grid` stacking below `49rem`), KaTeX-rendered `Mathematical Insight`, shareable validated URLs, fullscreen artwork fallback (`<dialog>`), and Playwright E2E coverage across desktop, `320px` touch, keyboard focus, and `prefers-reduced-motion`.

See [proposal.md](proposal.md) for motivation and scope, and the capability specs in [specs/experiment-discovery/spec.md](specs/experiment-discovery/spec.md) and [specs/rasterization-lab/spec.md](specs/rasterization-lab/spec.md) for behavioral contracts.

## Goals / Non-Goals

**Goals:**
- Introduce an isolated `src/modules/rasterization/` module with pure, framework-free algorithm and validation engines so every mathematical decision is unit-testable in Vitest and deterministic across desktop and mobile browsers.
- Deliver both sub-experiments (`Line Drawing` and `Line Clipping`) plus multi-module discovery (`/experiments`, Home `Live experiment` showcases, and `Gallery` curated presets) without regressing existing `Mathematical Curves`, `Gallery`, or `Wallpaper Studio` features.
- Keep desktop ergonomics consistent with `CurvePage` while optimizing mobile (`320px–390px`) so the grid canvas and the active step explanation remain visible together without scrolling.
- Zero new runtime npm dependencies (reuse existing React, React Router, KaTeX, and Canvas 2D).

**Non-Goals:**
- Refactoring `src/modules/curves/` internals or changing its `?config=` Base64 URL codec.
- Adding Wallpaper Studio export or localStorage preset saving for Rasterization.
- Adding DDA comparison, anti-aliasing (Xiaolin Wu), circle/fill rasterization, 3D, fractals, or WebGL.

## Decisions

### 1. Multi-module Routing and Showcase Architecture

- **Routes:**
  - `/experiments` — `ExperimentsPage`, the single experiments page. It groups every experiment into sections in one panel: `Mathematical Curves` (`id="curves"`: `Epicycloid`, `Epitrochoid` with live curve previews), `Rasterization` (`id="rasterization"`: `Line Drawing`, `Line Clipping` with `RasterPreviewCanvas` previews), and non-interactive `Coming next` cards shared with the Home `ExperimentCatalog`.
  - Top navigation `Experiments` link points to `/experiments` and marks active when `pathname` is `/experiments`, starts with `/curves`, or starts with `/rasterization`.
  - `/curves` and `/rasterization` — `<Navigate replace>` redirects to `/experiments#curves` and `/experiments#rasterization`, so old links keep working without separate family list pages. The App scroll effect scrolls to the element named by `location.hash` when it exists, and otherwise keeps resetting to the top on non-`POP` navigation.
  - `/rasterization/line-drawing` and `/rasterization/line-clipping` — lazy-loaded workbench pages mirroring `CurvePage`, with an internal workbench switcher (`Line Drawing | Line Clipping`).
  - Existing `/curves/epicycloid`, `/curves/epitrochoid`, `/gallery`, `/about` remain intact; `AboutPage` CTA updates to `/experiments`; Home catalog cards link to the `/experiments` sections.
- **Home `Live experiment` rotation:**
  - Keep `curatedPresets[0]` (`Aurora`) at index `0` so existing deep-link and reduced-motion expectations remain intact.
  - Featured showcase list becomes a tagged union of curve items and rasterization items: `[Aurora, String Art, Golden Orbit, Trapezoid Clip, Sakura, Prism]`.
  - Add a `Next preview` button next to `Pause preview` / `Play preview` so visitors and reduced-motion users can step directly to Rasterization showcases without waiting for auto-rotation.
  - Rasterization showcase items animate using the shared `StepPlaybackController` (segment-by-segment for `String Art`, edge-by-edge for `Trapezoid Clip`) and display 4 domain-specific `<dl className="live-settings">` rows.
- **Gallery `Curated presets`:**
  - Keep all 12 curated curve presets and append 2 curated Rasterization cards (`String Art` → Line Drawing, `Trapezoid Clip` → Line Clipping), rendered through the same `IntersectionObserver`-gated thumbnail wrapper using `RasterPreviewCanvas`.
- **Alternative considered:** Keeping `Experiments` pointed at `/curves` and adding a dropdown menu. Rejected because dropdowns degrade keyboard and `320px` touch ergonomics and do not scale cleanly to future modules.
- **Alternative considered:** Separate family list pages (`/curves`, `/rasterization`) behind an `/experiments` family index. Rejected after review because the extra hop hid the actual experiments; one sectioned page shows everything at once, and hash redirects keep old family links working.

### 2. Unified `y-up` Cell-Centered Coordinate System

- Both Line Drawing and Line Clipping use `y-up` mathematical coordinates on an `N × N` grid where integer cell indices span `0..N - 1`, `(0, 0)` is bottom-left, and integer coordinate `(x, y)` corresponds to the **center** of cell `(x, y)` at continuous canvas-grid position `(x + 0.5, y + 0.5)` within `[0, N] × [0, N]`.
- **Rationale:**
  - Matches `Mathematical Curves` (`y-up`), so `(2, 2) → (15, 7)` and `The Steep Climb` visually ascend while `Going Down` descends.
  - Aligns Line Drawing and Line Clipping cleanly without half-pixel drift: a clipped segment ending at `(8.00, 15.33)` maps directly onto cell center `(8.5, 15.83)`, and rounding `(8, 15)` for `Show Rasterization` centers cleanly on column `8`.
- **Resolution scaling (Line Drawing):** Changing resolution `N_old → N_new` (`N ∈ {16, 32, 64, 128, 256}`) remaps each coordinate via `clamp(Math.round(((c + 0.5) / N_old) * N_new - 0.5), 0, N_new - 1)`.
- **Adaptive grid/label cadence:**
  - `N = 16`: every cell line, axis labels every `1` (or `2` on `< 360px` canvas width).
  - `N = 32`: every cell line, axis labels every `4`.
  - `N = 64`: subtle cell lines (`alpha 0.25`) + major lines every `8`, axis labels every `8`.
  - `N = 128`: major lines every `8`, axis labels every `16`.
  - `N = 256`: major lines every `16`, axis labels every `32`.
- **Alternative considered:** Screen-space `y-down` (`(0, 0)` top-left). Rejected because it contradicts `Curves` and makes rising slope presets visually go downward.

### 3. Integer Bresenham Engine and Multi-Line Art

- **Algorithm (`traceBresenham(a, b)`):**
  - Strictly integer arithmetic traversing from `A` to `B` with inclusive endpoints (`dMajor + 1` steps):
    - `dx = Math.abs(b.x - a.x)`, `dy = Math.abs(b.y - a.y)`
    - `sx = Math.sign(b.x - a.x)`, `sy = Math.sign(b.y - a.y)`
    - `xMajor = dx >= dy`, `dMajor = Math.max(dx, dy)`, `dMinor = Math.min(dx, dy)`
    - `d0 = 2 * dMinor - dMajor`, `incStraight = 2 * dMinor`, `incDiagonal = 2 * (dMinor - dMajor)`
    - At each transition from step `k` to `k + 1`: if `d < 0`, step straight along the major axis and `d += incStraight`; else (`d >= 0`), step diagonally along both axes and `d += incDiagonal`.
  - **Tie-breaking rule:** `d === 0` selects the diagonal neighbor in the traversal direction `A → B` (`d >= 0`). Documented explicitly in `Mathematical Insight` (reversing `A` and `B` on an exact half-way tie can pick the symmetric neighbor).
  - **Predict-before-step frame model:**
    - Step `0` plots `A`, reports `Δx`, `Δy`, `d0`, and highlights the two neutral next-step candidate cells for `P1` (or one target if axis-aligned, or none if `A = B`).
    - Step `k` (`1 <= k <= dMajor`) plots `Pk`, explains the decision using `dBefore` (`d < 0` vs `d >= 0`), shows the updated `dAfter`, and highlights neutral next-step candidates for `P_{k+1}` (empty at final step `k = dMajor`).
    - Verified control cases:
      - `(2, 2) → (15, 7)`: `Δx = 13, Δy = 5, d0 = -3`; Step 1 `(3, 2)` (`d = -3 < 0`, new `d = +7`); Step 2 `(4, 3)` (`d = +7 >= 0`, new `d = -9`); Step 3 `(5, 3)` (`d = -9 < 0`, new `d = +1`); 14 inclusive pixels.
      - `(2, 4) → (15, 4)` vs `(2, 4) → (15, 5)`: `x = 2..8` stay at `y = 4` (7 pixels), `x = 9..15` shift to `y = 5` (7 pixels) — exactly 7 of 14 positions change.
- **Multi-Line Art (`generateStringArt`, `generateRadialLines`):**
  - Uses the exact same `traceBresenham` function per segment (no separate drawing math).
  - `String Art`:
    - `four-quadrant` layout (default): center `c = Math.floor(N / 2)`, span `s = Math.floor(N * 0.44)`, `linesPerAxis ∈ [6, 24]` (default `12` → 48 segments). In each quadrant `(qx, qy) ∈ {+1, -1}²`, connect vertical tick `k` to horizontal tick `linesPerAxis - k + 1` for `k = 1..linesPerAxis`.
    - `corner` layout: two perpendicular axes meeting near `(margin, margin)`, connecting vertical tick `k` to horizontal tick `linesPerAxis - k + 1`.
  - `Radial Lines`: `rays ∈ [8, 32]` (step 4, default `16`), center `(Math.floor(N / 2), Math.floor(N / 2))`, radius `Math.floor(N * 0.44)`, endpoint `i` at `(round(cx + r * cos(2πi/rays)), round(cy + r * sin(2πi/rays)))`.
  - Palettes: `accent` (`#85cefa`), `blue-amber` (sRGB gradient `#58a8ef` → `#ffc284`), `spectrum` (high-contrast dark-surface hue ramp).
  - Playback unit: 1 segment per step (`0` = empty grid / axes, `1..totalSegments` = segments drawn sequentially).

### 4. Dual-Algorithm Line Clipping Engine and Convexity Guard

- **Grid & precision:** Selectable grid `N ∈ {16, 32, 64}` (default `32`). Endpoints `A`, `B` and window bounds/vertices are bounded integers in `[0, N - 1]`. All clipping intersections compute in IEEE 754 `number` (`Float64`) with `EPS = 1e-9`.
- **Rectangle mode — Cohen–Sutherland (`traceCohenSutherland`):**
  - Bitmask constants: `TOP = 0b1000`, `BOTTOM = 0b0100`, `RIGHT = 0b0010`, `LEFT = 0b0001` (`TBRL`).
  - Inclusive bounds: `x < xMin → LEFT`, `x > xMax → RIGHT`, `y < yMin → BOTTOM`, `y > yMax → TOP`.
  - Iteration loop (bounded to max 8 iterations):
    - Step 0 evaluates initial `codeA`, `codeB`.
    - If `(codeA | codeB) === 0` → `Accepted`.
    - If `(codeA & codeB) !== 0` → `Rejected`.
    - Otherwise pick `A` if `codeA !== 0` else `B`; clip against highest-priority bit (`TOP → BOTTOM → RIGHT → LEFT`), record the exact boundary intersection point, update the endpoint and its outcode, and continue.
- **Freeform mode — Cyrus–Beck (`traceCyrusBeck`):**
  - Strictly convex CCW quadrilateral `[V0, V1, V2, V3]`.
  - Edge `i` vector `E_i = V_{(i+1)%4} - V_i = (ex, ey)`; inward normal `N_i = (-ey, ex)`.
  - Degenerate `A = B`: accepted iff `N_i · (A - V_i) >= -EPS` for all 4 edges.
  - Non-degenerate `P(t) = A + t · D` (`D = B - A`, `tEnter = 0`, `tLeave = 1`):
    - Step 0 shows initial segment and polygon (`[0.00, 1.00]`).
    - For each edge `i = 0..3`: compute `num = N_i · (A - V_i)` and `denom = N_i · D`.
      - `|denom| <= EPS`: parallel. If `num < -EPS`, early reject (`Parallel outside edge E_i`). Otherwise no restriction.
      - `denom > EPS`: entering (`PE`), `tHit = -num / denom`, `tEnter = Math.max(tEnter, tHit)`.
      - `denom < -EPS`: leaving (`PL`), `tHit = -num / denom`, `tLeave = Math.min(tLeave, tHit)`.
      - If `tEnter - tLeave > EPS`, early reject (`Entry passes exit`).
    - Final step emits `P0 = P(tEnter)`, `P1 = P(tLeave)`:
      - `|tEnter - tLeave| <= EPS` → status `point` (single-point boundary touch).
      - `tEnter <= EPS && 1 - tLeave <= EPS` → status `accepted`.
      - Otherwise → status `clipped`.
- **Convexity enforcement (`polygon.ts`):**
  - A quadrilateral `[V0, V1, V2, V3]` is valid iff:
    1. Every vertex is an integer inside `[0, N - 1]`.
    2. All 4 edge lengths `>= 2`.
    3. All 4 consecutive CCW cross products `(V_{i+1} - V_i) × (V_{i+2} - V_{i+1}) > 0` (eliminates concavity, self-intersection, collinear collapse, and winding inversion).
    4. Signed area `>= 4`.
  - On pointer drag to an invalid target cell: search along the discrete Bresenham/linear segment from last valid vertex toward pointer for the farthest valid integer cell (if any), keep the polygon valid at that cell (or previous cell), and render a subtle dashed ghost vertex + polygon outline at the blocked cursor cell with a live status notice (`Window must remain convex`).
- **Mode transitions:**
  - `Rectangle → Freeform`: map `[xMin, xMax] × [yMin, yMax]` to `[(xMin, yMin), (xMax, yMin), (xMax, yMax), (xMin, yMax)]` (CCW).
  - `Freeform → Rectangle`: compute axis-aligned bounding box `[minX, maxX] × [minY, maxY]` preserving `A` and `B`, with a brief live status note.
  - `Reset window`: restores the default centered rectangle `[8, 24] × [8, 24]` (scaled proportionally for `N = 16` or `64`).
- **Show Rasterization overlay:**
  - When the clipped result is visible (`accepted`, `clipped`, or `point`), compute discrete endpoints `round(P0)` and `round(P1)` clamped to `[0, N - 1]`, rasterize via `traceBresenham`, and render filled pixel cells beneath the continuous geometric segment and exact intersection diamond markers so the distinction between continuous intersections and discrete pixel selection is unmistakable.

### 5. Shared Step Playback Controller and State Transitions

- Create a discrete `StepPlaybackController` (`src/modules/rasterization/playback/stepController.ts`) decoupled from React and `SamplingPlan`, supporting:
  - States: `'paused' | 'running' | 'completed'`.
  - Methods: `restart()` (jumps to step `0`, phase `'paused'`), `prev()`, `next()`, `play()` (if `'completed'`, jumps to step `0` and runs), `pause()`, `finish()` (jumps to `maxStep`, phase `'completed'`), `seek(step)`, `setSpeed(multiplier)`, `setHidden(hidden)`.
  - Base step rates (`1×`): `2.5 steps/s` for Single Line, `10 segments/s` for Multi-Line Art, `0.9 steps/s` for Line Clipping; multipliers `[0.25, 0.5, 1, 2, 4]`.
- **Lifecycle rules:**
  - Mount without URL `step`: initialized at `maxStep` (`'completed'`).
  - Mount with valid URL `step` (`0 <= step < maxStep`): initialized at `step` (`'paused'`).
  - Geometry edit (drag or numeric commit of `A`, `B`, rectangle, polygon, resolution, or preset): re-traces algorithm and settles immediately at `maxStep` (`'completed'`).
  - Visual-only change (layer toggle, palette, speed, viewport resize): preserves `step` and `phase`.

### 6. Human-Readable Query-Parameter Share Codec

- Canonical relative URLs capped at `1,800` characters (`MAX_SHARED_URL_LENGTH`):
  - **Line Drawing (`/rasterization/line-drawing`):**
    - Single line: `?grid=16&a=2,2&b=15,7` (default `mode=line` omitted; optional `gridLines=0`, `coords=0`, `ideal=0`, `pixels=0`, `step=<k>`).
    - String Art: `?mode=string-art&grid=64&layout=four-quadrant&lines=12&palette=blue-amber` (optional `gridLines=0`, `coords=0`, `step=<k>`).
    - Radial Lines: `?mode=radial&grid=64&rays=16&palette=spectrum` (optional `gridLines=0`, `coords=0`, `step=<k>`).
  - **Line Clipping (`/rasterization/line-clipping`):**
    - Rectangle: `?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,24` (optional `codes=1`, `rast=1`, `gridLines=0`, `coords=0`, `step=<k>`).
    - Freeform: `?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,21,25,11,25` (optional `rast=1`, `gridLines=0`, `coords=0`, `step=<k>`).
- **Inclusion rule for `step`:** `Share URL` includes `step=<k>` automatically only when `phase !== 'completed'` and `0 <= step < maxStep`; omitted when completed so finished presets stay clean.
- **Validation:** Strict parsing of integers, allowed enums, coordinate bounds, rectangle minimum size, strict CCW convexity for `poly`, duplicate-key rejection, and URL length limit. Any failure returns `{ ok: false, error }` and displays `.share-error` (`role="alert"`) while rendering the default preset.

### 7. Curated Presets Catalog

#### Line Drawing — Single Line (all on `16 × 16`)
| Preset | Endpoints `A → B` | Pedagogical focus |
| --- | --- | --- |
| The Staircase *(default)* | `(2, 2) → (15, 7)` | Shallow slope, alternating straight/diagonal steps (`d = -3, +7, -9, +1`) |
| The Perfect Line | `(2, 4) → (15, 4)` | Pure horizontal, `Δy = 0`, zero vertical error |
| One Pixel Difference | `(2, 4) → (15, 5)` | Moving `B` by 1 pixel changes 7 of 14 pixels |
| The Perfect Diagonal | `(2, 2) → (13, 13)` | Exact 45° diagonal, `Δx = Δy`, `d` always `>= 0` |
| The Steep Climb | `(5, 1) → (10, 14)` | Steep slope (`Δy > Δx`), Y as major axis |
| Going Down | `(2, 13) → (14, 4)` | Negative slope (`sy = -1`) |
| Backwards | `(14, 11) → (2, 4)` | Right-to-left traversal (`sx = -1, sy = -1`) |
| A Single Point | `(8, 8) → (8, 8)` | Degenerate 1-pixel case (`Δx = Δy = 0`) |

#### Line Drawing — Multi-Line Art
| Preset | Configuration |
| --- | --- |
| String Art *(Home + Gallery)* | `grid=64`, `layout=four-quadrant`, `lines=12` (48 lines), `palette=blue-amber` |
| String Art (Corner) | `grid=32`, `layout=corner`, `lines=10`, `palette=accent` |
| Radial Lines | `grid=64`, `rays=16`, `palette=spectrum` |

#### Line Clipping (all on `32 × 32`)
| Mode | Preset | Geometry |
| --- | --- | --- |
| Rectangle | Clipped — Both Outside *(default)* | `rect=(8,8,24,24)`, `A=(3,10)`, `B=(29,23)` |
| Rectangle | Inside (Accepted) | `rect=(8,8,24,24)`, `A=(11,12)`, `B=(21,20)` |
| Rectangle | Outside (Rejected) | `rect=(8,8,24,24)`, `A=(3,27)`, `B=(27,29)` |
| Rectangle | One Endpoint Outside | `rect=(8,8,24,24)`, `A=(14,15)`, `B=(29,24)` |
| Rectangle | Both Outside — Misses Window | `rect=(8,8,24,24)`, `A=(3,20)`, `B=(12,29)` (`codeA=0001`, `codeB=1000`, rejects after clip to `(8, 25)`) |
| Freeform | Trapezoid *(Home + Gallery)* | `poly=[(7,7),(25,7),(21,25),(11,25)]`, `A=(3,13)`, `B=(29,21)` |
| Freeform | Rectangle | `poly=[(8,8),(24,8),(24,24),(8,24)]`, `A=(3,10)`, `B=(29,23)` |
| Freeform | Parallelogram | `poly=[(6,8),(21,8),(26,24),(11,24)]`, `A=(3,20)`, `B=(29,12)` |
| Freeform | Diamond | `poly=[(16,5),(27,16),(16,27),(5,16)]`, `A=(4,10)`, `B=(28,22)` |
| Freeform | Custom Quadrilateral | `poly=[(7,8),(25,6),(23,23),(10,26)]`, `A=(3,18)`, `B=(29,14)` |

### 8. Visual Language, Color Mapping, and Responsive Layout

All canvas colors derive from `src/styles/tokens.css` and pair color with shape/dash differences:
- Canvas background: `--canvas` (`#152635`); exterior dimmed mask in Clipping: `rgba(12, 18, 26, 0.58)`.
- Grid hairlines: `rgba(64, 82, 103, 0.48)`; major ticks/labels: `--muted` (`#a4b5c8`).
- Rasterized plotted pixels: `--brand-blue` (`#58a8ef`) with subtle 1–2px inset gap; current pixel: `--accent-hover` (`#b0e1fc`) with crisp `--text` (`#e9edf2`) inner outline.
- Next-step candidates (Line Drawing paused): dashed borders in `--violet` (`#d7bcff`) with small coordinate/direction cues.
- Ideal mathematical line (Line Drawing) & visible clipped segment (Line Clipping): `--brand-orange` (`#ffc284`).
- Original clipped-away segment: dashed `--muted` (`#a4b5c8`) or `--danger` (`#ffa4a4`) when rejected.
- Clipping window contour & draggable handles: `--accent` (`#85cefa`); active half-plane edge & inward normal in Cyrus–Beck stepping: `--violet` (`#d7bcff`); exact geometric intersections: white-filled `--brand-orange`-stroked diamonds.

**Layout hierarchy (`workbench-main`):**
1. Square interactive canvas (`RasterStage`, capped at `min(calc(100vw - 2.5rem), 45svh)` on `<= 49rem` viewports so it never pushes the explanation off-screen).
2. Compact `StepInspector` card immediately beneath the canvas (step pill + metric badges + 1–2 line live explanation).
3. `StepTransport` bar (`Restart`, `Prev`, `Play/Pause`, `Next`, `Finish`, timeline slider, speed selector).
- Right column (`workbench-controls`): Parameters (mode, grid size, coordinate inputs, layer toggles) → `Presets` disclosure → `Share` disclosure.
- Full-width bottom disclosure: `Mathematical Insight` (KaTeX equations + current values + Wikipedia reference links with `newTab`).
- Pointer interactions: `touch-action: none` scoped strictly to the interactive `<canvas>` element; generous `>= 22px` hit radius (`>= 44px` touch diameter) for endpoint/vertex handles and interior polygon hit-testing for dragging the whole window.

### 9. Proposed Visual References

The following vector mockups illustrate the planned layout, visual tokens, states, and responsive composition (**proposed design references — not live application screenshots**):
- [Line Drawing desktop (paused prediction state)](references/line-drawing-desktop.svg)
- [Line Clipping desktop — Rectangle / Cohen–Sutherland](references/line-clipping-rectangle-desktop.svg)
- [Line Clipping desktop — Freeform / Cyrus–Beck trapezoid with rasterization overlay](references/line-clipping-freeform-desktop.svg)
- [Line Drawing desktop — Multi-Line Art (String Art)](references/string-art-desktop.svg)
- [Mobile 390px layout — simultaneous grid and step explanation](references/rasterization-mobile-390.svg)

## Risks / Trade-offs

- **Updating top-nav `Experiments` target from `/curves` to `/experiments`** → Existing `tests/e2e/shell.spec.ts` asserts `Experiments` opens `/curves`. Update `shell.spec.ts` explicitly in the same task group as the routing change while keeping dedicated direct-route checks for `/curves/epicycloid` and `/curves/epitrochoid` and redirect checks for `/curves` and `/rasterization`.
- **Touch scrolling vs. canvas handle dragging on mobile** → Applying `touch-action: none` to the interactive canvas prevents browser gesture hijacking during drag; capping mobile canvas height to `<= 45svh` preserves ample scrollable surface above and below the canvas.
- **High-resolution grid legibility (`128 × 128`, `256 × 256`)** → Drawing per-cell hairlines at `256 × 256` on a `360px` canvas washes out pixels. Mitigated by adaptive major-grid intervals and sparse axis ticks at `>= 128`.
- **Floating-point edge jitter at polygon vertices in Cyrus–Beck** → Exact corner touches can flicker between accept and reject without tolerance. Mitigated with consistent `EPS = 1e-9` across parallel checks, `tEnter <= tLeave + EPS`, and dedicated unit tests for boundary/corner cases.
- **Home `Live experiment` showcase regression risk** → `tests/e2e/presets.spec.ts` asserts `/` initially links to `curatedPresets[0]` (`Aurora`) under reduced motion. Mitigated by pinning `Aurora` at index `0` and adding a `Next preview` control to reach Rasterization showcases deterministically.

## Module File Layout

```text
src/
├── app/App.tsx                                  # Add /experiments and /rasterization/* routes, family redirects; update Experiments nav
├── components/ExperimentCatalog.tsx             # Home catalog: Rasterization -> Available, 3D Playground -> Coming next
├── pages/
│   ├── AboutPage.tsx                            # CTA -> /experiments
│   ├── ExperimentsPage.tsx                      # Single sectioned experiments page (replaces CurvesPage)
│   ├── GalleryPage.tsx                          # Append 2 curated Rasterization cards
│   ├── HomePage.tsx                             # Multi-module Live experiment rotation + Next preview
│   ├── LineDrawingPage.tsx                      # New Line Drawing workbench
│   └── LineClippingPage.tsx                     # New Line Clipping workbench
└── modules/rasterization/
    ├── types.ts
    ├── presets.ts (+ presets.test.ts)
    ├── sharing.ts (+ sharing.test.ts)
    ├── algorithms/
    │   ├── bresenham.ts (+ bresenham.test.ts)
    │   ├── multiLine.ts (+ multiLine.test.ts)
    │   ├── cohenSutherland.ts (+ cohenSutherland.test.ts)
    │   ├── cyrusBeck.ts (+ cyrusBeck.test.ts)
    │   └── polygon.ts (+ polygon.test.ts)
    ├── playback/
    │   └── stepController.ts (+ stepController.test.ts)
    ├── rendering/
    │   ├── gridViewport.ts (+ gridViewport.test.ts)
    │   ├── lineDrawingRenderer.ts
    │   └── lineClippingRenderer.ts
    └── components/
        ├── RasterStage.tsx
        ├── RasterPreviewCanvas.tsx
        ├── StepInspector.tsx
        ├── StepTransport.tsx
        ├── LineDrawingControls.tsx
        ├── LineClippingControls.tsx
        ├── RasterShareTools.tsx
        ├── RasterMathInsight.tsx
        └── rasterization.css
```
