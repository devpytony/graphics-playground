# Add the Rasterization experiment

## Why

Graphics Playground currently explores continuous mathematical curves. Adding Rasterization reveals the fundamental bridge between continuous mathematics and discrete displays: how a straight line becomes individual pixels through Bresenham's integer decisions, how many straight lines create emergent curves, and how geometric clipping restricts segments to both rectangular and convex polygonal viewports.

## What Changes

- **Multi-module experiment discovery (BREAKING navigation link target and family routes):**
  - Add `/experiments` as the single experiments page and point the top navigation `Experiments` link to `/experiments` instead of `/curves`. The page shows every experiment in one place, grouped into `Mathematical Curves` (`Epicycloid`, `Epitrochoid`), `Rasterization` (`Line Drawing`, `Line Clipping`), and `Coming next` sections.
  - **Changed public routes:** `/curves` no longer renders a separate Mathematical Curves list page and instead redirects to `/experiments#curves`; `/rasterization` redirects to `/experiments#rasterization`. Direct `/curves/epicycloid` and `/curves/epitrochoid` routes are preserved unchanged.
  - Update the Home catalog cards: move **Rasterization** from `Coming next` to `Available`, link both available families to their `/experiments` sections, promote **3D Playground** to `Coming next`, and keep **Fractal Explorer** as `Planned`.
  - Update the `About` page primary call-to-action link to `/experiments`.
  - Update the `About` page text, the Home `About the project` intro, the page `description` / `og:description` metadata, and the README so they describe both Mathematical Curves and Rasterization.
- **Home showcase and Gallery integration:**
  - Extend the Home `Live experiment` showcase rotation (keeping `Aurora` first) with two Rasterization demonstrations (`String Art` and `Trapezoid Clip`) and add a manual `Next preview` control so visitors and reduced-motion users can browse every featured showcase directly.
  - Add two curated Rasterization presets (`String Art` and `Trapezoid Clip`) to the `Gallery` curated presets section with live-rendered thumbnails and deep links into their respective workbenches.
- **New Rasterization module (`/rasterization/*`):**
  - Add live static preview cards for two sub-experiments to the `Rasterization` section of `/experiments`: **Line Drawing** (`/rasterization/line-drawing`) and **Line Clipping** (`/rasterization/line-clipping`).
  - **Line Drawing workbench:**
    - `Single Line` mode: interactive `y-up` discrete pixel grid (`16`, `32`, `64`, `128`, `256` cells per side), draggable endpoints `A` and `B` plus exact numeric inputs, toggleable grid / coordinates / ideal line / pixels layers, classical integer Bresenham line algorithm (`d = 2*dMinor - dMajor`), neutral next-candidate highlighting for prediction, live step inspector, and 8 curated line presets covering all directions and edge cases.
    - `Multi-Line Art` mode: `String Art` (curve-stitching across intersecting axes) and `Radial Lines` (all octants from a shared center) rasterized through the same integer Bresenham engine, with configurable line density, selectable color palettes, and segment-by-segment animation.
  - **Line Clipping workbench:**
    - `Rectangle` mode (Cohen–Sutherland): draggable segment endpoints `A` and `B`, draggable/resizable axis-aligned window, optional 9-zone `TBRL` region-code overlay, and step-by-step outcode acceptance, rejection, and boundary intersection inspection.
    - `Freeform` mode (Cyrus–Beck): draggable 4-vertex strictly convex quadrilateral (starting directly from the current rectangle corners so visitors can form trapezoids and custom convex quads smoothly), live convexity protection with non-destructive clamping and visual feedback, half-plane / inward-normal step inspection, and shape presets (`Rectangle`, `Trapezoid`, `Parallelogram`, `Diamond`, `Custom Quadrilateral`).
    - Optional `Show Rasterization` overlay distinguishing continuous floating-point geometric intersections on the boundary from discrete Bresenham pixels of the visible segment.
  - **Shared workbench UX:**
    - Opens immediately on a completed example (respecting `prefers-reduced-motion` naturally) with shared transport controls (`Restart`, `Previous Step`, `Play/Pause`, `Next Step`, `Finish`, speed selector, timeline slider).
    - Compact mobile layout keeping the interactive grid and current step explanation visible simultaneously above the fold on `320px–390px` viewports.
    - Human-readable, strictly validated query-parameter share links reproducing scene geometry, layer toggles, and optional paused step state.
    - Expandable KaTeX-powered `Mathematical Insight` panels for both workbenches.
- **Explicitly out of scope:**
  - DDA vs. Bresenham side-by-side comparison, anti-aliasing (Xiaolin Wu), circle/ellipse/polygon-fill rasterization, Wallpaper Studio export for Rasterization, local browser preset saving for Rasterization, 3D rendering, fractals, and GPU/WebGL pipelines.

## Capabilities

### New Capabilities

- `experiment-discovery`: Single sectioned experiments page (`/experiments`) with family redirects, top-level experiment navigation, catalog status progression, Home `Live experiment` showcase rotation across experiment families, and Gallery curated preset integration.
- `rasterization-lab`: Interactive Line Drawing (integer Bresenham and Multi-Line Art) and Line Clipping (Cohen–Sutherland rectangle and Cyrus–Beck freeform convex quadrilateral) workbenches with step-by-step prediction inspection, readable share links, Mathematical Insight, and responsive accessible interaction.

### Modified Capabilities

- None. No formal capabilities existed under `openspec/specs/` prior to this change.

## Impact

- **App shell & discovery:** `src/app/App.tsx`, `src/components/ExperimentCatalog.tsx`, `src/pages/HomePage.tsx`, `src/pages/GalleryPage.tsx`, `src/pages/AboutPage.tsx`, and `src/pages/ExperimentsPage.tsx`; the separate `src/pages/CurvesPage.tsx` list page is removed.
- **New isolated module & pages:** `src/modules/rasterization/` (pure algorithms, presets, URL serialization/validation, Canvas 2D renderers, step playback controller, and workbench UI components) plus `src/pages/LineDrawingPage.tsx` and `src/pages/LineClippingPage.tsx`.
- **Design references:** Proposed vector UI mockups under `openspec/changes/add-rasterization/references/`.
- **Verification:** New Vitest unit test suites covering Bresenham, Multi-Line Art, Cohen–Sutherland, Cyrus–Beck, polygon convexity, playback controller, and URL codec; updated `tests/e2e/shell.spec.ts` and `tests/e2e/presets.spec.ts` plus new Playwright E2E suites for Line Drawing, Line Clipping, share links, and 320px/keyboard/touch accessibility.
