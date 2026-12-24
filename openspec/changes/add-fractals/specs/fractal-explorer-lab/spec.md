# Spec Delta

## Purpose

Provides an interactive Fractal Explorer laboratory across three workbenches (`Mandelbrot & Julia`, `Complex Plane & Orbits`, and `Nature & Geometry`), backed by custom pure TypeScript math, cancellable progressive rendering, PNG Wallpaper Studio export, readable shareable URLs, KaTeX Mathematical Insight, and accessible mobile layouts.

## ADDED Requirements

### Requirement: Fractal Explorer routes, internal switcher, and explicit orbit handoff
The application SHALL expose `/fractals/mandelbrot-julia`, `/fractals/orbits`, and `/fractals/geometry` (plus `/fractals` redirecting to `/experiments#fractals`), render a three-tab internal switcher (`Mandelbrot & Julia`, `Orbits`, `Geometry`) updating `document.title`, open curated defaults on direct navigation, and support explicit `Inspect Orbit` / `Open in Mandelbrot & Julia` handoff links.

#### Scenario: Switching fractal workbenches via the internal header navigation
- **WHEN** a visitor on `/fractals/mandelbrot-julia` activates `Orbits` or `Geometry` in the workbench header navigation
- **THEN** the application navigates to `/fractals/orbits` or `/fractals/geometry`, updates the level-1 heading and `document.title`, marks the active tab, and loads that workbench's default curated preset

#### Scenario: Explicit handoff between Mandelbrot & Julia and Orbit Explorer
- **WHEN** a visitor selects parameter `c = -0.122561 + 0.744862i` on `/fractals/mandelbrot-julia` and activates `Inspect Orbit`
- **THEN** `/fractals/orbits` opens with `c` preloaded into `Orbit Explorer` via query parameters and displays its trajectory from `z0 = 0`
- **AND** activating `Open in Mandelbrot & Julia` on `/fractals/orbits` opens `/fractals/mandelbrot-julia` centered on that same `c` in linked mode

### Requirement: University Coursework linked Mandelbrot and Julia views
Opening `/fractals/mandelbrot-julia` without query parameters SHALL display the `University Coursework` linked dual view: Mandelbrot on the left choosing `c` and the corresponding filled Julia set updating live on the right. Visitors SHALL be able to open `Mandelbrot` or `Julia` solo, zoom toward the cursor, pan, toggle touch `Lock c (Zoom Mode)`, enter exact `c`, adjust iterations, and reset.

#### Scenario: Exploring linked Mandelbrot and Julia views
- **WHEN** a visitor opens `/fractals/mandelbrot-julia` directly and drags or taps across the left Mandelbrot canvas (or edits numeric `Re(c)` and `Im(c)`)
- **THEN** the left crosshair marks `c`, the inspector reports whether `c` stayed bounded or escaped and whether the filled Julia set is expected to be connected or disconnected dust, and the right Julia canvas re-renders for that exact `c`

#### Scenario: Touch locking and solo view switching
- **WHEN** a visitor toggles `Lock c (Zoom Mode)` on a touch or desktop viewport or switches the view selector from `Linked` to `Mandelbrot` or `Julia`
- **THEN** dragging and zooming pan and magnify the canvas without moving `c` while `Lock c` is enabled
- **AND** switching between `Linked`, `Mandelbrot`, and `Julia` preserves the active `c`, iteration limit, and palette while updating layout cleanly

#### Scenario: Boundary similarity at Misiurewicz presets
- **WHEN** a visitor selects a curated `Misiurewicz Spiral` or `Misiurewicz Antenna` preset in `Linked` mode
- **THEN** the left Mandelbrot camera zooms around the boundary point `c` while the right Julia canvas renders the Julia set for that exact `c`, highlighting the local self-similarity in the live inspector

### Requirement: Progressive cancellable rendering and responsive execution
The escape-time renderer SHALL draw progressive passes (`1/4` -> `1/2` -> full capped resolution) off the main thread in a Web Worker with monotonic generation-token cancellation (falling back to chunked async execution when `Worker` is unavailable), ensuring rapid pan, zoom, and linked `c` drags remain responsive and never apply stale frames.

#### Scenario: Rapid interaction cancels superseded render jobs
- **WHEN** a visitor zooms repeatedly or drags `c` continuously across the Mandelbrot canvas
- **THEN** an immediate coarse preview renders on screen while pending higher-resolution jobs from earlier positions are canceled and never overwrite newer coordinates

#### Scenario: Clean cancellation on unmount or mode switch
- **WHEN** a visitor navigates away from `/fractals/mandelbrot-julia` or switches presets while a high-iteration render is active
- **THEN** the in-flight render is canceled cleanly without console errors or stale state updates

### Requirement: Guided Journeys into Mandelbrot and Julia sets
`/fractals/mandelbrot-julia` SHALL provide curated `Guided Journeys` (`Seahorse Valley`, `Elephant Valley`, `Double Spiral`, `Mini Mandelbrot`, `Julia Rabbit`, `Julia Dragon`) with `Play`/`Pause`, speed control, instant takeover into manual exploration on canvas pan/zoom, a shareable link for the paused frame, and paused initialization under `prefers-reduced-motion`.

#### Scenario: Playing, pausing, and taking over a Guided Journey
- **WHEN** a visitor selects `Seahorse Valley` or `Mini Mandelbrot` in `Guided Journeys`, runs playback, and then clicks `Pause` or zooms manually on the canvas
- **THEN** the journey smoothly approaches the curated coordinates, pauses immediately on `Pause` or manual canvas interaction without snapping back, and updates the share URL to reproduce that exact frame

#### Scenario: Guided Journeys under reduced motion or hidden tabs
- **WHEN** `prefers-reduced-motion: reduce` is active when selecting a journey, or `document.hidden` becomes `true` during playback
- **THEN** under reduced motion the journey opens paused at its curated destination frame with `Play` available; hiding the tab pauses active playback cleanly

### Requirement: Precision Inspector and compute budget limits
`/fractals/mandelbrot-julia` SHALL provide a `Precision Inspector` mode featuring an instant `Float64 <-> Float32` toggle on the same coordinates, a deep `Float64` limit preset, live pixel-step and adjacent-pixel distinctness readouts, explicit coordinate and orbit arithmetic precision labels, and actual executed iterations versus the worst-case `width x height x maxIter` budget.

#### Scenario: Demonstrating Float32 coordinate collapse at Seahorse Valley
- **WHEN** a visitor opens the `Precision Inspector` `Float32 Wall` preset (zoom `1,000,000x` in `Seahorse Valley`) and toggles between `Float64` and `Float32`
- **THEN** `Float64` reports 21/21 distinct adjacent coordinates in a 21-pixel probe and renders fine spirals, while `Float32` reports coordinate collapse (`<= 5/21` distinct values), visibly breaks into blocks, and labels both coordinate and orbit precision as `Float32`

#### Scenario: Comparing actual executed iterations against the theoretical upper bound
- **WHEN** `Precision Inspector` completes a render of any scene
- **THEN** the inspector displays the render time, actual executed iterations, interior-pixel share, theoretical frame upper bound (`W x H x maxIter`), and the `4K` reference upper bound (`3,840 x 2,160 x 1,000 = 8,294,400,000`)

### Requirement: Coloring modes, palette animation, and PNG Wallpaper Studio
`/fractals/mandelbrot-julia` SHALL let visitors lock a frame and switch across `Black & White`, `Discrete Escape-Time`, and `Smooth Coloring`, adjust palette, palette shift/cycling, interior color, and Julia parameter animation, and open a PNG `Wallpaper Studio` modal supporting `Desktop` (`3840x2160`), `Phone` (`1290x2796`), `Tablet` (`2360x1640`), `Square` (`2160x2160`), and `Custom` sizes (`<= 4,096px`, `<= 16M px`) with preview, progress, and `Cancel`.

#### Scenario: Comparing coloring modes on one locked coordinate
- **WHEN** a visitor opens a zoomed Mandelbrot or Julia frame and switches `Black & White` -> `Discrete` -> `Smooth` and adjusts `Palette shift`
- **THEN** camera coordinates remain identical while pixel coloring transitions from binary membership to discrete iteration bands to continuous smooth gradients

#### Scenario: Exporting a fractal PNG via Wallpaper Studio and validating bounds
- **WHEN** a visitor opens `Wallpaper Studio` on `/fractals/mandelbrot-julia`, chooses a target view (`Julia` or `Mandelbrot` in linked mode) and profile (or custom size), and activates `Download PNG`
- **THEN** the modal renders a scaled preview matching the chosen framing, exports a PNG blob of exact requested pixel dimensions without watermarks, supports `Cancel` mid-render, and rejects out-of-range dimensions (`> 4,096px` or `> 16,000,000 px`) with a clear alert message

### Requirement: Interactive complex plane and Orbit Explorer
`/fractals/orbits` SHALL let visitors drag or numerically edit `z` and `c` on a 2D complex plane to visualize `z + i`, `iz`, `z^2`, and `z^2 + c`, and provide a step-by-step and automatic `Orbit Explorer` for `z_{n+1} = z_n^2 + c` from `z_0 = 0` showing the `|z| = 2` escape circle, live `|z|` and step index, and four curated presets (`c = 0`, `-1`, `1`, and `-0.122561 + 0.744862i`).

#### Scenario: Transforming complex numbers on the plane
- **WHEN** a visitor opens the `Complex Plane` mode on `/fractals/orbits` and drags `z` or edits its real/imaginary inputs
- **THEN** the canvas and live readout update `z + i`, `iz` (rotated `90°` counter-clockwise), `z^2` (angle doubled, radius squared), and `z^2 + c` synchronously

#### Scenario: Stepping orbits across all four destinies
- **WHEN** a visitor selects each preset in `Orbit Explorer` (`c = 0`, `c = -1`, `c = 1`, `c = -0.122561 + 0.744862i`) and steps forward
- **THEN** `c = 0` stays fixed at `0`, `c = -1` alternates `0 <-> -1`, `c = 1` escapes past `|z| = 2` on step `3` (`|z_3| = 5`), and `c = -0.122561 + 0.744862i` traces a 2D period-3 triangle returning within `1e-5` of `0` on step `3`

### Requirement: The Patience Test near the cardioid cusp
In `Patience Test` mode on `/fractals/orbits`, the application SHALL compute long single-point orbits from `z_0 = 0` checking strict `|z| > 2` without recomputing a full image, reporting `Escape not detected` when the iteration limit is exhausted, reproducing exact escape steps for `0.26`, `0.2501`, `0.250001`, `0.25000001`, and bounded behavior at `0.25`, and comparing `N * sqrt(c - 0.25)` with `pi`.

#### Scenario: Observing finite observation versus late escape at c = 0.2501
- **WHEN** a visitor selects `c = 0.2501` with iteration limit `100` in `Patience Test`
- **THEN** the readout reports `Escape not detected after 100 steps`
- **AND** raising the iteration limit to `500` (or clicking `Run to escape`) reports first strict escape `|z| > 2` on step `312` with `N * sqrt(c - 0.25) = 3.120`

#### Scenario: Verifying exact control table values and bounded c = 0.25
- **WHEN** a visitor selects `0.26`, `0.2501`, `0.250001`, `0.25000001`, and `0.25` with sufficient iteration limits
- **THEN** strict escape steps equal `30`, `312`, `3,140`, and `31,414` respectively, while `c = 0.25` reports no escape and notes convergence toward `0.5` inside `[0, 0.5]`

### Requirement: Coastlines comparison: Georgia versus Norway
In the `Coastlines` tab of `/fractals/geometry`, the application SHALL compare bundled Public Domain Natural Earth `1:10m` coastline contours of Georgia's Black Sea coast and Western Norway's fjords across adjustable ruler lengths, displaying steps, remainder, total length, a live log-log Richardson plot with empirical slopes, explicit source/license/endpoint metadata, and a map-resolution limit warning.

#### Scenario: Measuring Georgia and Norway with shrinking rulers
- **WHEN** a visitor opens `/fractals/geometry` (`Coastlines` tab) and reduces the ruler length from `50 km` toward `5 km` through the canonical ruler steps (`40`, `25`, `15`, `10`, `6 km`)
- **THEN** both canvases draw the divider walk segments and remainder, measured lengths increase monotonically across the canonical steps down to each contour's resolution floor (intermediate rulers may fluctuate with step placement), the log-log plot updates live, and Norway exhibits a visibly greater length increase and higher empirical slope than Georgia

#### Scenario: Reporting source metadata and map resolution limits
- **WHEN** a visitor views the `Coastlines` inspector or slides the ruler below the contour's minimum valid ruler length
- **THEN** the workbench displays the Natural Earth `1:10m` Public Domain source, route endpoints, metric units, and an explicit notice when measurements reach the bundled map contour's resolution limit

### Requirement: Koch Snowflake construction and Box Counting dimension
In the `Koch & Box Counting` tab of `/fractals/geometry`, the application SHALL step the Koch Snowflake from iteration `0` to `5` showing `3 * 4^n` segments, perimeter growth, and bounded area, and provide an interactive `Box Counting` grid overlay counting occupied cells across scales to compare empirical slope against theoretical dimensions for `Line`, `Koch Curve`, `Sierpinski Triangle`, and `Square`.

#### Scenario: Stepping Koch Snowflake iterations
- **WHEN** a visitor advances the Koch Snowflake from iteration `n = 0` through `n = 4`
- **THEN** the canvas subdivides each edge into four segments, segment counts read `3`, `12`, `48`, `192`, `768`, perimeter scales by `(4/3)^n`, and area stays strictly below `8/5` of the base triangle area

#### Scenario: Estimating box-counting dimension across four reference shapes
- **WHEN** a visitor switches to `Box Counting`, selects `Line`, `Koch Curve`, `Sierpinski Triangle`, or `Square`, and adjusts grid cell size
- **THEN** occupied grid cells highlight visually, the occupied count updates accurately, and the multi-scale log-log slope readout compares the measured estimate against `1.00`, `1.26`, `1.58`, and `2.00`

### Requirement: Sierpinski three-way comparison, Chaos Game, and Barnsley Fern
In the `Chaos Game & Fern` tab of `/fractals/geometry`, the application SHALL compare geometric subdivision, Pascal's Triangle odd entries, and the interactive `Chaos Game` (configurable vertices, step ratio, selection rules, point count, color, and PRNG seed) for the Sierpinski Triangle, and switch on the same deterministic IFS engine to `Barnsley Fern` with editable affine transforms, probabilities, seed, and reset.

#### Scenario: Comparing three constructions of the Sierpinski Triangle
- **WHEN** a visitor switches across `Geometric`, `Pascal mod 2`, and `Chaos Game` in `Sierpinski` mode (or views the side-by-side comparison)
- **THEN** all three produce matching Sierpinski geometry, and changing vertices, step ratio, selection rule, or PRNG seed deterministically updates the Chaos Game cloud

#### Scenario: Growing and editing the Barnsley Fern reproducibly
- **WHEN** a visitor switches to `Barnsley Fern`, watches points accumulate, modifies an affine coefficient or probability, and clicks `Reset Fern`
- **THEN** the edited transform visibly reshapes the fern, using the same PRNG seed reproduces identical point coordinates across runs, and `Reset Fern` restores the canonical Barnsley Fern parameters

### Requirement: Readable shareable URLs, KaTeX Mathematical Insight, and accessible mobile layouts
Every `/fractals/*` workbench SHALL generate strictly validated human-readable share URLs (`<= 1,800` chars, encoding both cameras in linked mode and PRNG seeds), render expandable KaTeX `Mathematical Insight` (noting the main cardioid equals the `R = r = 1/4` epicycloid), provide `<dialog>` fullscreen, maintain zero horizontal overflow at `320px`/`390px` with `>= 44px` touch targets, and honor `prefers-reduced-motion` and hidden tabs.

#### Scenario: Round-tripping valid share URLs and rejecting invalid parameters
- **WHEN** a visitor copies a share link from any `/fractals/*` workbench (including linked dual cameras or a seeded Chaos Game / Fern) and opens it, or navigates to a URL with unknown, duplicate, out-of-range, or oversized parameters
- **THEN** valid URLs restore the exact configuration and camera framing, while invalid URLs fall back cleanly to the default preset and announce an accessible `role="alert"` error

#### Scenario: Mobile 320px/390px ergonomics, keyboard focus, and reduced motion
- **WHEN** a visitor opens `/fractals/mandelbrot-julia`, `/fractals/orbits`, or `/fractals/geometry` on a `320x720` or `390x844` touch viewport or with `prefers-reduced-motion: reduce`
- **THEN** every route renders with zero horizontal overflow, interactive controls meet `>= 44px` touch targets with visible keyboard focus rings, `touch-action: none` applies only to interactive canvases, and no animation auto-starts under `prefers-reduced-motion: reduce`
