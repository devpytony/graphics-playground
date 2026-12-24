# Design: 3D Graphics Module & Software Renderer

## Context

Graphics Playground is a static React 19 + TypeScript + Vite SPA built on a shared dark-theme monospace design system (`src/styles/tokens.css`, `src/styles/base.css`, `src/styles/workbench.css`). Its existing `Mathematical Curves` (`src/modules/curves/`) and `Rasterization` (`src/modules/rasterization/`) modules establish the repository's engineering blueprint: pure framework-free mathematical modules tested in Vitest, DPR-aware Canvas 2D stages with `<dialog>` fullscreen fallback, compact live inspectors directly beneath the stage, expandable KaTeX `Mathematical Insight`, strictly validated human-readable URL share codecs, and Playwright E2E verification across desktop, `320px`/`390px` touch, keyboard focus, `200%` text scaling, and `prefers-reduced-motion`.

See [proposal.md](proposal.md) for motivation and scope, and the delta specifications in [specs/experiment-discovery/spec.md](specs/experiment-discovery/spec.md) and [specs/graphics-3d-lab/spec.md](specs/graphics-3d-lab/spec.md) for behavioral contracts.

## Goals / Non-Goals

**Goals:**
- Build a clean, zero-dependency CPU software 3D renderer inside `src/modules/graphics3d/` where every transformation, clip test, back-face test, edge-function pixel test, and depth-buffer comparison is mathematically pure, inspectable, and unit-tested in Vitest.
- Deliver five cohesive workbenches (`/3d/transforms`, `/3d/camera`, `/3d/visibility`, `/3d/pipeline`, `/3d/scenes`) plus catalog/Home/Gallery integration without regressing `Mathematical Curves`, `Rasterization`, `Gallery`, or `Wallpaper Studio`.
- Sustain smooth desktop animation for `32 × 32` `Cube Wave` (1,024 cubes, up to 6,144 visible triangles) via zero-allocation typed arrays while staying crisp and responsive on `320px–390px` mobile devices.
- Keep zero new runtime npm dependencies (reusing React, React Router, KaTeX, and Canvas 2D).

**Non-Goals:**
- External 3D engines (Three.js, Babylon.js, etc.), WebGL/WebGPU GPU rendering, shader pipelines, or hardware CPU-vs-GPU benchmarking.
- Lighting/shading/shadow engines (Lambert, Phong, PBR), texture mapping, 3D model file import, physics, or ray tracing.
- Adding Wallpaper Studio export or `localStorage` saved presets for 3D Graphics.
- Refactoring `src/modules/curves/` or `src/modules/rasterization/` internals (apart from extracting or reusing small shared CSS/layout patterns without changing their behavior).

## Decisions

### 1. Five-Workbench Information Architecture, Routes, and Explicit Pose Handoff

- **Naming & Routes:**
  - Rename `3D Playground` to **3D Graphics** across `ExperimentCatalog.tsx`, `ExperimentsPage.tsx`, `GalleryPage.tsx`, `AboutPage.tsx`, `HomePage.tsx`, `index.html`, and `README.md`. Promote `Fractal Explorer` to `Coming next`.
  - Expose five lazy-loaded workbenches under `/3d/*` with an internal five-tab switcher (`.curve-nav`):
    1. `/3d/transforms` (`Transforms` — **Cube & Transforms**): default entry (`University Assignment`), render mode comparison (`Vertices`, `Wireframe`, `Solid`, `Solid + Wireframe`, `Triangle Diagonals`), full SRT + vertex trail, and paired `Order Matters` (`R → T` vs `T → R`).
    2. `/3d/camera` (`Camera` — **Camera & Projection**): `Camera Inspector` (default), `Perspective vs Ortho`, and `Object vs Camera` relative motion.
    3. `/3d/visibility` (`Visibility` — **Visibility & Rasterization**): `Back-face Culling`, `Triangle Rasterization`, and `Depth Buffer`.
    4. `/3d/pipeline` (`Pipeline` — **Rendering Pipeline**): 8-stage `Vertex to Pixel` inspector (default) and `Parallel Vertices`.
    5. `/3d/scenes` (`Scenes` — **3D Compositions**): `Cube Wave` (default), `Infinite Tunnel`, `Double Helix`, and `Exploded Cube`.
  - Add `/3d` redirecting (`<Navigate to="/experiments#3d" replace />`) and expand top-nav `Experiments` active matching to `/^\/(experiments|curves|rasterization|3d)(\/|$)/`.
  - On `/experiments#3d`, display the four educational workbenches in the standard 2-column `.curve-grid` (`2 × 2`) followed by a full-width featured `3D Compositions` card (`grid-column: 1 / -1` on desktop) previewing `Cube Wave`.
- **Explicit Pose Handoff (no implicit cross-tab state leakage):**
  - Opening any `/3d/*` workbench directly or via the 5-tab header switcher always loads its clean, curated default preset so every experiment starts in a predictable pedagogical state.
  - Inside `Cube & Transforms` and `Camera Inspector`, explicit action links (`Inspect in Camera →`, `Trace V{k} in Pipeline →`) serialize the active cube pose (`rx, ry, rz`, SRT, projection, selected vertex `v`) into a canonical query URL for the target workbench. Clicking `Reset` on the destination restores its default preset.
- **Home `Live experiment` and `/gallery` Integration:**
  - Pin `Aurora` at index `0` of Home `Live experiment`; interleave all three modules in an 8-item rotation: `[Aurora, Cube Wave, String Art, Golden Orbit, Infinite Tunnel, Trapezoid Clip, Sakura, Prism]`.
  - 3D showcase items run for a deterministic cycle (`5,000 ms` active animation) before dwelling (`1,650 ms`) and advancing; under `prefers-reduced-motion: reduce` they render a static curated frame at `t0` with `Play preview` available.
  - Append all four 3D compositions (`Cube Wave`, `Infinite Tunnel`, `Double Helix`, `Exploded Cube`) to `/gallery` `Curated presets` (18 cards total), each rendered inside an `IntersectionObserver`-gated `ThreeDPreviewCanvas`.
- **Alternative considered:** Grouping all 6 experiments into a single monolithic `/3d` workbench or splitting into 7+ separate pages. Rejected because 1 page overloads mobile tabs and URL schemas, while 7+ pages fragment `/experiments` and `.curve-nav`. Five workbenches balance pedagogy, clean URLs, and 2×2 + hero symmetry.
- **Alternative considered:** Automatically carrying cube pose across every workbench tab via React context. Rejected because switching from an arbitrary translated cube into `Depth Buffer` or `Camera Inspector` could push geometry off-camera; explicit URL handoff buttons preserve predictability and shareability simultaneously.

### 2. Right-Handed Column-Vector 3D Math and Canonical Cube Geometry (`math/`, `engine/geometry.ts`)

- **Coordinate System & Matrix Conventions:**
  - Right-handed 3D space (`+X` right, `+Y` up, `+Z` toward viewer; camera looks down `-Z`).
  - Column vectors: `p_clip = P · V · M · p_local`, stored internally as column-major `Float32Array(16)` (`m[col * 4 + row]`) with a `mat4At(m, row, col)` accessor for KaTeX formatting so matrices display in standard textbook orientation.
  - **SRT composition:** `M = T · R · S`, where `R = R_z(θ_z) · R_y(θ_y) · R_x(θ_x)` (angles in degrees in UI/URL, converted to radians internally).
  - **Non-commutative Order Matters:** `Rotate → Translate` uses `M_RT = T(d) · R(θ)` (cube center stays fixed at `d`); `Translate → Rotate` uses `M_TR = R(θ) · T(d)` (cube center orbits world origin on a circle of radius `|d|`).
  - **View matrix (`lookAt`):** Orthonormal camera basis `(right, up, forward)` where `forward = normalize(eye - target)` points along `+Z_view`, mapping world points into camera space with camera at `(0, 0, 0)` looking along `-Z_view`.
  - **Perspective projection (`perspective`):** Symmetric frustum `(fovY, aspect, near > 0, far > near)` mapping `z_view ∈ [-near, -far]` to OpenGL clip space `-w_c <= x_c, y_c, z_c <= w_c` with `w_c = -z_view`.
  - **Orthographic projection (`orthographic`):** Maps `[-halfW, +halfW] × [-halfH, +halfH] × [-near, -far]` to `[-1, +1]³` with `w_c = 1`.
  - **Viewport / Screen Space (`y-down`):** Maps NDC `(x_ndc, y_ndc, z_ndc) ∈ [-1, +1]³` to framebuffer coordinates:
    - `x_s = (x_ndc + 1) * 0.5 * W`
    - `y_s = (1 - y_ndc) * 0.5 * H` (explicitly explained in Step 6 and `Mathematical Insight` as the transition from `y-up` 3D math to top-left `y-down` display buffers)
    - `z_buf = (z_ndc + 1) * 0.5 ∈ [0, 1]` (`0` = near, `1` = far).
- **Canonical Unit Cube (`[-1, +1]³`):**
  - Deterministic vertex indexing `V0..V7`:
    - Back face (`z = -1`): `V0=(-1,-1,-1)`, `V1=(1,-1,-1)`, `V2=(1,1,-1)`, `V3=(-1,1,-1)`
    - Front face (`z = +1`): `V4=(-1,-1,1)`, `V5=(1,-1,1)`, `V6=(1,1,1)`, `V7=(-1,1,1)`
  - `12` unique cube edges (perimeter of the 6 quads, stored separately from triangle diagonals).
  - `6` outward-CCW faces (`Front +Z`, `Back -Z`, `Right +X`, `Left -X`, `Top +Y`, `Bottom -Y`), each triangulated into 2 outward-CCW triangles (`12` triangles total) with its `6` face diagonals tracked explicitly so `Triangle Diagonals` renders only the interior diagonals separately from the 12 cube edges.
  - Default `University Assignment` pose: `rx = 22°, ry = -32°, rz = 8°` (three clearly visible distinct faces, no symmetry degeneracy; `Reset` restores this exact pose).
  - Six distinct accessible dark-surface face colors:
    - `Front (+Z)`: `#58a8ef` (brand blue)
    - `Right (+X)`: `#ffc284` (brand orange)
    - `Top (+Y)`: `#85cefa` (accent sky)
    - `Left (-X)`: `#d7bcff` (violet)
    - `Back (-Z)`: `#6ee7b7` (mint teal)
    - `Bottom (-Y)`: `#ffa4a4` (coral rose)

### 3. Custom CPU Software Renderer, Clipping, Top-Left Rasterizer, and Z-Buffer (`engine/`)

- **Homogeneous Clipping (`clipper.ts`):**
  - Evaluates all 6 frustum inequalities `-w <= x, y, z <= w` per vertex for Step 4 (`Clipping Test`) diagnostics.
  - Runs Sutherland–Hodgman homogeneous polygon clipping against the near plane (`z + w >= 0`, `EPS = 1e-6`) before every perspective divide — and full 6-plane clipping when clipping triangles against the frustum — preventing division by zero or inverted polygons whenever geometry moves behind or across the near plane.
- **Back-Face Culling (`pipeline.ts`, `rasterizer.ts`):**
  - Computes face visibility rigorously: in Perspective, `dot(faceNormalWorld, eyeWorld - faceCenterWorld) > 0` (exact perspective-correct view vector, never a constant `(0, 0, 1)` shortcut); in Orthographic, `dot(faceNormalView, (0, 0, 1)) > 0`.
  - Cross-checked against 2D screen-space signed area: a front-facing CCW 3D triangle stays visually **counter-clockwise** on screen, and the `y-down` axis makes its signed area negative: `area2 = (x1 - x0)*(y2 - y0) - (y1 - y0)*(x2 - x0) < 0`. When culling is OFF, screen-CW (`area2 > 0`) back-facing triangles swap `(v1, v2)` before rasterization so both sides share one rasterization path.
- **Edge-Function Triangle Rasterizer with Top-Left Fill Rule (`rasterizer.ts`):**
  - For screen-CCW (`y-down`) vertices `(A, B, C)` with `area2Abs = -area2 > 0`:
    - Inward edge function for directed edge `P → Q` at pixel center `X = (px + 0.5, py + 0.5)`:
      `E(P, Q, X) = (P.x - Q.x) * (X.y - P.y) - (P.y - Q.y) * (X.x - P.x)`
    - Top-left predicate for screen-CCW (`y-down`) directed edge `P → Q`:
      `isTopLeft(P, Q) = (Q.y > P.y) || (Q.y === P.y && Q.x < P.x)`
    - Sample `X` is covered iff for all 3 edges `E_i > 0 || (E_i === 0 && isTopLeft_i)`.
    - **Proof on shared diagonal:** Two adjacent triangles sharing edge `(P, Q)` traverse it in opposite directions (`P → Q` vs `Q → P`). For any non-degenerate diagonal, exactly one direction satisfies `isTopLeft`, so every pixel center lying exactly on the shared diagonal belongs to strictly one triangle — zero cracks and zero double-paint.
    - Barycentric weights `λ_0 = E(B, C, X) / area2Abs`, `λ_1 = E(C, A, X) / area2Abs`, `λ_2 = E(A, B, X) / area2Abs` interpolate `z_buf = λ_0 z_0 + λ_1 z_1 + λ_2 z_2` incrementally across scanlines (`E += dE_dx`, `z += dz_dx`).
    - When `depthTest` is enabled, pixel `(px, py)` writes color and updates `depthBuffer[idx] = z` iff `z < depthBuffer[idx]`. When `depthTest` is disabled, triangles paint strictly in draw order, reproducing real overlap/occlusion artifacts on intersecting cubes.
- **Two-Layer Hybrid Software Pipeline (`renderer.ts`):**
  - **Layer 1 (Software Framebuffer):** Pre-allocated reusable `Uint32Array` color buffer, `Float32Array` depth buffer, `ImageData`, and scratch `Float32Array` vertex pools (zero per-frame heap allocations). Internal raster buffer caps its longest dimension at `720px` on desktop (`>= 768px`) and `420px` on mobile (`< 768px`) to guarantee 60 FPS without `3×` Retina over-rasterization.
  - **Layer 2 (DPR-Aware Canvas 2D Overlay):** Drawn cleanly over the software framebuffer for razor-sharp Retina wireframe edges, dashed triangle diagonals, vertex markers, face normals, coordinate axes, frustum/ray schematics, trails, and coordinate labels.
- **Alternative considered:** Rendering solid 3D faces with Canvas 2D `fill()` + Painter's depth sorting. Rejected because Painter's algorithm cannot render intersecting cubes (`Depth Buffer` experiment), cannot produce a real per-pixel `Depth Map`, and hides the actual triangle rasterizer required for `Triangle Rasterization` and `Rendering Pipeline` Step 7.

### 4. Architecture of Hero Components: Camera Inspector, Pipeline Inspector, and Cube Wave

#### A. Camera Inspector (`/3d/camera`)
- **Dual Synchronized Canvas Layout:**
  - **Observer View** (left ~56% on desktop, left 50% on mobile `>= 360px` / compact top-bottom split on `320px`): rendered by `SoftwareRenderer` from an external observer camera (`3/4 View`, `Side YZ`, `Top XZ` presets + drag-to-orbit on Observer View). Displays world axes, camera eye marker, Perspective frustum pyramid or Orthographic viewing box, translucent **Projection Plane** at focal distance `d` with the 2D projected cube outline drawn directly on the 3D plane, the 3D cube, and 8 projection rays (7 muted dashed, active vertex `Vk` bold `--brand-orange`).
  - **Camera View** (right ~44% on desktop): renders the active camera's live output through the exact same `V` and `P` matrices.
  - Compact Observer Views (shorter side below `220px`) reserve the title height: the scene is fitted and centered below `Observer View`, so the `Y` axis and rays never cross the title.
  - **Triple-Linked Highlight:** Active vertex `Vk` is marked with an identical `--brand-orange` ring on (1) the 3D cube in Observer View, (2) the exact ray/plane intersection `P'` on the projection plane, and (3) the 2D screen point in Camera View. Dragging/rotating the cube, moving camera/cube distance, clicking a vertex, or toggling `Perspective ↔ Orthographic` updates all three marks simultaneously.
- **Perspective vs Ortho Mode:**
  - Side-by-side calibrated viewports showing a ground grid + row of identical reference cubes receding along `-Z` + one highlighted movable cube. At reference depth `z_ref = -5`, `orthoHalfHeight = Math.tan(fovY / 2) * |z_ref|`, so both views match pixel-for-pixel at `z_ref` and visibly diverge as the visitor slides `Test Cube Z`.
- **Object vs Camera (Relative Motion) Mode:**
  - Camera View renders on a clean landmark-free `#152635` canvas (no grid, no axes).
  - Provides interactive `Shift Δz` slider (`0` to `2.5`) and mode toggle: `Move Cube (+Δz)`, `Move Camera (-Δz)`, and `Compare Overlay` (computes actual pixel-buffer max-channel delta across both renders, verifying `0 px` difference while displaying identical `p_view = V · M · p_local`).
  - `Show Observer View` toggle (hidden or toggleable for prediction-first flow) reveals the side view proving different world-space objects moved.

#### B. Rendering Pipeline Inspector (`/3d/pipeline`)
- **8-Stage Discrete Pipeline (`Step 0..7` using `StepPlaybackController`):**
  - `Step 0 — Local Space`: unit cube at `(0,0,0)` + local axes + `p_local`.
  - `Step 1 — World Space`: `M = T · R · S`, world axes + ghost local cube + `p_world`.
  - `Step 2 — View Space`: `V = lookAt(...)`, camera-centered axes looking down `-Z` + `p_view` and depth `-z_view`.
  - `Step 3 — Clip Space`: `P`, homogeneous `(x_c, y_c, z_c, w_c)` + clip frustum view highlighting `w_c`.
  - `Step 4 — Clipping Test`: live table of all 6 plane checks (`-w <= x, y, z <= w`) with `Pass` / `Fail` badges; if out-of-frustum, highlights exact failing plane(s) and explains why the vertex is clipped.
  - `Step 5 — Divide by w (NDC)`: `(x_c/w_c, y_c/w_c, z_c/w_c) ∈ [-1, +1]³` plotted in the canonical `[-1, 1]` NDC frame (or explicit `"Skipped — clipped"` explanation if `w_c <= 0` / clipped).
  - `Step 6 — Screen Space`: viewport formula (`y-down`) + full rendered cube with screen pixel crosshair `(x_s, y_s)` and `z_buf`.
  - `Step 7 — Triangle & Pixel Ownership`: selects an active front-facing triangle `T` containing `Vk` (if `Vk` is the single hidden back corner where all 3 incident faces are back-facing, reports this explicitly and offers a one-click jump to front vertex `V6` or toggle culling). Renders the main screen frame with `T` outlined + a **zoomed pixel loupe (`11 × 11` screen cells)** around the chosen interior pixel `(px, py)` (clickable/tappable on the loupe + arrow buttons + default interior pixel where another cube face lies behind `T`). Inspector prints: (1) Back-face check (`Front`), (2) edge functions `E0, E1, E2 >= 0` & barycentrics `(λ0, λ1, λ2)`, and (3) `z_T(px, py) < z_other(px, py)` proving why `T`'s face won the Z-buffer.
- **Edit-on-Stage Rule:** Changing cube rotation, translation, projection, or selected vertex while on any pipeline step recalculates all 8 stages live while **keeping the active step index** so visitors can watch a vertex cross a clip plane in real time.
- **Parallel Vertices Mode (inside `/3d/pipeline`):**
  - Renders `N ∈ {1, 4, 16, 64, 256}` cubes on screen and animates highlighting the `8N` independent vertex transforms either **Sequentially** (`1` vertex/tick) or in **Parallel Batches** (`8 / 16 / 32` vertices/tick) while displaying the identical final cube scene.
  - Includes an **Analytical Scale** strip for large scenes (`1,024` cubes = `8,192` verts/frame; `10,000` cubes = `80,000`; `100,000` cubes = `800,000`) and a prominent conceptual disclaimer: *"Conceptual visualization of independent parallel vertex work — timing is illustrative and does not benchmark CPU vs GPU hardware speed."*

#### C. 3D Compositions & Cube Wave (`/3d/scenes`)
- **Deterministic Face-Tone Contrast (No Lighting Engine):**
  - Each cube's base RGB color `C` comes from the active palette mapped by height/depth/index; face colors apply fixed luminance multipliers (`+Y`: `1.00`, `+X/+Z`: `0.78`, `-X/-Z`: `0.58`, `-Y`: `0.42`) and a `0.78` cube-to-pitch ratio (`22%` gap). Every cube reads clearly in 3D on dark `#0c121a`/`#152635` backgrounds without introducing light sources, shading models, or shadows.
- **Cube Wave Patterns (`grid ∈ {12, 16, 24, 32}`):**
  - For grid index `(ix, iz)` normalized to `u, v ∈ [-1, 1]` and time `t`:
    - `Linear Wave`: `h = sin(freq * u * π - t)`
    - `Radial Wave`: `r = hypot(u, v)`, `h = sin(freq * r * π - t)`
    - `Interference`: `r1 = hypot(u - 0.45, v)`, `r2 = hypot(u + 0.45, v)`, `h = 0.5 * (sin(freq * r1 * π - t) + sin(freq * r2 * π - t))`
    - `Spiral`: `r = hypot(u, v)`, `θ = atan2(v, u)`, `h = sin(freq * r * π + 2 * θ - t)`
  - Responsive default density: `32 × 32` when `window.innerWidth >= 768` and `16 × 16` when `< 768` (unless `grid=` is explicitly specified in the URL, which is always honored with the capped internal raster buffer).
  - Pausing freezes `t`; switching `Solid ↔ Solid + Wireframe ↔ Wireframe` or `Perspective ↔ Orthographic` or camera presets (`3/4 Orbit`, `Low Angle`, `Top-Down Ortho`) re-renders the exact frozen `t` instantaneously.
- **Additional Compositions:**
  - `Infinite Tunnel`: `count ∈ [12, 36]` concentric wireframe cubes receding along `-Z` with cumulative twist, wrapping seamlessly from `z_far` to `z_near` (toggleable `Perspective` vs `Orthographic` reveals why depth scaling creates the tunnel illusion).
  - `Double Helix`: two intertwined helical strands of cubes (`pairs ∈ [10, 28]`, `turns ∈ [1, 3]`, radius) with subtle pair-connector bars and quick `Side`, `3/4`, and `Top-Down` camera presets.
  - `Exploded Cube`: `3 × 3 × 3 = 27` sub-cubes oscillating (or manually scrubbed `0..1`) radially outward from `(0, 0, 0)` while spinning, with a highlighted tracked sub-cube + local trajectory line comparing local piece displacement to whole-cube rotation.

### 5. Playback Controllers & State Transitions

- **Discrete Step Modes (`Triangle Rasterization`, `Rendering Pipeline`, `Parallel Vertices`):**
  - Reuse a pure `StepPlaybackController` pattern (`Restart`, `Prev`, `Play/Pause`, `Next`, `Finish`, timeline slider, speed `[0.25, 0.5, 1, 2, 4]`, `document.hidden` auto-pause).
  - `Rendering Pipeline` opens paused at Step `0` (`Local`) — or URL `step` — ready to step forward/backward immediately (`Prev`/`Next` enabled cleanly).
  - `Triangle Rasterization` opens in completed state (`Finish`) — or URL `step` — matching `Line Drawing`, where `Restart` jumps to Step `0` paused.
- **Continuous Time Modes (`Auto-rotate`, `Order Matters`, `3D Compositions`):**
  - New pure `AnimationClockController` (`src/modules/graphics3d/playback/animationClock.ts`) with injectable clock for Vitest: states `'paused' | 'running'`, continuous time `t` (seconds, quantized to 2 decimals in URLs), `play()`, `pause()`, `restart()`, `stepBy(dt)` (forward/backward frame-step when paused!), `seek(t)`, `setSpeed(multiplier)`, `setHidden(hidden)`.
  - The transport offers `Restart`, `Prev`, `Play/Pause`, `Next`, speed, and a `Timeline` slider that pauses and seeks in `0.01 s` steps. It spans one `5 s` cycle of `Order Matters`, one `6 s` cycle of `Exploded Cube`, and a `10 s` window of the open-ended compositions; later scene times scrub inside their current window. `Prev`/`Next` move by `0.1 s`.
  - `Auto-rotate` of `Cube & Transforms` edits the whole-degree `Rotate Y` angle instead of a clock time; it also stops in a hidden tab, resumes on return, and turns off when the visitor drags the cube or moves a rotation slider.
  - `prefers-reduced-motion: reduce`: continuous animations (`Cube Wave`, `Infinite Tunnel`, `Double Helix`, `Exploded Cube`, `Order Matters`, `Parallel Vertices`) initialize `'paused'` at an expressive curated timestamp `t0` with `Play` enabled for explicit user opt-in.
  - Visual-only edits (render mode, palette, wireframe, projection, camera preset) never reset `t` or resume a paused animation.

### 6. Human-Readable Shareable URL Codec (`sharing.ts`)

Canonical relative URLs strictly validated and capped at `MAX_SHARED_URL_LENGTH = 1800` characters (rejecting unknown keys, duplicate keys, malformed numbers, out-of-range values, and invalid enums with a safe default fallback and `role="alert"`):

| Route | Mode(s) | Canonical Query Parameters (defaults omitted) |
|---|---|---|
| `/3d/transforms` | `single` *(default)*, `order` | `mode`, `rx`, `ry`, `rz`, `sx`, `sy`, `sz`, `tx`, `ty`, `tz`, `render` (`vertices\|wireframe\|solid\|solid-wireframe`), `diag=1`, `axes=1`, `ghost=1`, `trail=1`, `v` (`0..7`), `proj` (`perspective\|orthographic`), `order` (`rt\|tr`), `axis` (`x\|y\|z`), `offset`, `angle` (sweep amplitude `θmax`), `t` *(only when `Order Matters` is paused)* |
| `/3d/camera` | `inspector` *(default)*, `projections`, `relative` | `mode`, `proj`, `fov`, `ortho`, `dist`, `rx`, `ry`, `rz`, `v` (`0..7`), `obs` (`iso\|side\|top`), `dz`, `action` (`cube\|camera\|compare`), `showObs=1` |
| `/3d/visibility` | `culling` *(default)*, `triangle`, `depth` | `mode`, `rx`, `ry`, `rz`, `cull=0`, `normals=0` *(face normals are shown by default)*, `grid` (`16\|20\|24`), `px`, `py`, `zbuf=0`, `step` (`0..grid²−1`, *when the triangle run is paused mid-run*) |
| `/3d/pipeline` | `pipeline` *(default)*, `parallel` | `mode`, `rx`, `ry`, `rz`, `sx`, `sy`, `sz`, `tx`, `ty`, `tz`, `proj`, `v` (`0..7`), `px`, `py`, `step` (stage `0..7`; paused parallel tick `0..ticks`), `exec` (`seq\|batch`), `cubes` (`1\|4\|16\|64\|256`), `batch` (`8\|16\|32`) |
| `/3d/scenes` | `wave` *(default)*, `tunnel`, `helix`, `exploded` | `scene`, `pattern` (`linear\|radial\|interference\|spiral`), `grid` (`12\|16\|24\|32`; omitted = responsive default), `amp`, `freq`, `speed`, `palette` (`oceanic\|blue-amber\|aurora\|spectrum`), `render`, `proj`, `cam` (`orbit\|low\|top\|side`), `yaw`, `pitch`, `orbit=0` *(Cube Wave `3/4 Orbit` auto-orbits by default)*, `count` (tunnel cubes or helix pairs), `twist`, `turns`, `radius`, `explode`, `track=0` *(tracking is on by default)*, `t` *(when paused)* |

Codec rules (`src/modules/graphics3d/sharing.ts`):

- Canonical links omit every value equal to the selected mode's default and every key the selected mode does not use, and emit keys in the table order above. Parsers accept any key listed for the route (values unused by the current mode are kept in memory but dropped on re-share) and reject unknown keys.
- `px`/`py` and `yaw`/`pitch` must appear together. Toggles accept `0` or `1`; integers reject leading zeros, exponents, and fractions; decimal values carry at most two decimals.
- Continuous time `t` is quantized to two decimals; pausing snaps the clock to the quantized value so a shared frame reproduces the paused frame exactly.
- Explicit pose handoff: `Trace V{k} in Pipeline →` transfers the full SRT pose (`rx..tz`, hence the `sx`, `sy`, `sz` pipeline keys), projection, and vertex, opening at stage `0`. `Inspect in Camera →` transfers rotation, projection, and vertex, because the camera workbench orbits a cube fixed at the origin with unit scale.

### 7. Reproducible Scene & Observation Matrix

Every experiment maps directly to a deterministic preset, URL, and testable visual observation. URLs below may spell default values explicitly for readability; each one parses to the same state as the curated preset's canonical link (for example `/3d/transforms?mode=order`), which `presets.ts` stores and the `MATRIX_ALIASES` test verifies:

| Experiment | Curated Preset & Canonical URL | Expected Observable Result |
|---|---|---|
| **First Screen** | `University Assignment` — `/3d/transforms` | Stationary multicolored cube (`rx=22, ry=-32, rz=8`), 3 manual sliders, auto-rotate OFF, zero grid/trails; switching `Vertices → Wireframe → Solid → Solid+Wireframe` keeps pose and distinguishes 12 edges from 6 dashed diagonals. |
| **1. Transforms (Single)** | `Single-Axis Orbit Trace` — `/3d/transforms?rx=0&ry=45&rz=0&axes=1&ghost=1&trail=1&v=6` | Axes, ghost cube, and arc trail of `V6` match exact live `p_world = R_y(45°) · p_local`. |
| **1. Transforms (Order)** | `Order Matters: R·T vs T·R` — `/3d/transforms?mode=order&axis=y&offset=1.4&angle=120` | Left cube (`R → T`) rotates around a stationary center at `(1.4, 0, 0)`; right cube (`T → R`) orbits `(0, 0, 0)` along a visible circle of radius `1.4`. Swapping order exchanges behaviors. |
| **2. Projections** | `Perspective vs Orthographic` — `/3d/camera?mode=projections&dist=7.5&v=6` | Sliding `dist` from `4.5` to `8.5` shrinks the highlighted cube in Perspective while its Orthographic size remains unchanged; frozen vertex readout proves diverging screen coordinates. |
| **3. Camera Inspector** | `Camera Inspector (Perspective)` — `/3d/camera?v=6&proj=perspective` | Observer View shows camera eye, frustum, projection plane, cube, and converging rays; `V6`, its plane intersection `P'`, and Camera View point highlight identically and move synchronously. Switching to `proj=orthographic` makes all rays parallel. |
| **3. Relative Motion** | `Object vs Camera` — `/3d/camera?mode=relative&dz=1.5&action=compare&showObs=1` | Landmark-free Camera Views for `+Δz` cube shift and `-Δz` camera shift match with `0 px` difference while Observer View shows the distinct world-space displacements. |
| **4a. Back-face Culling** | `Back-face Culling` — `/3d/visibility?mode=culling&normals=1&rx=24&ry=-35` | 3 front faces marked `Kept`, 3 back faces marked `Culled` with live normal arrows and separate diagnostic view remaining clear even with Z-buffer active. |
| **4b. Triangle Rasterization** | `Shared Diagonal Split` — `/3d/visibility?mode=triangle&grid=20&step=42` | Zoomed `y-down` grid shows 2 triangles meeting on a diagonal; edge functions prove inside/outside and top-left rule assigns every diagonal pixel to strictly one triangle. |
| **4c. Depth Buffer** | `Intersecting Cubes` — `/3d/visibility?mode=depth` (`zbuf=1`) vs `Overlap Error (Z-Buffer Off)` — `/3d/visibility?mode=depth&zbuf=0` | At curated intersecting pose, `zbuf=0` displays clear face-overlap errors; `zbuf=1` resolves the exact intersection seam alongside the live Depth Map (`Near = bright`, `Far = dark`). |
| **5. Rendering Pipeline** | `Visible V6` (`Vertex to Pixel` mode) — `/3d/pipeline?v=6&step=7` | Stepping `0 → 7` tracks `V6` through `Local → World → View → Clip → Clip Test → /w → Screen → Triangle & Pixel Ownership`; Step 7 zoomed loupe proves face ownership via edge functions and z-buffer comparison. Out-of-frustum preset `Clipped Right` (`/3d/pipeline?tx=4.2&v=6&step=4`) explicitly reports `Right plane` clip failure; `Hidden Corner V0` (`/3d/pipeline?v=0&step=7`) shows a corner whose three faces all face away. |
| **6. Parallel Computing** | `Parallel Vertices` — `/3d/pipeline?mode=parallel&cubes=16&batch=16` | Sequential vs batch highlighting produces the identical 16-cube frame (`128` unique vertex transforms/frame), scales analytically to `1,024` / `10,000` / `100,000` cubes, and displays the conceptual disclaimer. |
| **Gallery: Cube Wave** | `Cube Wave (Radial)` — `/3d/scenes?scene=wave&pattern=radial&palette=oceanic` | Dark background, `32 × 32` desktop / `16 × 16` mobile cubes with distinct face-tone contrast, smooth orbit; pausing and switching to `Wireframe` + `Top-Down Ortho` preserves frozen `t` and cube separability. |
| **Gallery: Tunnel / Helix / Exploded** | `/3d/scenes?scene=tunnel`, `?scene=helix`, `?scene=exploded` | Concentric rotating wireframe tunnel; dual helical cube strands clear in Side & Top-Down views; 27 sub-cubes exploding radially with tracked single piece vs global spin. |

Visibility workbench details (`engine/visibility.ts`):

- `/3d/visibility` opens the `Back-face Culling` preset (culling mode with face normals on); the matrix spelling above restates those defaults. Culling ON marks faces `Kept`/`Culled`; culling OFF marks every face `Drawn` while the diagnostic view keeps the front/back classification visible.
- `Triangle Rasterization` fits the most camera-facing face into the `grid × grid` zoom and snaps the two diagonal endpoints to pixel centers, so the shared diagonal yields exact `E = 0` ties that the top-left rule resolves; one playback step samples one pixel in row-major order.
- `Depth Buffer` draws two intersecting `0.9`-scaled cubes in a fixed `400 × 300` frame (`Cube A` in blue face tones at `(-0.45, -0.1, 0.3)`, `Cube B` in amber face tones at `(0.45, 0.12, -0.3)` with its own `(24°, 20°, 14°)` tilt) in draw order `A → B`, so with the Z-buffer OFF the later Cube B overwrites nearer Cube A pixels. The default depth probe is the `A`-nearer overlap pixel closest to that region's centroid; the Depth Map always visualizes the live buffer, i.e. the last written depth when the test is disabled.

Pipeline workbench details (`engine/pipeline.ts`, `scenes/parallelSim.ts`):

- `Vertex to Pixel` traces the cube through a fixed `400 × 300` Screen Frame (camera at `(0, 0, 6)`, `fovY = 45°`, `near = 1`, `far = 20`); a stage strip `0 Local … 7 Pixel` sits above the stage, and playback advances one stage per second. Preset identity ignores `step` and the inspected pixel, so a clean `/3d/pipeline` reads `Visible V6` at Step `0`.
- Editing rotation, translation, scale, projection, or the tracked vertex keeps the active step; any such edit (including drag-to-rotate) clears an explicitly inspected pixel so the default interior pixel follows the tracked triangle. Presets open at their own step (`Visible V6` and `Hidden Corner V0` at `7`, `Clipped Right` at `4`); `Reset` and mode switches restart at Step `0`.
- At Step `7` a Screen Frame click or a loupe-cell click inspects that pixel (`px`, `py`); at other steps a click on a corner switches the tracked vertex. The context view stays drag-rotatable through Step `4`. A clipped vertex reports `Clipped` at Step `7` even when all of its faces also face away. A hidden corner inside the frustum offers `Jump to V{k}` toward the first visible corner in the order `V6, V7, V5, V2, V4, V3, V1, V0`.
- Step `4` lists all six clip inequalities as `Plane | Inequality | Margin | Result` with the failing plane highlighted in both the table and the frustum view; Step `5` reports `Skipped — clipped by {plane}` for a failing vertex.
- `Parallel Vertices` autoplays at `4 · max(1, N / 16)` ticks per second; with `prefers-reduced-motion` it opens paused at tick `max(1, ⌊ticks / 2⌋)`. Changing execution, `N`, or batch width keeps the progress fraction and the play state. `step` is shared only while paused (the tick) or completed (`ticks`). The conceptual disclaimer is always rendered inline as a note.

Scenes workbench details (`scenes/compositions.ts`, `scenes/cubeWave.ts`):

- Each `Cube Wave` cell scales the unit cube into a column: top face `y_top = A · h`, a shared floor `y_floor = -A - e` (edge `e = 0.78 · pitch`), so a cell at the trough is exactly one cube and the vertex count stays `8N`. Cells with odd `i_x + i_z` darken their palette color by `0.88` (deterministic index tone), keeping neighboring walls separable in `Solid`; the orbit camera frames the whole grid at the maximum amplitude (`fovY = 36°`, distance `18.4`, target `y = -0.3`).
- Composition render modes are `Solid`, `Solid + Wireframe` (background-colored seams), and `Wireframe` (hidden-line); `?render=vertices` is rejected. `Infinite Tunnel` is always a see-through wireframe. Batch edges use a depth-test slack of `1.5` internal-pixel footprints at the edge's view distance instead of a constant window-depth offset, so hidden-line removal holds at every camera distance.
- "Smooth orbit" is the `Auto-orbit` toggle of `Cube Wave` (on by default): the `3/4 Orbit` camera adds `8°/s · t` to its yaw. It is a function of the scene time `t`, so shared moments, speed, pause, hidden tabs, reduced motion, and the Home cycle need no separate timer. Other camera presets and compositions keep a still camera.
- Manual orbiting: dragging maps `yaw -= dx`, `pitch += dy` at `0.5°/px` (whole degrees) on top of the current view, and the orbit sliders set the same angles; both turn `Auto-orbit` off and continue from the angle on screen. The active camera preset stays in `cam`; the tunnel's look direction is clamped to `±20°`. Choosing `3/4 Orbit`, `Back to camera preset`, or `Reset` turns `Auto-orbit` back on. `orbit=0` is shared only for the `3/4 Orbit` view without custom angles.
- The animation clock owns `speed` and `t`; the share link carries the clock speed and `t` only while paused. Switching compositions opens that composition's defaults, including its `1×` speed, and restarts at `t = 0` (or the curated still under reduced motion); presets and `Reset` apply their own speed and restart the same way. Preset identity ignores speed and `t`.
- `Top-Down Ortho` is a toggle action for `Cube Wave`: it sets `cam=top` with the orthographic projection and, when pressed again, returns to `3/4 Orbit` with perspective; neither direction changes `t` or the play state.

Discovery details (`showcase.ts`, `playback/showcaseCycle.ts`):

- The Home rotation is `Aurora → Cube Wave → String Art → Golden Orbit → Infinite Tunnel → Trapezoid Clip → Sakura → Prism`. A 3D item runs one timed `5 s` cycle of its composition clock from `t = 0`, reports `Animating` while running, and then shares the existing `Finished` dwell before advancing. Under reduced motion it shows the curated still frame (`CURATED_SCENE_TIME`); `Play preview` runs one cycle from `t = 0` and does not advance the rotation.
- The 3D parameter summaries are four rows per composition (`Cube Wave`: Pattern, Grid, Cubes, Palette; `Infinite Tunnel`: Cubes, Twist, Projection, Palette). `Grid` follows the viewport default (`32 × 32` / `16 × 16`) unless the preset fixes `grid`.
- Catalog cards and Gallery thumbnails are static software-renderer frames: the four workbench cards show each canonical preset (`Rendering Pipeline` at Step `6`, the NDC → Screen mapping), the featured `3D Compositions` card and the Gallery cards show the curated still frame. Gallery thumbnails render only near the viewport, like the existing curve thumbnails.
- Discovery previews load the software renderer lazily (`LazyShowcasePreviews.tsx`). Palette constants (`engine/colors.ts`) and the reference frame (`engine/frame.ts`) live outside `renderer.ts` and `pipeline.ts`, so the eagerly imported showcase and preset metadata keep the rendering engine out of the main bundle.

### 8. Visual Language, Responsive Layout, and Proposed SVG References

- **Token Continuity (`src/styles/tokens.css`):**
  - Canvas surface `--canvas` (`#152635`), deep gallery/wave backdrop `--background` (`#0c121a`), borders `--border-container` (`#304355`) and `--border` (`#405267`), active pill `--active-surface` (`#1b3648`) with `--accent` (`#85cefa`), active vertex / projection ray / selected pixel `--brand-orange` (`#ffc284`), triangle diagonals & secondary markers `--violet` (`#d7bcff`), clip failures & culled back-face badges `--danger` (`#ffa4a4`).
  - Color is always paired with shape, dash pattern, or text badges (`Kept` / `Culled`, `Pass` / `Fail`, `V0..V7`).
- **Desktop & Mobile (`320px–390px`) Layout:**
  - Desktop uses `.workbench-grid` (stage + compact `ThreeDInspector` + `ThreeDTransport` on left; controls + `Presets` + `Share` on right; full-width `Mathematical Insight` below).
  - Mobile (`<= 49rem`) caps `.three-d-stage` height (`min(calc(100vw - 2.5rem), 46svh)`) so the 3D stage and compact `ThreeDInspector` remain visible together with zero horizontal overflow at `320 × 720` and `390 × 844`:
    - At `390 × 844` each canonical route (`/3d/transforms`, `/3d/camera`, `/3d/visibility`, `/3d/pipeline`, `/3d/scenes`) shows the whole stage and the whole compact inspector above the fold at `scrollY = 0`.
    - At `320 × 720` the shared site header and the two-row workbench tabs push the stage down, so the rule is one viewport height: the stage starts inside the initial viewport and the span from the stage top to the inspector bottom fits within `720px`, so a single scroll to the stage shows both completely.
    - Non-canonical modes (for example Step `7`, `Parallel Vertices`, `Perspective vs Ortho`) keep zero overflow and `>= 44px` targets but may place the inspector below the fold.
    - Dual views sit side by side for a `20rem–30rem` container (`Camera Inspector`, `Back-face Culling`, the pipeline Screen Frame + context view; height `min(68cqi, 46svh)`) and stack below `20rem`; `Depth Buffer` + `Depth Map` always stack on mobile (`min(125cqi, 46svh)`) so the depth legend stays readable.
    - The compact inspector hides static teaching notes at `<= 34rem` (live readouts, badges, and stage legends stay), tightens table rows at `<= 49rem`, and the workbench tabs shrink to two rows at `<= 24rem`.
  - Tab visibility: the continuous `AnimationClockController` pauses on `document.hidden` and resumes only if it was playing; the step-based transports (`Rendering Pipeline`, `Parallel Vertices`, `Triangle Rasterization`) reuse the rasterization `StepPlaybackController`, which stays paused when the tab returns.
  - Every drag/click canvas interaction has a `>= 44px` keyboard-accessible control (rotation sliders, vertex selector `V0–V7`, pixel nudge/preset buttons, camera view presets). `touch-action: none` applies strictly to interactive `<canvas>` elements.
- **Proposed Visual References (not live screenshots):**
  - [Cube & Transforms desktop — University Assignment first screen](references/transforms-university-desktop.svg)
  - [Camera & Projection desktop — Camera Inspector synchronized dual view](references/camera-inspector-desktop.svg)
  - [Visibility & Rasterization desktop — Depth Buffer & Depth Map split](references/visibility-depth-desktop.svg)
  - [Rendering Pipeline desktop — Step 7 Triangle & Pixel Ownership loupe](references/pipeline-inspector-desktop.svg)
  - [3D Compositions desktop — Cube Wave 32×32 showcase](references/cube-wave-desktop.svg)
  - [Mobile 390px layout — Camera Inspector & Pipeline compact view](references/three-d-mobile-390.svg)

### 9. Comprehensive Test Plan

- **Unit Tests (Vitest — `npm run check`):**
  - `math.test.ts`: column-vector matrix multiplication, SRT `T·R·S` vs `R·T` non-commutativity, `lookAt` orthonormality, `perspective` & `orthographic` NDC bounds (`-near → -1`, `-far → +1`), viewport `y-down` mapping.
  - `clipper.test.ts`: 6-plane outcode checks, inside/outside boundary inclusivity, near-plane homogeneous triangle clipping preventing `w <= 0` singularities.
  - `rasterizer.test.ts`: top-left edge-function coverage on two triangles sharing horizontal, vertical, and diagonal edges (asserting `0` gaps and `0` double-overdraw pixels across the entire quad), z-buffer near-wins-over-far on intersecting triangles, draw-order corruption when `depthTest = false`, depth-map normalization, and pixel ownership probe.
  - `pipeline.test.ts`: exact numeric coordinates across Steps `0..7` for default visible vertex `V6`, out-of-frustum clip-plane violation detection, perspective-correct back-face culling dot product vs 2D signed screen area, and `Object vs Camera` view-space invariance (`maxDelta === 0`).
  - `scenes.test.ts`: `Cube Wave` (`12/16/24/32` cube counts, all 4 patterns, deterministic face tones), `Infinite Tunnel`, `Double Helix`, `Exploded Cube` (27 pieces + tracked piece trajectory), and `Parallel Vertices` `8N` accounting.
  - `presets.test.ts`, `sharing.test.ts`, `animationClock.test.ts`: preset validity, canonical URL encode/decode round-trips across all 5 routes, rejection of unknown/duplicate/out-of-range/oversized URLs, and deterministic clock play/pause/scrub/tab-hide behavior.
- **Browser E2E Tests (Playwright — `npm run test:e2e`):**
  - `three-d-transforms.spec.ts`: University Assignment clean load, X/Y/Z sliders + canvas drag sync, `Reset`, render mode switching (`Vertices / Wireframe / Solid / Solid+Wireframe` + `Triangle Diagonals`), SRT vertex trail, `Order Matters` synchronized center vs orbit + `Swap Order`, explicit handoff `Trace in Pipeline`.
  - `three-d-camera.spec.ts`: `Camera Inspector` dual rendered canvases, vertex switch syncing readouts, `Perspective ↔ Orthographic` ray switch, `Perspective vs Ortho` distance invariance check, `Object vs Camera` `0 px` diff verification + Observer View reveal.
  - `three-d-visibility-pipeline.spec.ts`: `Back-face Culling` face classification + toggle, `Triangle Rasterization` step playback & `Jump to shared diagonal`, `Depth Buffer` Z-buffer ON/OFF + Depth Map, `Rendering Pipeline` stepping `0 → 7`, out-of-frustum clip failure readout, Step 7 pixel ownership loupe, pose edit preserving active step, and `Parallel Vertices` scaling + disclaimer.
  - `three-d-scenes.spec.ts`: `Cube Wave` patterns/palettes, pause → `Wireframe` → `Top-Down Ortho` preserving frozen `t`, responsive default density (`32 × 32` desktop vs `16 × 16` mobile) + explicit `grid=32` URL override, `Infinite Tunnel`, `Double Helix` camera presets, `Exploded Cube`, and share URL round-trip + malformed alert fallback across routes.
  - `three-d-a11y.spec.ts`: `320 × 720` and `390 × 844` zero horizontal overflow, stage + live inspector simultaneously visible (above the fold at `390 × 844`, within one viewport height at `320 × 720`), `>= 44px` touch targets with `touch-action: none` only on canvases, keyboard navigation & `<dialog>` fullscreen focus return, `200%` text scaling, `prefers-reduced-motion: reduce` (zero running animations, curated paused frames), and tab-visibility pause.
  - Updated `shell.spec.ts` & `presets.spec.ts`: `/experiments#3d`, `/3d` redirect, Home catalog (`3D Graphics` `Available`, `Fractal Explorer` `Coming next`), Home `Live experiment` stepping to `Cube Wave` & `Infinite Tunnel` (keeping `Aurora` first), `/gallery` 18 curated presets, and zero regressions on Curves / Rasterization / Wallpaper Studio / Saved presets.
- **Release Gate:** `npm run check`, `npm run build`, full `npm run test:e2e`, and Docker Compose Nginx check confirming HTTP 200 on `/3d`, `/3d/transforms`, `/3d/camera`, `/3d/visibility`, `/3d/pipeline`, `/3d/scenes`, and all preserved routes.

## Risks / Trade-offs

- **CPU frame budget for `32 × 32` Cube Wave on mobile Safari / mid-range phones** → Mitigated by zero-allocation typed-array buffers, capping the internal software raster buffer (`<= 720px` desktop, `<= 420px` mobile), back-face culling (halving triangle count), and defaulting mobile viewports `< 768px` to `16 × 16` when `grid` is omitted from the URL.
- **Perspective divide blow-up when cube vertices move behind camera (`w <= 0`)** → Mitigated by mandatory homogeneous near-plane clipping (`z + w >= 0`) before every `/w` divide and explicit clip-failure handling in `Rendering Pipeline` Steps 4–7.
- **Touch scrolling vs. drag-to-orbit on narrow screens** → Mitigated by scoping `touch-action: none` strictly to interactive `<canvas>` elements, capping mobile stage height to `<= 46svh`, and providing full slider/button controls below the fold.
- **Touching tiny vertices or individual pixels on `320px` phones** → Mitigated by pairing canvas picking with `>= 44px` vertex buttons (`V0–V7`), pixel step/nudge buttons, a zoomed `11 × 11` pixel loupe, and quick-jump buttons (`Jump to shared diagonal`).
- **Large module scope for AI-assisted implementation** → Mitigated by decomposing `tasks.md` into eight small, dependency-ordered task groups with mandatory `npm run check` / `npm run test:e2e` gates after each increment.

## Module File Layout

```text
src/
├── app/App.tsx                                  # Add /3d/* routes, /3d redirect, titles, active Experiments nav
├── components/ExperimentCatalog.tsx             # 3D Graphics -> Available (/experiments#3d), Fractal Explorer -> Coming next
├── pages/
│   ├── AboutPage.tsx                            # Describe Curves, Rasterization, and 3D Graphics
│   ├── ExperimentsPage.tsx                      # Add 3D Graphics section (4 educational + 1 featured Cube Wave card)
│   ├── GalleryPage.tsx                          # Append 4 curated 3D compositions (18 total)
│   ├── HomePage.tsx                             # Add Cube Wave and Infinite Tunnel to Live experiment rotation
│   ├── ThreeDTransformsPage.tsx                 # /3d/transforms
│   ├── ThreeDCameraPage.tsx                     # /3d/camera
│   ├── ThreeDVisibilityPage.tsx                 # /3d/visibility
│   ├── ThreeDPipelinePage.tsx                   # /3d/pipeline
│   └── ThreeDScenesPage.tsx                     # /3d/scenes
└── modules/graphics3d/
    ├── types.ts
    ├── math/
    │   ├── vec.ts
    │   ├── mat4.ts
    │   └── math.test.ts
    ├── engine/
    │   ├── geometry.ts
    │   ├── clipper.ts (+ clipper.test.ts)
    │   ├── rasterizer.ts (+ rasterizer.test.ts)
    │   ├── pipeline.ts (+ pipeline.test.ts)
    │   └── renderer.ts
    ├── scenes/
    │   ├── cubeWave.ts
    │   ├── compositions.ts                      # Infinite Tunnel, Double Helix, Exploded Cube
    │   ├── parallelSim.ts
    │   └── scenes.test.ts
    ├── playback/
    │   └── animationClock.ts (+ animationClock.test.ts)
    ├── presets.ts (+ presets.test.ts)
    ├── sharing.ts (+ sharing.test.ts)
    ├── showcase.ts
    └── components/
        ├── ThreeDStage.tsx
        ├── ThreeDPreviewCanvas.tsx
        ├── ThreeDInspector.tsx
        ├── ThreeDTransport.tsx
        ├── ThreeDShareTools.tsx
        ├── ThreeDMathInsight.tsx
        ├── CameraInspectorStage.tsx
        ├── PipelineStage.tsx
        ├── VisibilityStage.tsx
        ├── TransformsControls.tsx
        ├── CameraControls.tsx
        ├── VisibilityControls.tsx
        ├── PipelineControls.tsx
        ├── ScenesControls.tsx
        └── threeD.css
```
