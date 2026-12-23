# rasterization-lab Specification

## Purpose

Provides interactive Line Drawing (integer Bresenham rasterization and Multi-Line Art) and Line Clipping (Cohen–Sutherland rectangular and Cyrus–Beck convex quadrilateral clipping) workbenches with step-by-step inspection, readable share links, and mathematical insight.

## Requirements

### Requirement: Rasterization entry points and workbench switcher
The `/experiments` page SHALL include a `Rasterization` section with preview cards for `Line Drawing` (`/rasterization/line-drawing`) and `Line Clipping` (`/rasterization/line-clipping`), `/rasterization` SHALL redirect to that section, and each workbench SHALL include an internal switcher between both experiments and update `document.title` accordingly.

#### Scenario: Opening the Rasterization section
- **WHEN** a visitor navigates directly to `/rasterization` or opens `/experiments#rasterization`
- **THEN** the application shows `/experiments#rasterization` with the `Rasterization` section heading in view and two interactive cards (`Line Drawing` and `Line Clipping`) with rendered canvas previews

#### Scenario: Switching between Line Drawing and Line Clipping
- **WHEN** a visitor on `/rasterization/line-drawing` activates `Line Clipping` in the workbench header navigation
- **THEN** the application navigates to `/rasterization/line-clipping`, updates the level-1 heading and document title to `Line Clipping`, and marks `Line Clipping` as active

### Requirement: Discrete y-up pixel grid and resolution scaling
Line Drawing SHALL render a square `N × N` grid with `y-up` integer coordinates (`(0, 0)` at bottom-left, valid range `0..N-1`) supporting resolutions `16`, `32`, `64`, `128`, and `256`, rescaling endpoints proportionally by cell center when resolution changes and adapting grid density at high resolutions.

#### Scenario: Proportional geometry preservation across resolutions
- **WHEN** a visitor changes grid resolution from `16` to `32` or `64`
- **THEN** endpoints `A` and `B` remap proportionally via cell-center scaling `round(((c + 0.5) / N_old) * N_new - 0.5)` clamped to `[0, N_new - 1]`
- **AND** the rasterized line and ideal line re-render immediately for the new grid

#### Scenario: Adaptive grid lines and axis labels at 128 and 256
- **WHEN** a visitor selects resolution `128` or `256` with `Grid` and `Coordinates` enabled
- **THEN** the renderer displays major grid intervals and readable spaced axis ticks instead of obscuring pixels with single-cell grid hairlines

#### Scenario: Independent visual layer toggles
- **WHEN** a visitor toggles `Grid`, `Coordinates`, `Ideal line`, or `Pixels` independently
- **THEN** only the toggled visual layer appears or disappears on the canvas without altering endpoints or playback step

### Requirement: Deterministic integer Bresenham line rasterization
In `Single Line` mode, Line Drawing SHALL compute pixels strictly from `A` to `B` using major/minor-axis integer Bresenham (`d0 = 2 * dMinor - dMajor`, choosing straight along the major axis when `d < 0` and diagonal when `d >= 0`), including both endpoints across all 8 octants and degenerate inputs.

#### Scenario: Reference shallow-slope step sequence
- **WHEN** endpoints are set to `A = (2, 2)` and `B = (15, 7)` on a `16 × 16` grid
- **THEN** the algorithm produces 14 inclusive pixels from `(2, 2)` to `(15, 7)` with initial parameters `Δx = 13`, `Δy = 5`, `d0 = -3`
- **AND** the first three decisions select `(3, 2)` (`d = -3 < 0`, updated `d = +7`), `(4, 3)` (`d = +7 >= 0`, updated `d = -9`), and `(5, 3)` (`d = -9 < 0`, updated `d = +1`)

#### Scenario: One-pixel endpoint shift sensitivity
- **WHEN** `A = (2, 4)` and `B` moves from `(15, 4)` to `(15, 5)` on a `16 × 16` grid
- **THEN** the horizontal segment fills all 14 pixels at `y = 4`
- **AND** the shifted segment fills 7 pixels at `y = 4` (`x = 2..8`) and 7 pixels at `y = 5` (`x = 9..15`), changing exactly 7 of 14 pixel positions

#### Scenario: All octants, directions, and single-point line
- **WHEN** endpoints define horizontal, vertical, 45-degree diagonal, steep (`|Δy| > |Δx|`), negative-slope, reversed (`xB < xA`), or identical (`A = B`) points
- **THEN** the rasterizer emits `max(|Δx|, |Δy|) + 1` contiguous 8-connected pixels starting at `A` and ending at `B` (or a single pixel for `A = B`)

### Requirement: Direct endpoint manipulation, exact inputs, and curated Line Drawing presets
Line Drawing `Single Line` mode SHALL allow dragging endpoints `A` and `B` with mouse or touch, entering exact integer coordinates via accessible numeric fields with inline validation, and selecting all 8 curated line presets (`The Perfect Line`, `The Perfect Diagonal`, `The Staircase`, `One Pixel Difference`, `The Steep Climb`, `Going Down`, `Backwards`, `A Single Point`).

#### Scenario: Dragging an endpoint on the canvas
- **WHEN** a visitor drags endpoint handle `A` or `B` to another cell inside the grid
- **THEN** the handle snaps to the nearest valid integer cell `[0, N - 1]` and updates coordinates and pixels immediately

#### Scenario: Rejecting out-of-range coordinate input
- **WHEN** a visitor enters a non-integer or out-of-range value (such as `-1` or `N`) into an endpoint coordinate input and commits
- **THEN** the UI displays an inline error alert and retains the previous valid endpoint coordinate

#### Scenario: Loading curated Line Drawing presets
- **WHEN** a visitor chooses any of the 8 curated line presets from the Presets menu
- **THEN** the workbench applies that preset's grid resolution and endpoints and displays the completed line immediately

### Requirement: Step-by-step prediction and algorithm state inspection in Line Drawing
During paused or animated stepping in `Single Line` mode, the canvas SHALL distinguish already plotted pixels, the current pixel, and up to two neutral next-step candidate cells when a choice exists, while the step inspector SHALL synchronize with the active frame and display step index, current coordinates, `Δx`, `Δy`, decision parameter `d`, and decision explanation.

#### Scenario: Stopping before the first pixel choice at Step 0
- **WHEN** a visitor clicks `Restart` on `(2, 2) → (15, 7)`
- **THEN** playback pauses at Step `0 / 13` with `(2, 2)` highlighted as current and neutral candidate markers on `(3, 2)` and `(3, 3)`
- **AND** the inspector displays `A = (2, 2)`, `Δx = 13`, `Δy = 5`, `d = -3`, and the rule `d < 0 → straight, d ≥ 0 → diagonal` without prematurely plotting `(3, 2)`

#### Scenario: Advancing through consecutive decisions
- **WHEN** a visitor clicks `Next Step` three times from Step 0 on `(2, 2) → (15, 7)`
- **THEN** Step 1 plots `(3, 2)` explaining `d = -3 < 0` and updates `d = +7` with candidates `(4, 2)` and `(4, 3)`
- **AND** Step 2 plots `(4, 3)` explaining `d = +7 >= 0` and updates `d = -9` with candidates `(5, 3)` and `(5, 4)`
- **AND** Step 3 plots `(5, 3)` explaining `d = -9 < 0` and updates `d = +1` with candidates `(6, 3)` and `(6, 4)`

#### Scenario: Unambiguous axis-aligned and single-point lines
- **WHEN** stepping through a horizontal (`Δy = 0`), vertical (`Δx = 0`), or single-point (`A = B`) segment
- **THEN** the canvas shows at most one next-step target (or none for `A = B`) and the inspector states that no diagonal branch choice is required

### Requirement: Multi-Line Art compositions inside Line Drawing
Line Drawing SHALL include a `Multi-Line Art` mode supporting `String Art` (segments connecting evenly spaced ticks across intersecting axes) and `Radial Lines` (rays from center across all octants), rasterizing every segment with the integer Bresenham algorithm, providing line-count, resolution, and palette controls, and stepping one segment per step.

#### Scenario: Playing String Art from first line to emergent curve
- **WHEN** a visitor selects `String Art` and clicks `Restart` followed by `Play` or `Next Step`
- **THEN** the canvas draws one Bresenham line segment per step across the axes until the full emergent curve appears at `Finish`
- **AND** the state inspector displays the active segment index, total segments, and current segment endpoints

#### Scenario: Viewing Radial Lines across all octants
- **WHEN** a visitor selects `Radial Lines` in `Multi-Line Art` mode
- **THEN** the workbench renders symmetric Bresenham rays from the grid center covering all eight octants

#### Scenario: Changing Multi-Line Art palette preserves playback step
- **WHEN** a visitor switches the Multi-Line Art palette (such as `Accent`, `Blue to Amber`, or `Spectrum`) while paused mid-composition
- **THEN** the canvas recolors immediately without resetting the current segment step

### Requirement: Rectangle line clipping with Cohen–Sutherland
In `Rectangle` mode, Line Clipping SHALL clip segment `A → B` against an inclusive axis-aligned window using Cohen–Sutherland 4-bit `TBRL` outcodes (`Top = 1000`, `Bottom = 0100`, `Right = 0010`, `Left = 0001`), dimming outside space, displaying original dashed segment, bright visible segment, intersection markers, optional 9-zone region codes, and inspectable clipping iterations.

#### Scenario: Trivial accept and trivial reject cases
- **WHEN** both `A` and `B` lie inside or on the rectangle (`codeA = 0000` and `codeB = 0000`)
- **THEN** the inspector reports `Accepted` in a single check with zero clipping intersections
- **AND** when `(codeA & codeB) !== 0` the inspector reports `Rejected` (both endpoints share an outside half-plane) with no visible segment

#### Scenario: Both endpoints outside — crossing vs. missing the window
- **WHEN** `A` and `B` are both outside with `(codeA & codeB) === 0` and the segment crosses the rectangle
- **THEN** step-by-step iterations clip each outside endpoint against `T → B → R → L` priority boundaries until the visible interior segment is accepted with two intersection markers
- **AND** when `A` and `B` are both outside with `(codeA & codeB) === 0` and the segment misses the rectangle, clipping updates an endpoint to a boundary intersection and rejects on the subsequent code check

#### Scenario: Showing 9-zone region codes and dragging the rectangle
- **WHEN** a visitor enables `Show Region Codes` and drags the rectangle interior or resize handles
- **THEN** dashed boundary extensions and all nine 4-bit labels (`1001` through `0110`) track the rectangle live while keeping `xMax - xMin >= 2`, `yMax - yMin >= 2`, and all bounds inside `[0, N - 1]`

### Requirement: Freeform convex quadrilateral clipping with Cyrus–Beck
In `Freeform` mode, Line Clipping SHALL clip segment `A → B` against a strictly convex 4-vertex CCW quadrilateral using Cyrus–Beck parametric half-plane clipping with inward normals, supporting direct dragging of all 4 vertices and window translation, non-destructive convexity enforcement, mode transitions, and shape presets (`Rectangle`, `Trapezoid`, `Parallelogram`, `Diamond`, `Custom Quadrilateral`).

#### Scenario: Forming a trapezoid from a rectangle with live updates
- **WHEN** a visitor switches from `Rectangle` to `Freeform` and drags the two top corners inward while leaving segment `A → B` stationary
- **THEN** the initial Freeform vertices match the four rectangle corners seamlessly
- **AND** the visible clipped segment and geometric intersection markers update continuously throughout every drag movement

#### Scenario: Preventing non-convex, self-intersecting, or degenerate vertices
- **WHEN** a visitor drags a vertex or enters numeric coordinates that would violate strict CCW convexity, minimum edge length (`>= 2`), minimum area (`>= 4`), or grid bounds
- **THEN** the polygon retains its last valid convex geometry
- **AND** during dragging a subtle ghost indicator and status message explain that the window must remain convex, while numeric input shows an inline error alert

#### Scenario: Inspecting Cyrus–Beck edge half-plane steps
- **WHEN** a visitor steps through Cyrus–Beck clipping on a trapezoid
- **THEN** each edge step highlights the active polygon edge, its extended half-plane line, its inward normal indicator, the candidate parameter `t`, classification (`Entering`, `Leaving`, or `Parallel`), and the narrowed `[t_enter, t_leave]` interval

#### Scenario: Transitioning Freeform to Rectangle and resetting window
- **WHEN** a visitor switches from `Freeform` back to `Rectangle`
- **THEN** the window converts to the axis-aligned bounding box of the current quadrilateral without moving `A` or `B` and announces the conversion
- **AND** activating `Reset window` restores the default centered rectangle

### Requirement: Clipping boundary inclusivity, edge cases, and rasterization overlay
Line Clipping SHALL treat boundaries inclusively using floating-point tolerance `1e-9` for collinear edge segments, single-vertex touches, parallel rejections, and degenerate `A = B` segments, and SHALL provide a `Show Rasterization` toggle overlaying discrete Bresenham pixels of the visible segment alongside exact geometric intersection markers.

#### Scenario: Collinear boundary segment and single-corner touch
- **WHEN** segment `A → B` lies along a window edge
- **THEN** the overlapping boundary portion is accepted as visible
- **AND** when `A → B` intersects the window at a single corner (`|t_enter - t_leave| <= 1e-9`), the inspector reports a single-point boundary touch and displays the intersection point

#### Scenario: Degenerate single-point segment A equals B
- **WHEN** `A` and `B` have identical coordinates
- **THEN** the segment is reported `Accepted` if the point lies inside or on the window boundary and `Rejected` if strictly outside

#### Scenario: Distinguishing geometric intersections from rasterized pixels
- **WHEN** a visitor enables `Show Rasterization` on a clipped segment with fractional intersections
- **THEN** the canvas renders discrete Bresenham pixel cells for the rounded visible endpoints alongside exact floating-point intersection markers and coordinates in the inspector

### Requirement: Shared step playback transport and editing transitions
Both Rasterization workbenches SHALL open in the completed (`Finish`) state and provide `Restart`, `Previous Step`, `Play/Pause`, `Next Step`, `Finish`, speed selector (`0.25×`–`4×`), and timeline slider controls with predictable transitions on editing, appearance changes, and tab visibility.

#### Scenario: Opening completed and stepping via Restart
- **WHEN** a visitor opens `/rasterization/line-drawing` or `/rasterization/line-clipping` without a `step` query parameter
- **THEN** the workbench displays the completed result (`Finish`) with zero running animations
- **AND** clicking `Restart` jumps to Step 0 in the `Paused` state, while clicking `Play` from `Finish` starts playback from Step 0

#### Scenario: Editing geometry vs. changing visual overlays mid-step
- **WHEN** playback is paused or playing mid-step and the visitor drags or edits segment endpoints or window vertices
- **THEN** the workbench transitions cleanly to the live `Finish` state for the updated geometry
- **AND** when the visitor only toggles visual layers, changes playback speed, or resizes the viewport, the current step index and paused state are preserved

#### Scenario: Pausing automatically when the browser tab becomes hidden
- **WHEN** step playback is running and `document.hidden` transitions to `true`
- **THEN** playback pauses immediately and remains paused when the tab becomes visible until the visitor resumes

### Requirement: Readable shareable URLs with strict validation
Both Rasterization workbenches SHALL encode shareable scenes as canonical human-readable query parameters (including mode, grid size, geometry, non-default layer toggles, and optional `step` only when paused mid-run), copyable via `Share`, and SHALL strictly validate incoming query URLs up to 1,800 characters with safe fallback and alert feedback.

#### Scenario: Round-tripping Line Drawing and Line Clipping share URLs
- **WHEN** a visitor configures a scene (including an optional paused mid-run step) and opens the copied `Share URL`
- **THEN** the workbench restores the exact mode, grid resolution, geometry, visual layers, and step position (or `Finish` when `step` is omitted)

#### Scenario: Handling malformed, non-convex, or oversized share URLs
- **WHEN** a visitor opens a Rasterization route with malformed parameters, out-of-bounds coordinates, a non-convex Freeform polygon, or a URL exceeding 1,800 characters
- **THEN** the workbench displays an accessible `role="alert"` message explaining the fallback and renders the default valid preset

### Requirement: Mathematical Insight, accessibility, and responsive mobile layout
Both workbenches SHALL provide an expandable KaTeX-rendered `Mathematical Insight` panel tailored to the active experiment and live values, enforce WCAG-compliant contrast, `>= 44px` interactive targets, keyboard focus visibility, and fullscreen viewing, and keep the canvas and step explanation simultaneously visible without horizontal scrolling on `320px–390px` viewports.

#### Scenario: Expanding Mathematical Insight with live algorithm equations
- **WHEN** a visitor expands `Mathematical Insight` in Line Drawing or Line Clipping
- **THEN** KaTeX-rendered formulas and live scene values explain slope, discrete error accumulation, and Bresenham's integer decision (in Line Drawing) or 4-bit region codes and Cyrus–Beck parametric half-planes (in Line Clipping)

#### Scenario: Simultaneous canvas and explanation visibility on mobile
- **WHEN** a visitor opens either workbench on a `320 × 720` or `390 × 844` touch viewport
- **THEN** `document.documentElement.scrollWidth` does not exceed `window.innerWidth`
- **AND** both the interactive grid canvas and the active step explanation card appear together within the initial viewport height

#### Scenario: Keyboard navigation and touch hit targets
- **WHEN** a visitor navigates controls via `Tab` or interacts with handles via touch
- **THEN** every button, input, toggle, and handle provides a `>= 44px` interactive target and visible focus indicator without trapping keyboard focus
