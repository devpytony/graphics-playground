# Add the 3D Graphics module

## Why

Graphics Playground currently explores continuous 2D mathematical curves and discrete 2D line rasterization and clipping. Adding **3D Graphics** completes the bridge from eight 3D points to pixels on a flat screen: visitors inspect every transformation, projection ray, culling test, z-buffer comparison, and vertex-to-pixel pipeline stage inside a custom educational software renderer, then experience how the exact same cube primitive composes into expressive motion art such as a `32 × 32` Cube Wave.

## What Changes

- **Multi-module experiment discovery updates (route additions and catalog progression):**
  - **Renamed and promoted catalog family:** Rename `3D Playground` to **3D Graphics** across the Home catalog, `/experiments`, `About`, `Gallery` captions, `index.html` metadata, and `README.md`. Move **3D Graphics** to `Available` linking to `/experiments#3d`, and promote **Fractal Explorer** from `Planned` to `Coming next`.
  - **New public routes & family redirect:** Add `/3d/transforms`, `/3d/camera`, `/3d/visibility`, `/3d/pipeline`, and `/3d/scenes`. Add `/3d` redirecting (`replace`) to `/experiments#3d` matching `/curves` and `/rasterization`. Expand top-level `Experiments` active matching to include `/3d*`. All existing `/`, `/experiments`, `/curves/*`, `/rasterization/*`, `/gallery`, and `/about` routes remain intact.
  - **Sectioned `/experiments` layout:** Add a `3D Graphics` section (`id="3d"`) between `Rasterization` and `Coming next` with five live-rendered preview cards (`Cube & Transforms`, `Camera & Projection`, `Visibility & Rasterization`, `Rendering Pipeline`, and a full-width featured `3D Compositions` card).
  - **Home showcase and Gallery integration:**
    - Extend the Home `Live experiment` featured rotation (keeping `Aurora` pinned at index `0`) with two 3D Graphics showcases: `Cube Wave` and `Infinite Tunnel`.
    - Append all four curated 3D compositions (`Cube Wave`, `Infinite Tunnel`, `Double Helix`, `Exploded Cube`) to `/gallery` `Curated presets` (18 curated presets total: 12 Curves, 2 Rasterization, 4 3D Graphics) with live-rendered thumbnails and deep links while preserving existing Curves, Rasterization, and local saved curve presets unchanged.
- **New 3D Graphics module (`src/modules/graphics3d/`) powered by a custom CPU software renderer (zero new runtime npm dependencies):**
  - **Custom inspectable software 3D renderer:** Right-handed 3D math (`+X` right, `+Y` up, `+Z` toward viewer, column vectors, `M = T · R · S`, `p_clip = P · V · M · p_local`), 6-plane clip-space testing and homogeneous near-plane clipping (`-w <= x, y, z <= w`), back-face culling, top-left-rule edge-function triangle rasterizer with per-pixel `Float32Array` depth buffer (`z_buf ∈ [0, 1]`), live depth-map visualization, and a crisp DPR-aware Canvas 2D overlay layer.
  - **1. Cube & Transforms (`/3d/transforms`):**
    - Opens on the clean **University Assignment** scene: stationary angled cube with six distinct face colors, three manual X/Y/Z rotation sliders, direct canvas drag-to-rotate synced with sliders, auto-rotate OFF, no grid/trails/decorative effects, and `Reset`.
    - In-place render mode switcher (`Vertices`, `Wireframe`, `Solid`, `Solid + Wireframe`) plus a separate `Triangle Diagonals` toggle distinguishing the 12 cube edges from the 6 face diagonals (`8 vertices · 12 edges · 6 faces / 12 triangles`).
    - Expandable/accessible full SRT controls (uniform/per-axis Scale, Rotate X/Y/Z + auto-rotate, Translate X/Y/Z), axes, original ghost silhouette, vertex selector `V0–V7` with world-space vertex trail, and an explicit `Inspect in Camera →` / `Trace V{k} in Pipeline →` pose-transfer action.
    - **Order Matters** paired mode: two side-by-side synchronized cubes with identical non-zero offset and angle comparing `Rotate → Translate` (`M = T · R`, stationary center) against `Translate → Rotate` (`M = R · T`, circular orbit around origin), center trajectories, and order swap.
  - **2. Camera & Projection (`/3d/camera`):**
    - **Camera Inspector** *(default)*: synchronized dual viewport showing an external 3D **Observer View** (camera eye/frustum, projection plane with projected outline, cube, and projection rays) alongside the live **Camera View**. Selecting any vertex `V0–V7` highlights the 3D vertex, its projection-plane intersection, and its 2D frame point identically and synchronously; toggle `Perspective` (converging rays) vs `Orthographic` (parallel rays).
    - **Perspective vs Ortho**: side-by-side receding grid with identical reference cubes plus a movable test cube sliding along the view axis with fixed projection parameters and synchronized vertex comparison.
    - **Object vs Camera**: isolated landmark-free Camera View proving moving the cube by `+Δz` toward the camera produces the exact same frame (`0 px` delta) as moving the camera by `-Δz` toward the cube, with a toggleable Observer View explaining why `V · M` stays invariant.
  - **3. Visibility & Rasterization (`/3d/visibility`):**
    - **Back-face Culling**: toggleable face normals, manual/auto rotation, culling toggle, and dedicated front-vs-culled diagnostic view + face table so excluded back faces remain observable even when the depth buffer hides the difference in the final image.
    - **Triangle Rasterization**: one cube face split along its shared diagonal into two triangles projected onto a zoomed discrete screen-space (`y-down`) pixel grid with step-by-step playback and pixel picking explaining inside/outside edge-function tests and top-left tie-breaking on the shared diagonal.
    - **Depth Buffer**: two intersecting multicolored cubes at a curated angle where disabling the depth buffer exhibits an unmistakable overlap error and enabling it restores the clean intersection seam, paired with a side-by-side live Depth Map and shade legend.
  - **4. Rendering Pipeline (`/3d/pipeline`):**
    - **Vertex to Pixel** *(default)*: 8-step discrete pipeline (`Local → World → View → Clip → Clipping Test → Divide by w → Screen → Triangle & Pixel Ownership`) with forward/backward stepping, live coordinate and transformation readouts, explicit clip-plane failure explanations for out-of-frustum vertices, and an interactive zoomed pixel loupe explaining triangle inside-testing and z-buffer winning face ownership for a selected pixel.
    - **Parallel Vertices**: conceptual comparison highlighting independent vertex transformations sequentially (`1` at a time) vs in parallel batches across `N` cubes (`8N` unique vertex transforms per frame, analytical calculator for large `N`), demonstrating identical final frames with an explicit notice that animation timing is conceptual rather than a CPU-vs-GPU benchmark.
  - **5. 3D Compositions (`/3d/scenes`):**
    - Four interactive scenes using deterministic palette face-tone contrast (no lighting engine) and spacing so individual cubes stay clearly distinguishable: **Cube Wave** *(default, dark canvas, `Linear Wave` / `Radial Wave` / `Interference` / `Spiral`, amplitude/frequency/speed/palette, `32 × 32` desktop / `16 × 16` mobile default grid, smooth orbit, pause + switch to wireframe and orthographic top-down)*, **Infinite Tunnel**, **Double Helix** (side/3/4/top views), and **Exploded Cube** (`3 × 3 × 3` sub-cubes with single-piece tracking vs whole-composition spin).
  - **Shared workbench UX:** Human-readable strictly validated query-parameter share links (up to 1,800 characters, encoding geometry/settings and paused `step` or `t`), expandable KaTeX `Mathematical Insight`, `<dialog>` fullscreen fallback, `>= 44px` touch targets, full keyboard accessibility, `320px` zero-overflow responsiveness, and `prefers-reduced-motion` support.
- **Explicitly out of scope:**
  - External 3D engines (Three.js, Babylon.js, etc.), WebGL/WebGPU GPU rendering, 3D model import (OBJ/glTF), texture mapping, physics simulation, lighting/shading/shadows (Lambert/Phong/PBR), ray tracing, real hardware CPU-vs-GPU benchmarks, neural network labs, Wallpaper Studio export for 3D scenes, and browser `localStorage` preset saving for 3D scenes.

## Capabilities

### New Capabilities

- `graphics-3d-lab`: Interactive 3D Graphics laboratory powered by a custom CPU software renderer across five workbenches (`Cube & Transforms`, `Camera & Projection`, `Visibility & Rasterization`, `Rendering Pipeline` + `Parallel Vertices`, and `3D Compositions`) with step/time playback, readable shareable URLs, KaTeX Mathematical Insight, and responsive keyboard/touch accessibility.

### Modified Capabilities

- `experiment-discovery`: Rename `3D Playground` to `3D Graphics` and promote it to `Available` (with `Fractal Explorer` promoted to `Coming next`), add `/3d` family redirect and `/3d/*` active navigation, add the `3D Graphics` section to `/experiments`, add `Cube Wave` and `Infinite Tunnel` to Home `Live experiment`, and add all four curated 3D compositions to `/gallery`.

## Impact

- **App shell & discovery:** `src/app/App.tsx`, `src/components/ExperimentCatalog.tsx`, `src/pages/HomePage.tsx`, `src/pages/ExperimentsPage.tsx`, `src/pages/GalleryPage.tsx`, `src/pages/AboutPage.tsx`, `index.html`, and `README.md`.
- **New isolated module & pages:** `src/modules/graphics3d/` (pure 3D math, software clipping/rasterizer/pipeline engine, artistic scene generators, presets, URL share codec, playback controllers, and workbench UI components) plus five lazy-loaded pages (`ThreeDTransformsPage.tsx`, `ThreeDCameraPage.tsx`, `ThreeDVisibilityPage.tsx`, `ThreeDPipelinePage.tsx`, `ThreeDScenesPage.tsx`).
- **Design references:** Proposed desktop and mobile vector UI mockups under `openspec/changes/add-3d-graphics/references/`.
- **Verification:** New Vitest unit suites for 3D math, clipping, top-left edge-function rasterizer, z-buffer, back-face culling, 8-stage pipeline trace, scene generators, presets, animation clock, and URL codec; updated `tests/e2e/shell.spec.ts` and `tests/e2e/presets.spec.ts` plus new Playwright E2E suites covering all five 3D workbenches, Camera Inspector, Rendering Pipeline pixel ownership, Cube Wave, share URLs, and 320px/keyboard/touch/reduced-motion accessibility.
