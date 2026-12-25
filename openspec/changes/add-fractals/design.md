# Design: Fractal Explorer Module & Interactive Engines

## Context

Graphics Playground is a static React 19 + TypeScript + Vite SPA built on a shared dark-theme monospace design system (`src/styles/tokens.css`, `src/styles/base.css`, `src/styles/workbench.css`). Its existing `Mathematical Curves` (`src/modules/curves/`), `Rasterization` (`src/modules/rasterization/`), and `3D Graphics` (`src/modules/graphics3d/`) modules establish the repository's engineering blueprint: pure framework-free mathematical modules tested in Vitest, DPR-aware Canvas 2D stages with `<dialog>` fullscreen fallback, compact live inspectors directly beneath the stage, expandable KaTeX `Mathematical Insight`, strictly validated human-readable URL share codecs, and Playwright E2E verification across desktop, `320px`/`390px` touch, keyboard focus, `200%` text scaling, and `prefers-reduced-motion`.

See [proposal.md](proposal.md) for motivation and scope, and the delta specifications in [specs/experiment-discovery/spec.md](specs/experiment-discovery/spec.md) and [specs/fractal-explorer-lab/spec.md](specs/fractal-explorer-lab/spec.md) for behavioral contracts.

## Goals / Non-Goals

**Goals:**
- Deliver three compact, cohesive Fractal Explorer workbenches (`/fractals/mandelbrot-julia`, `/fractals/orbits`, `/fractals/geometry`) plus Home/Experiments/Gallery discovery integration without regressing `Mathematical Curves`, `Rasterization`, `3D Graphics`, `Gallery`, or `Wallpaper Studio`.
- Implement every mathematical calculation (complex arithmetic, `Float64` and `Float32` escape-time kernels, smooth coloring, single-point Patience Test, coastline divider walk, Koch subdivision, exact Box Counting, Pascal mod 2, and seeded IFS Chaos Game / Barnsley Fern) in pure, unit-tested TypeScript with zero new runtime npm dependencies.
- Keep interactive zoom, pan, linked `c` exploration, and 4K PNG Wallpaper Studio exports smooth and responsive on desktop and mobile via three-pass progressive rendering (`1/4 → 1/2 → full`) in a cancellable Web Worker (with transparent main-thread chunked fallback for environments without `Worker`).
- Bundle verified Public Domain Natural Earth `1:10m` coastline contours for Georgia and Western Norway so `/fractals/geometry` works 100% offline with transparent provenance and resolution-limit reporting.

**Non-Goals:**
- Fractal Tree (recursive branching), SVG vector export for raster escape-time fractals, video/GIF recording export, arbitrary-precision deep zoom beyond `Float64`, WebGL/WebGPU shaders, 3D fractals, runtime external map/tile network calls, or browser `localStorage` saved presets for fractals.
- Modifying `src/modules/curves/`, `src/modules/rasterization/`, `src/modules/graphics3d/`, or breaking existing Curves Wallpaper Studio APIs (`src/core/export/wallpaper.ts` constants and `downloadBlob` are reused read-only).

## Decisions

### 1. Three-Workbench Information Architecture, Routes, Discovery, and Explicit Handoff

- **Routes & Internal Switcher (`.curve-nav`):**
  - Expose three lazy-loaded workbenches under `/fractals/*` plus `/fractals` redirecting (`<Navigate to="/experiments#fractals" replace />`):
    1. `/fractals/mandelbrot-julia` (tab `Mandelbrot & Julia` — title `Mandelbrot & Julia`): default `University Coursework` linked dual view (`Linked` | `Mandelbrot` | `Julia`), built-in `Guided Journeys`, `Precision Inspector`, coloring modes, and PNG `Wallpaper Studio`.
    2. `/fractals/orbits` (tab `Orbits` — title `Complex Plane & Orbits`): `Complex Plane` vector transforms (`z + i`, `iz`, `z²`, `z² + c`), `Orbit Explorer` (`zₙ₊₁ = zₙ² + c` with `|z| = 2` escape circle), and `Patience Test` (`c ≈ 0.25` control table and `π` check).
    3. `/fractals/geometry` (tab `Geometry` — title `Nature & Geometry`): three compact tabs — `Coastlines` (Georgia vs. Norway), `Koch & Box Counting`, and `Chaos Game & Fern` (Sierpiński 3-way + Barnsley Fern).
  - Expand `App.tsx` `inExperiments` active matching to `/^\/(curves|rasterization|3d|fractals)(\/|$)/`.
- **Catalog Progression (`/` and `/experiments`):**
  - Promote `Fractal Explorer` from `Coming next` to `Available` (`/experiments#fractals`, icon `❋`, action `Explore fractals`) in `ExperimentCatalog.tsx`. Because no confirmed upcoming family remains, omit the empty `Coming next` section from `/experiments` and render zero non-interactive upcoming cards on `/`.
  - On `/experiments#fractals`, place a full-width featured `Mandelbrot & Julia` card (`featured: true`, previewing the `University Coursework` linked dual view) above a 2-column row of `Complex Plane & Orbits` and `Nature & Geometry` cards.
- **Explicit Cross-Workbench Handoff (no hidden cross-tab state leakage):**
  - Clicking `Mandelbrot & Julia`, `Orbits`, or `Geometry` in the header switcher always opens each workbench in its clean curated default preset.
  - Explicit action links transfer exact coordinates via canonical URL parameters:
    - On `/fractals/mandelbrot-julia`, `Inspect Orbit →` opens `/fractals/orbits?mode=orbit&cr=<jr>&ci=<ji>` for the active parameter `c` (or hovered/pinned Mandelbrot point).
    - On `/fractals/orbits`, `Open in Mandelbrot & Julia →` opens `/fractals/mandelbrot-julia?view=linked&cx=<cr>&cy=<ci>&jr=<cr>&ji=<ci>`, with the Mandelbrot camera centered on that same `c`.
- **Home `Live experiment` and `/gallery` Integration:**
  - Pin `Aurora` at index `0` of Home `Live experiment` and interleave all four modules in a 10-item rotation:
    `[Aurora, Seahorse Valley, Cube Wave, String Art, Golden Orbit, Julia Spiral, Infinite Tunnel, Trapezoid Clip, Sakura, Prism]`.
  - Both fractal Home items (`Seahorse Valley` and `Julia Spiral`) render through the pure escape-time engine into a lightweight `LazyFractalShowcasePreview` canvas, running one timed `5,000 ms` cycle (smoothly shifting palette phase `0 → 1` on `Seahorse Valley`, and gently orbiting `c` or shifting palette phase on `Julia Spiral`) with 4 parameter rows (`Set`, `Center / c`, `Zoom / Iter`, `Palette`), pausing on `Pause preview` / `document.hidden`, and showing a static curated frame under `prefers-reduced-motion: reduce` with `Play preview` opt-in.
  - Append 6 curated Fractal Explorer presets to `/gallery` `Curated presets` (24 cards total, caption `Fractal Explorer`), each rendered lazily via `IntersectionObserver`. Hrefs use the canonical serializer (defaults omitted), so they match the destination's `Share` field; links that spell out defaults still parse to the same state:
    1. `Koch Snowflake` → `/fractals/geometry?tab=koch&iter=4`
    2. `Barnsley Fern` → `/fractals/geometry?tab=chaos&mode=fern` (40,000 points, seed `42`)
    3. `Sierpiński Chaos` → `/fractals/geometry?tab=chaos&sview=chaos` (20,000 points, seed `7`)
    4. `Seahorse Valley` → `/fractals/mandelbrot-julia?view=mandelbrot&cx=-0.743643887037&cy=0.131825904205&zoom=800&iter=500&palette=oceanic`
    5. `Douady's Rabbit` → `/fractals/mandelbrot-julia?view=julia`
    6. `Mandelbrot × Julia` → `/fractals/mandelbrot-julia?jr=-0.745428&ji=0.113009&palette=blue-amber`
- **Alternative considered:** Adding Fractal Tree and splitting Coastlines, Koch, Box Counting, Sierpiński, and Barnsley Fern into 5 separate top-level routes. Rejected because 8 fractal routes would fragment `/experiments` and bloat OpenSpec; 3 cohesive workbenches keep navigation clean on `320px` viewports and match the scope discipline of Rasterization and 3D Graphics.

### 2. Escape-Time Kernels, `Float64` / `Float32` Precision, and Smooth Coloring (`engine/escapeTime.ts`, `engine/palettes.ts`)

- **Canonical Coordinate Transform:**
  - Every escape-time camera is defined by `(cx, cy, zoom)` where horizontal world span is `spanX = BASE_SPAN / zoom` (`BASE_SPAN = 3.5` for Mandelbrot, `3.2` for Julia) and vertical world span is `spanY = spanX * (height / width)` preserving 1:1 square complex-plane aspect ratio (`+Im` up, `+Re` right).
  - Pixel `(px, py)` maps to complex plane center:
    - `re = cx + ((px + 0.5) / width - 0.5) * spanX`
    - `im = cy + (0.5 - (py + 0.5) / height) * spanY`
- **Faithful Core Escape-Time Loop (no hidden cardioid fast-path):**
  - Keep the core loop strictly faithful to the elementary iteration so reported `totalIterations`, interior pixel counts, and `Float32` precision breakdown remain completely transparent and truthful:
    - Mandelbrot: `z_0 = 0`, `c = (re, im)`
    - Julia: `z_0 = (re, im)`, `c = (jr, ji)`
    - Bailout squared: `4` (`|z| > 2`) for `bw` and `discrete` modes; `65536` (`R = 256`) for `smooth` mode so continuous potential smoothing eliminates integer banding seams.
    - Smooth escape count: `nu = n + 1 - Math.log2(Math.log2(Math.sqrt(zr2 + zi2)))` (clamped `>= 0`).
- **Dual Precision Modes (`float64` vs `float32`):**
  - `float64`: standard IEEE-754 double-precision coordinates and orbit arithmetic (`~15–17` decimal digits; `1 ULP` near `-0.7436` is `2⁻⁵³ ≈ 1.11 × 10⁻¹⁶`).
  - `float32`: applies `Math.fround()` to both coordinate conversion (`cr = Math.fround(re)`, `ci = Math.fround(im)`) AND every arithmetic operation inside the orbit loop (`zr2 = Math.fround(zr * zr)`, `zi2 = Math.fround(zi * zi)`, `zi = Math.fround(Math.fround(Math.fround(2 * zr) * zi) + ci)`, `zr = Math.fround(Math.fround(zr2 - zi2) + cr)`). `1 ULP` near `-0.7436` is `2⁻²⁴ ≈ 5.96 × 10⁻⁸`.
  - **Adjacent-Pixel Distinctness Probe (`probePrecision`):** Pure helper evaluating 21 horizontal neighboring pixels centered on `cx` at the active viewport pixel step `dx = spanX / width`. Verified benchmarks at `Seahorse Valley` (`cx = -0.7436438870371587`, `600 px` viewport):
    - `zoom = 1_000_000` (`dx = 5.83 × 10⁻⁹`): `Float64` yields `21 / 21` distinct coordinates; `Float32` collapses to `3 / 21` distinct coordinates (~10 px wide blocks).
    - `zoom = 200_000_000_000_000` (`2 × 10¹⁴`, `dx = 2.92 × 10⁻¹⁷`): `Float64` collapses to `6 / 21` distinct coordinates, showing the identical IEEE-754 precision wall at 64 bits.
  - **Iteration Budget Telemetry:** Each render returns `{ totalIterations, interiorPixels, pixelCount, worstCaseIterations: pixelCount * maxIter, elapsedMs }`, plus the fixed `4K` reference (`3,840 × 2,160 × 1,000 = 8,294,400,000`) shown in `Precision Inspector`.
  - **ULP Readout:** `ulp()` never returns `0` (zero and subnormals report the smallest subnormal). When the view centre has `Re = 0` (the default Julia camera), the inspector reports the ULP at the outermost probed column instead.
- **Coloring Modes & Palettes (`engine/palettes.ts`):**
  - `bw`: interior `#0c121a`, exterior `#e9edf2` (pure binary membership). Palette controls (`Palette`, `Palette shift`, `Interior color`, `Cycle palette`) are disabled, and switching to `bw` stops an active palette cycle at its current phase.
  - `discrete`: interior `interiorColor`, exterior mapped directly from integer `(n / cycle + shift) % 1` so iteration contour bands remain visibly crisp.
  - `smooth`: interior `interiorColor`, exterior mapped from continuous `(nu / cycle + shift) % 1` via smooth cosine/piecewise-sRGB gradient interpolation.
  - Five curated dark-friendly palettes matching `tokens.css`: `oceanic` (deep navy → `#58a8ef` → `#85cefa` → `#e9edf2`), `blue-amber` (`#0c121a` → `#58a8ef` → `#ffc284` → `#e9edf2`), `aurora` (`#0c121a` → `#45b88a` → `#85cefa` → `#d7bcff`), `ember` (`#0c121a` → `#9b3a4b` → `#ffc284` → `#f0eee9`), and `monochrome` (deep slate to cloud white).
  - `Mathematical Insight` includes the KaTeX identity proving the main Mandelbrot cardioid $c(t) = \frac{1}{2}e^{it} - \frac{1}{4}e^{2it}$ equals the epicycloid $x(t) = (R+r)\cos t - r\cos\!\left(\frac{R+r}{r}t\right)$ at $R = r = \frac{1}{4}$ with its cusp at $c = 0.25$.

### 3. Progressive Cancellable Web Worker Renderer & PNG Wallpaper Studio

- **Three-Pass Progressive Pipeline (`engine/fractalWorker.ts`, `engine/workerClient.ts`):**
  - Interactive stage dimensions cap internal framebuffer longest side at `720 px` on desktop (`>= 768 px`) and `420 px` on mobile (`< 768 px`) — matching `graphics3d` — upscaled smoothly to CSS size (`imageSmoothingEnabled = false` on Pass 1 coarse blocks and `Precision Inspector`, `true` on final smooth renders).
  - Each render request increments a monotonic `jobId` and schedules up to three passes:
    1. **Pass 1 (`scale = 0.25`, `1/16` pixel count):** completes in `< 8 ms` for instant feedback while dragging `c`, panning, or zooming.
    2. **Pass 2 (`scale = 0.5`):** intermediate refinement.
    3. **Pass 3 (`scale = 1.0`):** full capped interactive resolution with final `Precision Inspector` metrics.
  - **Animation:** While a journey or `Animate c` runs, only the canvas whose scene is changing renders single `0.5` frames; the other stays at full resolution.
  - **Cancellation:** Before posting a new `jobId`, the client marks the prior job superseded and ignores any late messages whose `jobId !== activeJobId`. Inside the worker, long renders are time-sliced into short row bands (about `12 ms` each, so high `maxIter` cannot stall the queue) and check for a cancel message between rows and after every slice; a channel-message yield lets cancels arrive without `setTimeout` clamping. When `typeof Worker === 'undefined'` (e.g. Vitest), or the worker fails to load, the exact same pass loop (`engine/progressive.ts`) runs on the main thread, yielding via `setTimeout(0)`. Exports abort through an `AbortSignal`.
  - **Linked-Mode Pointer Ergonomics:**
    - Desktop: pressing or dragging with the primary button on the left Mandelbrot canvas updates `c` live; progressive cancellation gives a coarse pass per update and completes the full pass as soon as the pointer rests. Wheel zoom zooms toward the cursor; holding `Shift + drag` (or toggling `Lock c (Zoom Mode)`) pans Mandelbrot without moving `c`.
    - Mobile / Touch: tapping Mandelbrot sets `c`; toggling the `>= 44px` `Lock c (Zoom Mode)` button switches drags and `+ / −` zoom buttons cleanly between moving `c` and panning/zooming. Right Julia canvas always supports independent pan/zoom while sharing `c`.
    - Double-click / `+` / `−` / keyboard zoom buttons (`Zoom in 2×`, `Zoom out 2×`, `Reset view`) ensure full keyboard accessibility without requiring a scroll wheel.
- **PNG Wallpaper Studio (`export/fractalWallpaper.ts`, `components/FractalWallpaperStudio.tsx`):**
  - Reuses `wallpaperSizes` (`Phone 1290×2796`, `Tablet 2360×1640`, `Desktop 3840×2160`, `Square 2160×2160`), `wallpaperLimits` (`maxDimension = 4096`, `maxPixels = 16_000_000`), `downloadBlob`, and `exportTools.css` `<dialog>` modal layout from `src/core/export/wallpaper.ts`.
  - In `Linked` mode, lets the visitor choose export target `Julia` *(default)* or `Mandelbrot`; in solo modes exports the active view.
  - Renders a live scaled preview (`maxSide = 720`) matching exact aspect ratio and active coloring/palette/iterations. The export keeps the on-screen centre and widens the framing just enough to contain the whole visible view at the output aspect ratio. It then runs cancellable band-by-band off-thread PNG rendering (`AbortController` + progress `%` + `Cancel` button) and downloads a watermark-free `image/png` file (`fractal-mandelbrot.png` or `fractal-julia.png`). Intentionally omits SVG export since escape-time fractals are pixel-sampled raster fields.

### 4. Guided Journeys & Playback (`presets.ts`, `playback/`)

- **Curated Guided Journeys (`Mandelbrot & Julia`):**
  - Six curated journeys plus two Misiurewicz boundary similarity presets:
    1. `Seahorse Valley`: Mandelbrot `(cx = -0.743643887037, cy = 0.131825904205, zoom: 1 → 2500, iter: 500, smooth, oceanic)`
    2. `Elephant Valley`: Mandelbrot `(cx = 0.275, cy = 0.006, zoom: 1 → 80, iter: 400, smooth, ember)`
    3. `Double Spiral`: Mandelbrot `(cx = -0.745428, cy = 0.113009, zoom: 1 → 1200, iter: 500, smooth, aurora)`
    4. `Mini Mandelbrot`: Mandelbrot `(cx = -1.7685, cy = 0.0, zoom: 1 → 35, iter: 400, smooth, blue-amber)`
    5. `Julia Rabbit`: Julia view `(jr = -0.122561, ji = 0.744862, zoom: 1 → 4.5, iter: 300, smooth, aurora)`
    6. `Julia Dragon`: Julia view `(jr = -0.8, ji = 0.156, zoom: 1 → 5, iter: 350, smooth, ember)`
  - Julia journeys zoom into the boundary rather than the solid interior: their destination centre is the repelling fixed point `z = (1 − √(1 − 4c)) / 2`. A Mandelbrot journey switches to the `Mandelbrot` view and a Julia journey to the `Julia` view.
  - Plus two linked boundary-mirror presets:
    - `Misiurewicz Spiral`: `Linked`, `jr = -0.77568377, ji = 0.13646737`, left Mandelbrot zoomed to `zoom = 250` centered on `c`, right Julia at `zoom = 1` — visually displaying local similarity.
    - `Misiurewicz Antenna`: `Linked`, `jr = -0.10109636, ji = 0.95628651`, left Mandelbrot zoomed to `zoom = 150` centered on `c`.
  - Journey interpolation uses exponential zoom (`zoom(u) = zoomStart * (zoomEnd / zoomStart)^u`, `u ∈ [0, 1]`) and asymptotic center convergence (`center(u)` eased toward target so the destination never drifts out of frame), pausing immediately on `Pause`, `document.hidden`, or any manual pan/zoom/wheel/key input without snapping back. Under `prefers-reduced-motion: reduce`, selecting a journey lands paused at `u = 1` (the curated destination frame) with `Play` available.

### 5. Complex Plane, Orbit Explorer & The Patience Test (`engine/orbits.ts`)

- **Three Sub-Modes on `/fractals/orbits`:**
  1. `Complex Plane`: interactive 2D plane (`[-2.4, 2.4]²`) with draggable handles for `z` and `c` (plus synced numeric `Re`/`Im` inputs) rendering labeled vector arrows and unit circle for `z`, `z + i`, `iz` (highlighting the `90°` CCW rotation), `z²` (`|z|²` and `2θ`), and `z² + c`.
  2. `Orbit Explorer` *(default)*: starts at `z₀ = 0`, iterates `zₙ₊₁ = zₙ² + c` up to `maxSteps` (`1..200`, default `32`), draws the dashed escape circle `|z| = 2` labeled `Escape Horizon (|z| = 2)` and numbered orbit segments with step-by-step transport (`Restart`, `Prev`, `Play/Pause`, `Next`, `Finish`, speed) and four presets:
     - `Fixed Point (c = 0)`: `0 → 0 → 0`
     - `Period-2 Cycle (c = −1)`: `0 → −1 → 0 → −1`
     - `Fast Escape (c = 1)`: `0 → 1 → 2 → 5` (escapes `|z| > 2` on step `3`)
     - `Julia Rabbit (c ≈ −0.122561 + 0.744862i)`: 2D period-3 triangle returning within `1e-5` of `0` on step `3` (`(-0.123, 0.745) → (-0.662, 0.562) → (0, 0)`)
  3. `Patience Test`: single-point `Float64` evaluator checking strict `zr * zr + zi * zi > 4` from `z₀ = 0` for `limit ∈ [10, 100_000]` (default `100` on initial selection of `c = 0.2501` so visitors first witness `"Escape not detected after 100 steps"`, then raise the limit or click `Run to escape`). Includes one-click chips for the verified control table (`0.26 → 30`, `0.2501 → 312`, `0.250001 → 3,140`, `0.25000001 → 31,414`, `0.25 → bounded, approaches 0.5`), renders a 1D/2D trajectory plot + step-vs-`|z|` curve, and displays `N × √(c − 0.25)` beside `π = 3.14159…` for `c > 0.25`.

### 6. Nature & Geometry Engines (`geometry/`)

- **Tab 1 — `Coastlines` (`geometry/coastlines.ts`, `geometry/coastlineData.ts`):**
  - Bundles verified static metric polylines `(x_km, y_km)` extracted from **Public Domain Natural Earth `1:10m` Coastline (`ne_10m_coastline`)** (source, license, projection, and exact WGS-84 endpoints recorded in `public/notices.txt` and `Mathematical Insight`):
    - **Georgia (Black Sea):** Sarpi `(41.52°N, 41.55°E)` → Psou `(43.39°N, 40.01°E)`, straight-line chord `~243 km`.
    - **Norway (Western Fjords):** Bergen `(60.39°N, 5.32°E)` → Ålesund `(62.47°N, 6.15°E)`, straight-line chord `~236 km`.
  - **Divider-Walk Algorithm (`measureCoastline`):** Starting at vertex `0`, steps forward along consecutive polyline segments to find the exact circle-segment intersection at Euclidean distance `s` from the current divider point; repeats until no forward intersection exists, adding the final straight-line `remainder` distance to the terminal endpoint (`totalKm = steps * s + remainderKm`). The walk is kept faithful: because each value depends on where the steps land, totals grow across the canonical ruler scales but may fluctuate between neighbouring intermediate rulers (notably across Norway's fjord mouths), which the inspector states.
  - **Resolution Floor & Richardson Plot:** Computes median polyline segment spacing `medianSegKm` and resolution floor `sMinKm = Math.max(2, 2 * medianSegKm)`. Evaluates canonical scales `[100, 60, 40, 25, 15, 10, 6, 4]` km, draws synchronized side-by-side maps at one shared kilometre scale at every width (both contours are taller than wide, so two columns stay legible on phones; `Georgia only` / `Norway only` give a focused view) plus a live log-log plot (`log(1/s)` vs `log(L(s))`) displaying OLS Richardson dimension `D = 1 + slope` computed strictly over valid scales `s >= sMinKm`. When the visitor drags the ruler slider below `sMinKm`, shows an explicit badge `"Map resolution limit reached — below ~<sMinKm> km this contour has no finer detail"`.
- **Tab 2 — `Koch & Box Counting` (`geometry/koch.ts`, `geometry/boxCounting.ts`):**
  - **Koch Snowflake (`n ∈ 0..5`):** Exact deterministic subdivision from unit equilateral triangle (`3 × 4ⁿ` segments: `3, 12, 48, 192, 768, 3,072`; perimeter `3 × (4/3)ⁿ`; area `A₀ × (1 + (3/5)(1 − (4/9)ⁿ))`, approaching `(8/5) A₀` asymptotically).
  - **Box Counting (`shape ∈ {'line', 'koch', 'sierpinski', 'square'}`, `gridN ∈ {4, 8, 16, 32, 64}`):** Pure analytical segment/triangle box-intersection counter (exact Liang–Barsky segment-AABB intersection for `Line` and `Koch Curve` at `n = 5`, triangle-AABB intersection for a right-isosceles `Sierpiński Triangle` at depth `6` (the Pascal mod 2 orientation, so counts are exactly `3^k` on `2^k` grids), full interior occupancy for `Square`; grid-line touches never count) so counts are 100% deterministic and resolution-independent. Computes multi-scale OLS log-log slope over `N ∈ {4, 8, 16, 32, 64}` and displays measured `D_est` beside theoretical `D` (`1.00`, `1.26`, `1.58`, `2.00`). The `Koch iteration n` slider is disabled while `Box Counting` is on, because the counter always measures the level-`5` curve.
- **Tab 3 — `Chaos Game & Fern` (`geometry/ifs.ts`):**
  - Deterministic `Mulberry32` PRNG (`seed ∈ [1, 999999]`, default `seed = 7` for Sierpiński, `seed = 42` for Barnsley Fern) so every random composition is 100% reproducible by share URL.
  - **Sierpiński Mode (`sview ∈ {'compare', 'geometric', 'pascal', 'chaos'}`):**
    - `compare` *(default)* renders a clean 3-panel visual comparison (`Geometric Subdivision`, `Pascal's Triangle (odd mod 2)`, `Chaos Game`) side by side on desktop (stacked/switchable on mobile), with a `Reveal Chaos Game` prediction toggle or instant play button.
    - `chaos` exposes polygon vertices (`3..6`), step ratio (`0.25..0.75`), vertex rule (`any`, `no-repeat`, `no-adjacent`), point count (`500..60,000`), color mode (`by-vertex` | `mono`), PRNG seed, and progressive batch accumulation playback (`Play / Pause / Restart / Finish`).
  - **Barnsley Fern Mode:** Runs the exact same `runIfs()` engine with the four canonical affine transforms:
    - `f1` (stem, `p = 0.01`): `a=0, b=0, c=0, d=0.16, e=0, f=0`
    - `f2` (main fronds, `p = 0.85`): `a=0.85, b=0.04, c=-0.04, d=0.85, e=0, f=1.60`
    - `f3` (left leaflet, `p = 0.07`): `a=0.20, b=-0.26, c=0.23, d=0.22, e=0, f=1.60`
    - `f4` (right leaflet, `p = 0.07`): `a=-0.15, b=0.28, c=0.26, d=0.24, e=0, f=0.44`
    - Lets visitors watch points accumulate, tweak probabilities (auto-normalized with live sum readout) or affine matrix entries, change `seed`, and restore defaults via `Reset Fern`.

### 7. Human-Readable Shareable URL Codec (`sharing.ts`)

Canonical relative URLs strictly validated and capped at `MAX_SHARED_URL_LENGTH = 1800` characters (rejecting unknown keys, duplicate keys, malformed numbers, out-of-range values, and invalid enums with a safe default fallback and `role="alert"`):

| Route | Mode(s) | Canonical Query Parameters (defaults omitted) |
|---|---|---|
| `/fractals/mandelbrot-julia` | `view`: `linked` *(default)*, `mandelbrot`, `julia` | `view`, `cx`, `cy`, `zoom` (Mandelbrot camera), `jx`, `jy`, `jzoom` (Julia camera), `jr`, `ji` (Julia parameter `c`), `iter` (`10..5000`), `color` (`bw\|discrete\|smooth`), `palette` (`oceanic\|blue-amber\|aurora\|ember\|monochrome`), `shift` (`0..1`), `interior` (`#0c121a` hex 6-digit), `prec` (`f64\|f32`), `inspector=1` (Precision Inspector open), `journey` (`seahorse\|elephant\|spiral\|mini\|rabbit\|dragon`), `ju` (`0..1`, paused journey progress), `lock=1` |
| `/fractals/orbits` | `mode`: `orbit` *(default)*, `complex`, `patience` | `mode`, `zr`, `zi` (for `complex`), `cr`, `ci` (complex parameter `c`), `limit` (`1..100000`), `step` (paused orbit step `0..limit`) |
| `/fractals/geometry` | `tab`: `coastlines` *(default)*, `koch`, `chaos` | `tab`, `coast` (`both\|georgia\|norway`), `ruler` (`2..100` km), `iter` (`0..5`, Koch), `box=1`, `shape` (`line\|koch\|sierpinski\|square`), `grid` (`4\|8\|16\|32\|64`), `mode` (`sierpinski\|fern`), `sview` (`compare\|geometric\|pascal\|chaos`), `depth` (`0..6`), `rows` (`8\|16\|32\|64`), `verts` (`3..6`), `ratio` (`0.25..0.75`), `rule` (`any\|no-repeat\|no-adjacent`), `points` (`500..60000`), `seed` (`1..999999`), `fcolor` (`vertex\|mono`), `f1`–`f4` (edited fern transforms as `a,b,c,d,e,f,p`, omitted when canonical) |

Codec rules:
- Coordinate keys (`cx, cy, jx, jy, jr, ji`, `zr, zi, cr, ci`) are serialized with JavaScript's shortest round-trip representation (at most `17` significant digits), so deep `Float64` zoom URLs (`zoom` up to `5e14`) round-trip losslessly; `zoom` / `jzoom` accept finite positive numbers `[0.5, 5e14]` formatted cleanly.
- A `journey` link derives that set's camera from `ju` (default `1`, the destination), so combining it with that camera's keys is rejected.
- `cx`/`cy`, `jx`/`jy`, `jr`/`ji`, `zr`/`zi`, `cr`/`ci` pairs must appear together when present.
- Canonical serializer omits defaults and keys unused by the active mode/tab and emits keys in deterministic table order.

### 8. Reproducible Scene & Observation Matrix

| Experiment | Curated Preset & Canonical URL | Expected Observable Result |
|---|---|---|
| **First Screen** | `University Coursework` — `/fractals/mandelbrot-julia` | Linked dual view: Mandelbrot left (`cx=-0.5, cy=0, zoom=1`), Julia right for default `c = -0.122561 + 0.744862i` (*Douady's Rabbit*), crosshair synced, `Lock c` off on desktop, `Inspect Orbit →` and `Wallpaper Studio` available. |
| **Boundary Transition** | `Fatou Dust` — `/fractals/mandelbrot-julia?jr=0.36&ji=0.36` | `c` sits outside the Mandelbrot boundary (escapes on step `26`); inspector reports escaped `c` and right Julia canvas renders disconnected dust. |
| **Boundary Mirror** | `Misiurewicz Spiral` — `/fractals/mandelbrot-julia?cx=-0.77568377&cy=0.13646737&zoom=250&jr=-0.77568377&ji=0.13646737&iter=400&color=smooth&palette=aurora` | Left Mandelbrot zoomed `250×` around `c` visually mirrors the spiral geometry of the right Julia set. |
| **Guided Journeys** | `Seahorse Valley` — `/fractals/mandelbrot-julia?view=mandelbrot&cx=-0.743643887037&cy=0.131825904205&zoom=800&iter=500&color=smooth&palette=oceanic` | Smooth spirals with `0%` interior; journey pauses immediately on `Pause` or manual zoom; `Elephant Valley`, `Double Spiral`, `Mini Mandelbrot`, `Julia Rabbit`, and `Julia Dragon` reproduce identically. |
| **Precision Inspector (Float32)** | `Float32 Wall` — `/fractals/mandelbrot-julia?view=mandelbrot&cx=-0.743643887037159&cy=0.131825904205312&zoom=1000000&iter=600&prec=f32&inspector=1` | `Float32` collapses 21 adjacent horizontal pixels into `<= 5/21` distinct coordinates with obvious blocky artifacts; toggling `Float64` restores `21/21` crisp spirals immediately. |
| **Precision Inspector (Float64)** | `Float64 Wall` — `/fractals/mandelbrot-julia?view=mandelbrot&cx=-0.743643887037159&cy=0.131825904205312&zoom=200000000000000&iter=5000&prec=f64&inspector=1` | Pixel step drops below `Float64` `1 ULP` (`~1.11e-16`), visibly collapsing adjacent pixels even in 64-bit IEEE-754 arithmetic. Points here need `~3,000–5,500` iterations to escape, so `iter=1000` would render a solid interior. |
| **Coloring & Wallpaper** | `Coloring Comparison` — `/fractals/mandelbrot-julia?view=julia&jr=-0.8&ji=0.156&iter=350&color=discrete&palette=ember` | Switching `bw → discrete → smooth` on the locked Julia Dragon frame removes iteration contour bands; `Wallpaper Studio` previews and downloads exact PNG dimensions. |
| **Complex & Orbits** | `Julia Rabbit Orbit` — `/fractals/orbits?mode=orbit&cr=-0.122561&ci=0.744862` | 2D period-3 triangle inside `|z| = 2`; `c = 0`, `-1`, `1` show fixed point, period-2, and step-3 escape (`|z_3| = 5`). |
| **Patience Test** | `Patience Test (0.2501)` — `/fractals/orbits?mode=patience&cr=0.2501&ci=0&limit=100` | Reports `"Escape not detected after 100 steps"`; raising limit to `500` reports strict `|z| > 2` escape at step `312` (`N·√(c−0.25) = 3.120`); control presets verify `30`, `312`, `3,140`, `31,414`, and bounded `0.25`. |
| **Coastlines** | `Georgia vs. Norway` — `/fractals/geometry?tab=coastlines&coast=both&ruler=25` | Side-by-side Natural Earth `1:10m` contours (~243 km vs ~236 km chords) with divider walk overlay and log-log plot showing higher slope for Norway than Georgia plus resolution-floor indicator. |
| **Koch & Box Counting** | `Koch Snowflake` — `/fractals/geometry?tab=koch&iter=4&box=1&shape=koch&grid=32` | `768` segments (`3 × 4⁴`), perimeter `(4/3)⁴ × 3`, bounded area `< 8/5 A₀`, and Box Counting grid estimating `D ≈ 1.26` alongside `Line (1.00)`, `Sierpiński (~1.58)`, `Square (2.00)`. |
| **Chaos Game & Fern** | `Barnsley Fern` — `/fractals/geometry?tab=chaos&mode=fern&points=40000&seed=42` | Reproducible 40k-point fern on the same seeded IFS engine as `Sierpiński Chaos` (`?tab=chaos&mode=sierpinski&sview=compare&seed=7`). |

### 9. Visual Language, Responsive Layout, and Proposed SVG References

- **Token Continuity (`src/styles/tokens.css`):**
  - Stage backdrop `--canvas` (`#152635`), deep fractal interior `--background` (`#0c121a`), borders `--border-container` (`#304355`) and `--border` (`#405267`), active pill `--active-surface` (`#1b3648`) with `--accent` (`#85cefa`), active crosshair / selected `c` / escape horizon `--brand-orange` (`#ffc284`), secondary vector / Norway comparison `--violet` (`#d7bcff`), positive bounded status `#6ee7b7`, escape / resolution-limit warnings `--danger` (`#ffa4a4`).
  - Color is always paired with explicit shapes, dash styles, and text badges (`Bounded` / `Escaped`, `Connected` / `Fatou Dust`, `Float64` / `Float32`, `Georgia` / `Norway`).
- **Desktop & Mobile (`320px–390px`) Layout:**
  - Desktop uses `.workbench-grid` (stage + compact `FractalInspector` + action/transport bar on left; mode controls + `Presets` + `Share` on right; full-width `Mathematical Insight` below).
  - Mobile (`<= 49rem`):
    - `.fractal-stage` height caps at `min(calc(100vw - 2.5rem), 46svh)` so the stage and compact `FractalInspector` remain simultaneously visible above the fold at `390 × 844` (and within one viewport height at `320 × 720`) with zero horizontal overflow.
    - In `Linked` mode, Mandelbrot and Julia sit side by side (`50% / 50%`, `1:1` square canvases) down to `360px` and stack compactly below `360px` (`320px` keeps zero overflow).
    - Every canvas interaction (`c` picking, zoom, pan, vertex drag) has `>= 44px` keyboard-accessible equivalents (numeric `Re`/`Im` inputs, `Zoom +`/`−`, `Lock c`, preset chips); `touch-action: none` applies strictly to interactive `<canvas>` elements.
- **Proposed Visual References (not live screenshots):**
  - [Mandelbrot & Julia desktop — University Coursework linked dual view](references/mandelbrot-julia-desktop.svg)
  - [Precision Inspector desktop — Float64 vs Float32 breakdown at Seahorse Valley](references/precision-inspector-desktop.svg)
  - [Complex Plane & Orbits desktop — Orbit Explorer and Patience Test](references/orbits-patience-desktop.svg)
  - [Nature & Geometry desktop — Georgia vs Norway Coastlines and Richardson plot](references/nature-geometry-desktop.svg)
  - [Mobile 390px layout — Linked Mandelbrot & Julia with Lock c touch mode](references/fractals-mobile-390.svg)

### 10. Comprehensive Test Plan

- **Unit Tests (Vitest — `npm run check`):**
  - `escapeTime.test.ts`: Mandelbrot & Julia membership (`0`, `-1`, `1`, `i`, cardioid boundary `0.25`), smooth coloring continuity across integer escape boundaries, `Float32` vs `Float64` `probePrecision` collapse (`3/21` vs `21/21` at `zoom = 1e6`, `<= 8/21` at `zoom = 2e14`), `totalIterations` and `interiorPixels` accounting.
  - `orbits.test.ts`: complex ops (`z + i`, `iz`, `z²`, `z² + c`), 4 orbit presets (`c = 0, -1, 1`, period-3 `Julia Rabbit`), and exact Patience Test verification (`0.26 → 30`, `0.2501 → 312`, `0.250001 → 3140`, `0.25000001 → 31414`, `0.25` bounded approaching `0.5`, `N * sqrt(c - 0.25)` converging to `π`).
  - `geometry.test.ts`: Natural Earth Georgia vs Norway divider walk (monotonic length growth down to `sMinKm`, Norway > Georgia length and slope, resolution-floor flag), Koch Snowflake (`3 * 4^n` counts, perimeter & bounded area), Box Counting dimensions (`Line ≈ 1.0`, `Koch ≈ 1.26`, `Sierpiński ≈ 1.58`, `Square ≈ 2.0`), Pascal mod 2 parity, and seeded `Mulberry32` determinism for Chaos Game & Barnsley Fern.
  - `presets.test.ts`, `sharing.test.ts`, `fractalWallpaper.test.ts`: preset validity, lossless deep-zoom & dual-camera URL round-trips across all 3 routes, malformed/duplicate/oversized URL rejection, and PNG wallpaper bounds validation & cancellation.
- **Browser E2E Tests (Playwright — `npm run test:e2e`):**
  - `fractals-mandelbrot-julia.spec.ts`: `University Coursework` linked dual render, moving `c` updating Julia canvas & connectedness readout, `Lock c`, solo `Mandelbrot`/`Julia`, `Misiurewicz Spiral`, `Guided Journeys` play/pause/manual takeover, `Precision Inspector` `Float64 ↔ Float32` collapse & 4K budget readout, `bw → discrete → smooth` coloring, PNG `Wallpaper Studio` preview/download/validation, `Inspect Orbit` handoff, share URL round-trip/fallback.
  - `fractals-orbits-geometry.spec.ts`: `Complex Plane` transforms, `Orbit Explorer` 4 presets + `Open in Mandelbrot & Julia`, `Patience Test` (`c = 0.2501` at 100 vs 500 → step `312`), `Coastlines` Georgia vs Norway ruler sweep & resolution notice, `Koch & Box Counting` stepping & 4 shapes, `Chaos Game & Fern` 3-way Sierpiński + seeded Barnsley Fern edit/reset, share URL round-trip/fallback.
  - `fractals-a11y.spec.ts`: `320 × 720` and `390 × 844` zero horizontal overflow, stage + inspector visibility, `>= 44px` touch targets (`touch-action: none` scoped to canvases), keyboard navigation & `<dialog>` focus return, `200%` text scaling, `prefers-reduced-motion: reduce`, and `document.hidden` pause.
  - Updated `shell.spec.ts` & `presets.spec.ts`: `/experiments#fractals` (no `Coming next`), `/fractals` redirect, all 4 `Available` cards on `/`, Home `Live experiment` stepping to `Seahorse Valley` and `Julia Spiral` (keeping `Aurora` first), `/gallery` 24 curated presets, and zero regressions on Curves / Rasterization / 3D Graphics / Wallpaper Studio / Saved presets.

## Risks / Trade-offs

- **Heavy high-iteration renders or 4K PNG exports blocking the UI thread on mobile Safari** → Mitigated by three-pass progressive rendering (`0.25 → 0.5 → 1.0`), capping interactive internal resolution (`<= 720px` desktop / `<= 420px` mobile), running full passes and 4K PNG exports in a cancellable Web Worker with band slicing, and providing explicit `Cancel` + `AbortController` handling.
- **Touch gesture conflict between picking `c` and zooming/panning in Linked mode** → Mitigated by separating gestures with an explicit `>= 44px` `Lock c (Zoom Mode)` toggle plus dedicated `+ / − / Reset` buttons and numeric `Re(c) / Im(c)` inputs.
- **Coastline data licensing or exaggerated synthetic smoothness** → Mitigated by bundling strictly Public Domain Natural Earth `1:10m` contours (`ne_10m_coastline`), recording attribution in `public/notices.txt`, using nearly equal ~240 km straight-line chords for Georgia and Western Norway, and displaying an explicit map-resolution floor notice rather than extrapolating below vertex spacing.
- **Deep-zoom share URL precision loss** → Mitigated by serializing `cx, cy, jx, jy` with up to 15 significant digits while capping total URL length at `1,800` characters.

## Module File Layout

```text
src/
├── app/App.tsx                                      # Add /fractals/* routes, /fractals redirect, titles, active nav
├── components/ExperimentCatalog.tsx                 # Fractal Explorer -> Available (/experiments#fractals), remove empty upcoming
├── pages/
│   ├── AboutPage.tsx                                # Describe all four experiment families
│   ├── ExperimentsPage.tsx                          # Add Fractal Explorer section (featured Mandelbrot & Julia + 2 cards); remove Coming next
│   ├── GalleryPage.tsx                              # Append 6 curated Fractal Explorer presets (24 total)
│   ├── HomePage.tsx                                 # Add Seahorse Valley and Julia Spiral to Live experiment rotation
│   ├── FractalMandelbrotJuliaPage.tsx               # /fractals/mandelbrot-julia
│   ├── FractalOrbitsPage.tsx                        # /fractals/orbits
│   └── FractalGeometryPage.tsx                      # /fractals/geometry
└── modules/fractals/
    ├── types.ts
    ├── engine/
    │   ├── escapeTime.ts (+ escapeTime.test.ts)     # Pure Float64/Float32 kernels, smooth coloring, precision probe
    │   ├── palettes.ts                              # Curated dark-theme palettes & interior color mapping
    │   ├── orbits.ts (+ orbits.test.ts)             # Complex ops, Orbit Explorer, Patience Test
    │   ├── progressive.ts                           # Time-sliced 3-pass loop shared by worker and fallback
    │   ├── fractalWorker.ts                         # Vite module Web Worker with row-band cancellation
    │   └── workerClient.ts (+ workerClient.test.ts) # jobId client, coalescing, chunked main-thread fallback
    ├── geometry/
    │   ├── coastlineData.ts                         # Bundled Public Domain Natural Earth 1:10m Georgia & Norway km polylines
    │   ├── coastlines.ts                            # Divider walk, resolution floor, Richardson log-log slope
    │   ├── koch.ts                                  # Koch Snowflake subdivision, perimeter & area
    │   ├── boxCounting.ts                           # Analytical box occupancy across 4 reference shapes
    │   ├── fit.ts                                   # OLS line fit shared by Richardson and Box Counting
    │   ├── ifs.ts                                   # Seeded Mulberry32 PRNG, Sierpinski (3-way) & Barnsley Fern
    │   └── geometry.test.ts
    ├── export/
    │   └── fractalWallpaper.ts (+ fractalWallpaper.test.ts) # PNG Wallpaper Studio renderer reusing core wallpaper constants
    ├── constants.ts                                 # Limits and catalog data with no compute code (safe for eager pages)
    ├── presets.ts (+ presets.test.ts)               # Curated presets & Guided Journeys
    ├── sharing.ts (+ sharing.test.ts)               # Canonical URL encoder/validator for all 3 routes
    ├── showcase.ts                                  # Home (2) & Gallery (6) showcase descriptors
    └── components/
        ├── FractalNav.tsx                           # 3-tab internal switcher (.curve-nav)
        ├── FractalStage.tsx                         # DPR canvas / dual-stage container with <dialog> fullscreen
        ├── FractalInspector.tsx                     # Compact live readout bar
        ├── FractalShareTools.tsx
        ├── FractalMathInsight.tsx                   # KaTeX insight panels per workbench
        ├── FractalWallpaperStudio.tsx               # PNG Wallpaper Studio modal reusing exportTools.css
        ├── hooks.ts                                 # Document visibility and animation-frame loop hooks
        ├── MandelbrotJuliaStage.tsx                 # Linked / solo interactive canvases + crosshair + zoom/pan
        ├── MandelbrotJuliaControls.tsx              # View, Guided Journeys, Precision Inspector, Coloring, Presets
        ├── EscapeCanvas.tsx                         # Progressive escape-time canvas with recolor-only repaints
        ├── canvasText.ts, valueStore.ts, fields.tsx # Clamped canvas labels, animation values, form fields
        ├── OrbitsStage.tsx                          # Complex Plane / Orbit Explorer / Patience Test canvas
        ├── PaintCanvas.tsx                          # DPR-aware 2D canvas that repaints on render and resize
        ├── OrbitsControls.tsx
        ├── GeometryStage.tsx                        # Coastlines / Koch & Box Counting / Chaos Game & Fern canvases
        ├── GeometryControls.tsx
        ├── FractalShowcasePreviews.tsx
        ├── LazyFractalShowcasePreviews.tsx
        ├── fractalPreview.css
        └── fractals.css
```
