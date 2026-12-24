# graphics-3d-lab Specification

## Purpose

Provides an interactive 3D Graphics laboratory powered by a custom CPU software renderer across five workbenches (Cube & Transforms, Camera & Projection, Visibility & Rasterization, Rendering Pipeline with Parallel Vertices, and 3D Compositions), complete with step/time playback, readable shareable URLs, Mathematical Insight, and accessible mobile layouts.

## Requirements

### Requirement: 3D Graphics routes, internal switcher, and explicit pose handoff
The application SHALL expose `/3d/transforms`, `/3d/camera`, `/3d/visibility`, `/3d/pipeline`, and `/3d/scenes` (plus `/3d` redirecting to `/experiments#3d`), render an internal five-tab workbench switcher (`Transforms`, `Camera`, `Visibility`, `Pipeline`, `Scenes`) updating `document.title`, open each workbench in its curated default preset on tab or direct navigation, and support explicit pose handoff buttons (`Inspect in Camera`, `Trace in Pipeline`).

#### Scenario: Switching workbenches via the internal 3D navigation
- **WHEN** a visitor on `/3d/transforms` activates `Camera`, `Visibility`, `Pipeline`, or `Scenes` in the workbench header navigation
- **THEN** the application navigates to the selected `/3d/*` route, updates the level-1 heading and `document.title`, marks the active tab, and loads that workbench's curated default preset

#### Scenario: Explicit pose handoff from Cube & Transforms to Pipeline or Camera
- **WHEN** a visitor rotates the cube in `/3d/transforms`, selects vertex `V5`, and activates `Trace V5 in Pipeline` (or `Inspect in Camera`)
- **THEN** the target workbench opens with the exact transferred pose, projection, and selected vertex encoded in its URL: `Pipeline` receives the full SRT transform, and `Camera`, whose cube stays at the origin with unit scale, receives the rotation
- **AND** clicking `Reset` restores the target workbench's default curated preset

### Requirement: University Assignment first screen and render mode comparison
Opening `/3d/transforms` without query parameters SHALL display the `University Assignment` scene: a stationary angled cube with six distinct face colors, three manual X/Y/Z rotation sliders, direct canvas drag-to-rotate synchronized with sliders, auto-rotate OFF, no grid, axes, or trails, a `Reset` action, in-place render mode switching (`Vertices`, `Wireframe`, `Solid`, `Solid + Wireframe`), and a separate `Triangle Diagonals` toggle.

#### Scenario: Clean University Assignment initial state
- **WHEN** a visitor opens `/3d/transforms` directly
- **THEN** the canvas renders a stationary multicolored cube at the default angled pose with zero running animations and no grid, axes, or vertex trails
- **AND** three manual rotation sliders (`Rotate X`, `Rotate Y`, `Rotate Z`) control orientation and `Reset` restores the initial pose

#### Scenario: Synchronized drag-to-rotate and slider control
- **WHEN** a visitor drags across the cube canvas with mouse or touch, or adjusts the `Rotate X`, `Rotate Y`, or `Rotate Z` slider
- **THEN** the cube rotates live through the custom software renderer and the canvas pose and slider numeric readouts remain synchronized

#### Scenario: Comparing Vertices, Wireframe, Solid, and Triangle Diagonals in one pose
- **WHEN** a visitor rotates the cube to a custom pose and switches across `Vertices`, `Wireframe`, `Solid`, and `Solid + Wireframe`
- **THEN** the exact cube orientation is preserved across every render mode and the topology readout displays `8 vertices · 12 edges · 6 faces (12 triangles)`
- **AND** toggling `Triangle Diagonals` draws the six face diagonals in a visually distinct style separate from the twelve cube edges

### Requirement: SRT transformations, vertex trail, and paired non-commutative order experiment
`/3d/transforms` SHALL provide full SRT controls (`M = T · R · S`: uniform and per-axis scale, manual and automatic rotation, X/Y/Z translation), toggleable world axes, original ghost silhouette, vertex selector `V0–V7` with world-space trail, and a paired `Order Matters` mode running two synchronized cubes (`Rotate → Translate` vs `Translate → Rotate`) with center trajectories and an order swap control.

#### Scenario: Inspecting a vertex coordinate and trail under single-axis rotation
- **WHEN** a visitor enables axes, ghost silhouette, and trail in `Single Cube` mode, selects vertex `V6`, rotates around one axis, and pauses
- **THEN** the canvas renders the world axes, un-transformed silhouette, and vertex trail matching the rotated pose
- **AND** the inspector displays the exact local coordinates `p_local` and transformed world coordinates `p_world = M · p_local` for `V6`

#### Scenario: Comparing Rotate-then-Translate vs Translate-then-Rotate synchronously
- **WHEN** a visitor selects `Order Matters` mode with a non-zero offset perpendicular to the rotation axis and runs synchronized playback
- **THEN** the `Rotate → Translate` cube rotates in place with a stationary center marker while the `Translate → Rotate` cube orbits the world origin along a visible circular center trajectory
- **AND** activating `Swap Order` exchanges the transformation sequences between the two cubes while keeping them synchronized

### Requirement: Perspective versus Orthographic projection comparison
In `Perspective vs Ortho` mode on `/3d/camera`, the application SHALL render identical cubes receding along a grid in side-by-side `Perspective` and `Orthographic` viewports calibrated to equal screen size at the reference depth, let visitors slide a highlighted test cube along the view axis with fixed projection parameters, and compare the projected screen coordinates of the same selected vertex.

#### Scenario: Moving a cube along the view axis under fixed projections
- **WHEN** a visitor moves the test cube farther away along the view axis in `Perspective vs Ortho` mode without changing FOV or orthographic scale
- **THEN** the cube shrinks continuously in the `Perspective` viewport while preserving its exact projected dimensions in the `Orthographic` viewport

#### Scenario: Freezing frame and comparing one vertex across projections
- **WHEN** a visitor selects vertex `Vk` at any test-cube distance and pauses or inspects the frame
- **THEN** both viewports mark `Vk` identically and the inspector displays side-by-side projected screen coordinates and projected edge lengths proving perspective foreshortening versus orthographic invariance

### Requirement: Camera Inspector with observer view and relative motion experiment
`/3d/camera` SHALL default to `Camera Inspector` showing a synchronized external 3D `Observer View` (camera eye/frustum, projection plane with projected outline, cube, and projection rays) alongside the live `Camera View` with triple-linked highlight on the selected vertex, converging vs parallel ray comparison, and an `Object vs Camera` mode demonstrating view-space invariance in a landmark-free scene.

#### Scenario: Synchronized triple highlight across 3D cube, projection plane, and camera frame
- **WHEN** a visitor selects vertex `Vk` in `Camera Inspector` and rotates or moves the cube (or switches `Perspective` to `Orthographic`)
- **THEN** the 3D vertex on the cube, its ray intersection on the projection plane, and its 2D point in the Camera View share the same highlight style and update synchronously
- **AND** switching between `Perspective` and `Orthographic` visibly switches projection rays between converging (through the eye point) and parallel (perpendicular to the projection plane)

#### Scenario: Proving moving the cube equals moving the camera in an isolated scene
- **WHEN** a visitor opens `Object vs Camera` mode, applies a forward shift `+Δz` to the cube, resets, applies the matching shift `-Δz` to the camera, and activates frame comparison
- **THEN** the landmark-free Camera View frames coincide with `0 px` maximum difference and identical view-space coordinates `p_view = V · M · p_local`
- **AND** revealing the external `Observer View` shows the world-space distinction between moving the object and moving the camera

### Requirement: Back-face culling diagnostic with normals and excluded faces
In `Back-face Culling` mode on `/3d/visibility`, the application SHALL let visitors toggle face normal vectors, rotate the cube, and toggle back-face culling ON/OFF while presenting a dedicated diagnostic view and face list that distinguish front-facing kept faces from back-facing excluded faces even when the depth buffer hides visual differences in the final solid frame.

#### Scenario: Inspecting front and culled faces while rotating the cube
- **WHEN** a visitor enables face normals, rotates the cube, and toggles `Back-face Culling` ON and OFF
- **THEN** the diagnostic panel classifies all six cube faces into front-facing (`Kept`) and back-facing (`Culled`) with live view-dot sign and updates the separate front-vs-culled wireframe/diagnostic visualization immediately

### Requirement: Zoomed triangle rasterization and shared diagonal tie-breaking
In `Triangle Rasterization` mode on `/3d/visibility`, the application SHALL divide one projected cube face into two colored triangles sharing a diagonal on a zoomed screen-space (`y-down`) discrete pixel grid, provide step-by-step playback and direct pixel picking, explain inside/outside via edge functions, and enforce the top-left fill rule on the shared diagonal so no pixel is missed or painted twice.

#### Scenario: Stepping through pixel fills and edge-function tests
- **WHEN** a visitor clicks `Restart` and steps forward through `Triangle Rasterization` (or picks a pixel on the zoomed grid)
- **THEN** the inspector displays the sampled pixel center `(px + 0.5, py + 0.5)`, the three edge-function values `E0, E1, E2`, and whether the sample is `Inside` or `Outside`

#### Scenario: Resolving ownership on the shared diagonal
- **WHEN** a visitor activates `Jump to shared diagonal` or selects a pixel whose center lies on the shared diagonal between Triangle 0 and Triangle 1
- **THEN** the top-left fill rule assigns that pixel to strictly one triangle with zero uncovered seam and zero double-overdraw, and the inspector explains which triangle's top/left edge claimed it

### Requirement: Per-pixel depth buffer and side-by-side depth map
In `Depth Buffer` mode on `/3d/visibility`, the application SHALL display two intersecting multicolored cubes paused at a curated angle where disabling the depth buffer reveals a visible occlusion error and enabling it produces the exact intersection seam, paired with a live side-by-side Depth Map and shade legend.

#### Scenario: Toggling depth testing on intersecting cubes
- **WHEN** a visitor opens `Depth Buffer` mode and toggles `Depth Buffer (Z-Buffer)` OFF and ON
- **THEN** with Z-buffer OFF, draw-order overlap errors visibly corrupt the cube intersection; with Z-buffer ON, per-pixel depth comparison resolves the exact intersection seam

#### Scenario: Reading the side-by-side depth map
- **WHEN** `Depth Buffer` mode renders the intersecting cubes
- **THEN** the companion Depth Map displays per-pixel depth shades (`Near = bright`, `Far = dark`) matching the live z-buffer with an explicit shade legend and depth readout for the inspected pixel

### Requirement: Eight-stage Rendering Pipeline inspector from local vertex to pixel ownership
In `Vertex to Pixel` mode on `/3d/pipeline`, the application SHALL step forward and backward across eight stages (`Local → World → View → Clip → Clipping Test → Divide by w → Screen → Triangle & Pixel Ownership`) for a paused cube and selectable vertex, displaying live coordinates, transformations, clip-plane failure explanations when out of frustum, and triangle/z-buffer ownership for a selected screen pixel.

#### Scenario: Stepping a visible vertex through all pipeline stages
- **WHEN** a visitor opens `/3d/pipeline` on the default visible front-facing vertex and steps from Step `0` (`Local`) through Step `6` (`Screen`)
- **THEN** each step displays the exact numeric coordinates, active matrix or operation (`M`, `V`, `P`, frustum check, `/w`, viewport mapping), and synchronized visual representation of that space

#### Scenario: Explaining why an out-of-frustum vertex is clipped
- **WHEN** a visitor shifts the cube so the selected vertex violates `-w <= x_c, y_c, z_c <= w` and inspects Step `4` (`Clipping Test`) and beyond
- **THEN** Step `4` flags the exact failing frustum plane(s) (`Left`, `Right`, `Bottom`, `Top`, `Near`, or `Far`) and subsequent divide/screen stages explain why the clipped vertex does not map directly to an on-screen pixel

#### Scenario: Explaining pixel ownership on a triangle containing the vertex
- **WHEN** a visitor reaches Step `7` (`Triangle & Pixel Ownership`) and selects a pixel inside the highlighted triangle containing the active vertex
- **THEN** the zoomed pixel loupe and inspector highlight the triangle, show its back-face test (`Front`), edge-function inside values, and compare its interpolated depth `z` against competing faces at that pixel to explain why that face painted it

#### Scenario: Preserving the active pipeline stage during live pose edits
- **WHEN** a visitor is inspecting any pipeline stage (such as Step `3` `Clip Space` or Step `4` `Clipping Test`) and adjusts cube rotation, translation, or selected vertex
- **THEN** the pipeline recalculates immediately while staying on the active stage so live coordinate and clipping transitions remain observable

### Requirement: Conceptual parallel vertex transformation visualization
In `Parallel Vertices` mode on `/3d/pipeline`, the application SHALL visually compare highlighting identical independent vertex transformations sequentially (`1` per tick) versus in parallel batches across configurable cube counts `N`, display exact `8N` unique vertex transform counts (with analytical scaling for large `N`), produce identical final frames, and clearly state the conceptual nature of the animation.

#### Scenario: Comparing sequential vs batched highlighting and scaling cube count
- **WHEN** a visitor compares `Sequential` and `Parallel Batch` modes and scales cube count `N` (including analytical large-scene presets such as `1,024` or `10,000` cubes)
- **THEN** both modes produce the exact same rendered geometry while displaying `8N` unique vertex transforms per frame
- **AND** an explicit inline notice states that the animation illustrates parallel independence and does not benchmark CPU versus GPU hardware speed

### Requirement: Four interactive 3D Compositions and Cube Wave showcase
`/3d/scenes` SHALL provide four interactive compositions — `Cube Wave` (default), `Infinite Tunnel`, `Double Helix`, and `Exploded Cube` — rendered by the custom software renderer using deterministic palette face-tone contrast and spacing (without a lighting engine), supporting pattern/palette/speed/camera controls, pause-time inspection, and responsive default grid density (`32 × 32` desktop, `16 × 16` mobile) for `Cube Wave`.

#### Scenario: Exploring Cube Wave patterns and pausing into top-down wireframe view
- **WHEN** a visitor opens `/3d/scenes` (`Cube Wave`), selects `Linear Wave`, `Radial Wave`, `Interference`, or `Spiral`, adjusts amplitude, frequency, speed, or palette, pauses motion, and switches to `Wireframe` and `Top-Down Ortho`
- **THEN** the frozen wave instant `t` is preserved across render-mode and projection changes while individual cubes remain distinguishable

#### Scenario: Auto-orbiting the Cube Wave camera
- **WHEN** `Cube Wave` plays in the default `3/4 Orbit` view
- **THEN** the camera circles the grid smoothly as a function of `t`, and stops while playback is paused, the tab is hidden, or `prefers-reduced-motion` opens the scene paused
- **AND** dragging the canvas, moving an orbit slider, or clearing `Auto-orbit` keeps the camera still, with the cleared toggle shared as `orbit=0`

#### Scenario: Responsive default density on mobile vs explicit share-link density
- **WHEN** a visitor opens `/3d/scenes` without a `grid` parameter on a viewport `< 768px` versus `>= 768px`
- **THEN** `Cube Wave` defaults to `16 × 16` on `< 768px` and `32 × 32` on `>= 768px` (while allowing manual selection among `12`, `16`, `24`, and `32`)
- **AND** when a URL explicitly specifies `grid=32`, the scene honors `32 × 32` with an adaptively capped internal software raster buffer

#### Scenario: Exploring Infinite Tunnel, Double Helix, and Exploded Cube
- **WHEN** a visitor switches to `Infinite Tunnel`, `Double Helix`, or `Exploded Cube`
- **THEN** `Infinite Tunnel` animates concentric rotating wireframe cubes receding in perspective; `Double Helix` provides `Side`, `3/4`, and `Top-Down` camera presets revealing dual helical strands; and `Exploded Cube` separates and reassembles `3 × 3 × 3` sub-cubes with a highlighted piece comparing local radial travel against whole-cube rotation

### Requirement: Readable shareable 3D URLs with strict validation
All five `/3d/*` workbenches SHALL encode shareable scenes as canonical human-readable query parameters (capped at `1,800` characters) reproducing mode, geometry, camera/projection settings, non-default layers, selected vertex/pixel, and paused `step` or `t`, and SHALL strictly validate incoming URLs with safe fallback to the default preset and an accessible `role="alert"` message.

#### Scenario: Round-tripping paused and configured 3D scenes across devices
- **WHEN** a visitor configures a scene on any `/3d/*` route (including a paused `Pipeline` step, `Camera Inspector` vertex, or paused `Cube Wave` moment `t`) and opens the copied `Share URL`
- **THEN** the workbench restores the exact mode, transform/camera/wave parameters, selection, layers, and paused frame

#### Scenario: Rejecting malformed, out-of-range, duplicate, or oversized 3D URLs
- **WHEN** a visitor opens a `/3d/*` route with unknown parameters, duplicate keys, non-numeric or out-of-range values, invalid enums, or a URL exceeding `1,800` characters
- **THEN** the workbench renders the valid default preset and displays a visible `role="alert"` fallback message

### Requirement: Mathematical Insight, accessibility, reduced motion, and 320px mobile layout
All five `/3d/*` workbenches SHALL provide an expandable KaTeX `Mathematical Insight` panel synced to live scene values, `<dialog>` fullscreen fallback, `>= 44px` interactive targets, keyboard equivalents for every drag/pick action, `touch-action: none` scoped strictly to canvases, zero horizontal overflow on `320 × 720` and `390 × 844` viewports with stage and live inspector visible together, and full `prefers-reduced-motion` and tab-visibility pause compliance.

#### Scenario: Expanding live Mathematical Insight across 3D workbenches
- **WHEN** a visitor expands `Mathematical Insight` on any `/3d/*` workbench
- **THEN** KaTeX-rendered matrices, vectors, and formulas display live values for the current frame (such as `M = T · R · S`, `p_clip = P · V · M · p_local`, projection equations, edge functions, or wave formulas)

#### Scenario: Mobile 320px/390px responsiveness, keyboard access, and reduced motion
- **WHEN** a visitor opens any `/3d/*` workbench on a `320 × 720` or `390 × 844` touch viewport or with `prefers-reduced-motion: reduce` enabled
- **THEN** `document.documentElement.scrollWidth` does not exceed `window.innerWidth`, the 3D stage and compact live inspector appear together within the initial viewport height, every interactive control provides a `>= 44px` target and visible keyboard focus indicator, and animated scenes open paused on a curated frame with zero running animations (and pause automatically if `document.hidden` becomes `true`)
