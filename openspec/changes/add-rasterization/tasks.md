# Tasks

## 1. Core Algorithms and Geometry Engine

- [x] 1.1 Create `src/modules/rasterization/types.ts` and `src/modules/rasterization/algorithms/bresenham.ts` implementing `y-up` cell-center resolution rescaling and deterministic major/minor-axis integer Bresenham tracing (`d0 = 2 * dMinor - dMajor`, `d >= 0` diagonal), with `bresenham.test.ts` verifying `(2, 2) -> (15, 7)` exact decision values (`-3, +7, -9, +1`), `(2, 4) -> (15, 4)` vs `(2, 4) -> (15, 5)` changing 7 of 14 pixels, horizontal, vertical, 45-degree diagonal, steep, negative-slope, reversed, single-point, and resolution scaling; verify with `npm run check`.
- [x] 1.2 Create `src/modules/rasterization/algorithms/multiLine.ts` implementing `String Art` (`four-quadrant` and `corner`) and `Radial Lines` using `traceBresenham`, with `multiLine.test.ts` verifying segment counts, grid-bound containment, all-octant coverage, and palette mapping; verify with `npm run check`.
- [x] 1.3 Create `src/modules/rasterization/algorithms/polygon.ts` implementing strict CCW convexity checks, minimum edge length (`>= 2`) and area (`>= 4`) checks, bounded window translation, non-destructive vertex-drag clamping, and `Rectangle <-> Freeform` conversions, with `polygon.test.ts` verifying valid quads, concave/self-intersecting/collinear rejections, clamping, and mode conversions; verify with `npm run check`.
- [x] 1.4 Create `src/modules/rasterization/algorithms/cohenSutherland.ts` (`TBRL` 4-bit outcodes, inclusive bounds) and `src/modules/rasterization/algorithms/cyrusBeck.ts` (CCW inward normals, `EPS = 1e-9`) with unit test suites covering inside, trivial reject, one-endpoint-outside, both-outside crossing vs missing (`(3, 20) -> (12, 29)`), collinear boundary segments, single-corner touches, parallel rejections, degenerate `A = B`, and all 5 Freeform polygon shapes; verify with `npm run check`.

## 2. Presets, Shareable URL Codec, and Step Playback Controller

- [x] 2.1 Create `src/modules/rasterization/presets.ts` defining all 8 Single-Line presets, 3 Multi-Line Art presets, 10 Line Clipping presets, and the 2 featured showcase/gallery descriptors (`String Art`, `Trapezoid Clip`), with `presets.test.ts` verifying every preset validates within bounds, preserves convexity, and produces deterministic traces; verify with `npm run check`.
- [x] 2.2 Create `src/modules/rasterization/sharing.ts` implementing canonical human-readable query-parameter encoding, strict validation (`<= 1,800` chars, coordinate bounds, convexity, optional mid-run `step`), and safe fallback error messages, with `sharing.test.ts` verifying valid round-trips and rejecting malformed, duplicate, out-of-range, non-convex, and oversized URLs; verify with `npm run check`.
- [x] 2.3 Create `src/modules/rasterization/playback/stepController.ts` implementing discrete step playback (`Restart` to Step 0 paused, `Previous Step`, `Play/Pause`, `Next Step`, `Finish`, `seek`, speed multipliers, and tab-visibility pause), with `stepController.test.ts` using a deterministic clock to verify all state transitions; verify with `npm run check`.

## 3. Canvas 2D Renderers and Shared Workbench Primitives

- [x] 3.1 Create `src/modules/rasterization/rendering/gridViewport.ts` implementing DPR-aware `y-up` square projection, cell-center coordinates, pointer-to-cell snapping, `>= 22px` handle hit-testing, and adaptive `16/32/64/128/256` grid/tick cadence, with `gridViewport.test.ts` verifying round-trip coordinate transforms and hit-testing; verify with `npm run check`.
- [x] 3.2 Create `src/modules/rasterization/rendering/lineDrawingRenderer.ts`, `src/modules/rasterization/rendering/lineClippingRenderer.ts`, and `src/modules/rasterization/components/RasterPreviewCanvas.tsx` applying `tokens.css` colors for plotted/current/candidate cells, ideal line, Multi-Line palettes, outside dimming, 9-zone `TBRL` codes, inward normals, exact geometric intersection markers, `Show Rasterization` overlay, and blocked-drag ghost outline; verify with `npm run check`.
- [ ] 3.3 Create shared workbench UI components (`RasterStage.tsx` with `<dialog>` fullscreen fallback and `touch-action: none`, `StepInspector.tsx`, `StepTransport.tsx`, `RasterShareTools.tsx`, `RasterMathInsight.tsx`, and `rasterization.css`) following the proposed desktop and mobile SVG references so the canvas and step explanation appear together above the fold on mobile; verify with `npm run check`.

## 4. Line Drawing Workbench

- [ ] 4.1 Implement `src/modules/rasterization/components/LineDrawingControls.tsx` and `src/pages/LineDrawingPage.tsx` integrating `Single Line` and `Multi-Line Art` (`String Art`, `Radial Lines`), direct mouse/touch endpoint dragging, exact integer inputs with inline validation, resolution rescaling, independent layer toggles, presets, readable share links, and KaTeX `Mathematical Insight`; verify with `npm run check`.
- [ ] 4.2 Add `tests/e2e/rasterization-line-drawing.spec.ts` verifying initial completed load, `Restart` pausing at Step 0 with neutral candidates on `(2, 2) -> (15, 7)`, three consecutive `Next Step` decisions, `One Pixel Difference` preset, resolution change (`16 -> 32 -> 64`), `String Art` and `Radial Lines` playback, share URL restore (including paused step and malformed-URL fallback alert), and `Mathematical Insight`; verify with `npm run test:e2e -- rasterization-line-drawing`.

## 5. Line Clipping Workbench

- [ ] 5.1 Implement `src/modules/rasterization/components/LineClippingControls.tsx` and `src/pages/LineClippingPage.tsx` integrating `Rectangle` (Cohen–Sutherland + `Show Region Codes`) and `Freeform` (Cyrus–Beck + 4 draggable vertices + convexity enforcement with ghost/error feedback), window translation, `Rectangle <-> Freeform` transitions, `Reset window`, `Show Rasterization`, presets, readable share links, and KaTeX `Mathematical Insight`; verify with `npm run check`.
- [ ] 5.2 Add `tests/e2e/rasterization-line-clipping.spec.ts` verifying `Show Region Codes` 9-zone overlay, both-outside crossing vs missing presets, switching `Rectangle -> Freeform` and dragging top vertices into a trapezoid with live updates, blocking non-convex vertex drags and invalid numeric edits with feedback, toggling `Show Rasterization`, converting `Freeform -> Rectangle`, `Reset window`, and share URL round-trip/fallback; verify with `npm run test:e2e -- rasterization-line-clipping`.

## 6. Multi-Module Discovery, Home Showcase, and Gallery Integration

- [ ] 6.1 Create `src/pages/ExperimentsPage.tsx` (`/experiments`) and `src/pages/RasterizationPage.tsx` (`/rasterization`), wire routes, titles, and active `Experiments` nav matching in `src/app/App.tsx`, update `src/components/ExperimentCatalog.tsx` (`Rasterization` -> `Available`, `3D Playground` -> `Coming next`, `Fractal Explorer` -> `Planned`), update `src/pages/AboutPage.tsx` CTA to `/experiments`, and update `tests/e2e/shell.spec.ts` to cover all new and preserved direct routes plus keyboard navigation to `/experiments`; verify with `npm run check && npm run test:e2e -- shell`.
- [ ] 6.2 Extend `src/pages/HomePage.tsx` `Live experiment` rotation with `String Art` and `Trapezoid Clip` (keeping `Aurora` at index 0) plus a `Next preview` button, append `String Art` and `Trapezoid Clip` to `src/pages/GalleryPage.tsx` `Curated presets`, and extend `tests/e2e/presets.spec.ts` to verify initial `Aurora` showcase, stepping with `Next preview` to Rasterization showcases with matching deep links, and Gallery Rasterization thumbnails/links while preserving existing Curves and local saved presets; verify with `npm run check && npm run test:e2e -- presets`.

## 7. Cross-Cutting Accessibility, Responsive, and Release Verification

- [ ] 7.1 Add `tests/e2e/rasterization-a11y.spec.ts` verifying zero horizontal overflow at `320 x 720` and `390 x 844`, simultaneous initial-viewport visibility of the canvas and `StepInspector` on mobile, `>= 44px` interactive touch targets, keyboard fullscreen fallback and focus return, `200%` text scaling, and `prefers-reduced-motion: reduce`; verify with `npm run test:e2e -- rasterization-a11y`.
- [ ] 7.2 Run the full validation gate (`npm run check`, `npm run build`, full `npm run test:e2e`, and Docker Compose Nginx verification confirming HTTP 200 on `/experiments`, `/rasterization`, `/rasterization/line-drawing`, `/rasterization/line-clipping`, and all preserved routes) with zero regressions.

## Workflow follow-up

- Capture real-browser screenshots and motion frames of the implemented workbenches (replacing proposed mockups for verification evidence) and record tested configurations and source revision.
- Run `openspec validate add-rasterization --strict` and archive the change once implementation and review are complete.
