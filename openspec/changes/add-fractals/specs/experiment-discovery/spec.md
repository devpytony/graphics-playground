# Spec Delta

## MODIFIED Requirements

### Requirement: Unified experiments catalog route and navigation
The application SHALL expose `/experiments` as the single experiments page, link top-level `Experiments` navigation to it, and show active state across `/experiments`, `/curves*`, `/rasterization*`, `/3d*`, and `/fractals*`. Family paths `/curves`, `/rasterization`, `/3d`, and `/fractals` SHALL redirect (`replace`) to their `#` anchors on `/experiments`, preserving all direct experiment routes.

#### Scenario: Navigating to Experiments from the header
- **WHEN** a visitor activates the `Experiments` link in the main navigation by click, tap, or keyboard Enter
- **THEN** the application navigates to `/experiments`, renders the level-1 heading `Experiments`, displays all four experiment families, and marks `Experiments` as active

#### Scenario: Active navigation state inside sub-experiments
- **WHEN** a visitor opens `/curves/epicycloid`, `/rasterization/line-drawing`, `/3d/transforms`, or any `/fractals/*` workbench route directly
- **THEN** the route loads with HTTP 200 and the main navigation marks `Experiments` as the active section

#### Scenario: Family paths redirect to their sections
- **WHEN** a visitor opens `/curves`, `/rasterization`, `/3d`, or `/fractals` directly or from an old link
- **THEN** the application replaces the URL with `/experiments#curves`, `/experiments#rasterization`, `/experiments#3d`, or `/experiments#fractals` without adding a history entry
- **AND** scrolls the matching section heading into view, sets the document title to `Experiments`, and marks `Experiments` as active

#### Scenario: Preserved existing workbenches and updated About page
- **WHEN** a visitor navigates directly to any existing `/curves/*`, `/rasterization/*`, or `/3d/*` route or opens `/about`
- **THEN** each existing workbench works identically to prior behavior
- **AND** the `About` page describes all four experiment families and links its primary call-to-action button to `/experiments`

### Requirement: Sectioned experiments page
The `/experiments` page SHALL display all four experiment families in order as level-2 sections: `Mathematical Curves`, `Rasterization`, `3D Graphics`, and `Fractal Explorer` (featured `Mandelbrot & Julia`, plus `Complex Plane & Orbits` and `Nature & Geometry`). Every card SHALL render a non-blank canvas preview linking to its workbench, and the empty `Coming next` section SHALL be omitted.

#### Scenario: Viewing all four experiment families on one page
- **WHEN** a visitor opens `/experiments`
- **THEN** the sections `Mathematical Curves`, `Rasterization`, `3D Graphics`, and `Fractal Explorer` appear in that order with no `Coming next` section
- **AND** `Fractal Explorer` displays a full-width featured `Mandelbrot & Julia` card (`/fractals/mandelbrot-julia`) followed by `Complex Plane & Orbits` (`/fractals/orbits`) and `Nature & Geometry` (`/fractals/geometry`)
- **AND** every card renders a non-blank canvas preview

#### Scenario: Narrow touch and keyboard use
- **WHEN** a visitor opens `/experiments` on a `320px` wide touch viewport or navigates with the keyboard
- **THEN** the sections stack in a single column without horizontal page scrolling and every experiment card is reachable as a link with a visible focus indicator

### Requirement: Experiment catalog availability progression
The Home page experiment catalog SHALL list `Mathematical Curves`, `Rasterization`, `3D Graphics`, and `Fractal Explorer` as interactive `Available` cards linking to `/experiments#curves`, `/experiments#rasterization`, `/experiments#3d`, and `/experiments#fractals`, with no non-interactive `Coming next` cards remaining.

#### Scenario: All four core modules show Available on the Home page
- **WHEN** a visitor views the catalog section on `/`
- **THEN** `Mathematical Curves`, `Rasterization`, `3D Graphics`, and `Fractal Explorer` render as clickable cards with status `Available`
- **AND** zero `Coming next` or `Planned` non-interactive cards appear

#### Scenario: Opening Fractal Explorer from the Home catalog
- **WHEN** a visitor activates the `Fractal Explorer` catalog card on `/`
- **THEN** the application navigates to `/experiments#fractals` and scrolls the `Fractal Explorer` section heading into view

### Requirement: Multi-module Home live experiment showcase
The Home page `Live experiment` showcase SHALL keep `Aurora` first in rotation, include Fractal Explorer (`Seahorse Valley`, `Julia Spiral`) alongside Curves, Rasterization, and 3D Graphics showcases, display experiment-appropriate parameters, link artwork and `Open experiment` to the active scene URL, and support `Next preview` and `Pause preview` / `Play preview`.

#### Scenario: Initial showcase preserves Aurora and reduced-motion behavior
- **WHEN** a visitor opens `/` with `prefers-reduced-motion: reduce` enabled
- **THEN** `Live experiment` displays the completed `Aurora` preset without automatic animation
- **AND** both the artwork link and `Open experiment` button point to the `Aurora` deep link

#### Scenario: Stepping to Fractal Explorer showcases with Next preview
- **WHEN** a visitor activates `Next preview` on `/` through the featured rotation
- **THEN** the showcase reaches `Seahorse Valley` and `Julia Spiral` with live-rendered fractal frames, fractal parameter summaries, and both artwork and `Open experiment` linking directly to each exact `/fractals/mandelbrot-julia?...` URL

#### Scenario: Automatic rotation, reduced motion, and pause behavior for fractal showcases
- **WHEN** `prefers-reduced-motion` is disabled and a fractal showcase runs on `/`
- **THEN** it animates a timed showcase cycle, pauses immediately when `Pause preview` is activated or `document.hidden` becomes `true`, and advances automatically after its dwell interval
- **AND** under `prefers-reduced-motion: reduce` it renders a static curated frame with `Play preview` available for one on-demand cycle

### Requirement: Gallery curated presets span all available modules
The Gallery page `Curated presets` section SHALL retain all 12 curve presets, 2 Rasterization presets, and 4 3D Graphics compositions, and append 6 curated Fractal Explorer presets (`Koch Snowflake`, `Barnsley Fern`, `Sierpiński Chaos`, `Seahorse Valley`, `Douady's Rabbit`, `Mandelbrot × Julia`) — 24 curated presets total — with live thumbnails and deep links while preserving local saved curve presets.

#### Scenario: Fractal Explorer cards render in Curated presets
- **WHEN** a visitor opens `/gallery`
- **THEN** `Curated presets` displays 24 cards in total, appending `Koch Snowflake`, `Barnsley Fern`, `Sierpiński Chaos`, `Seahorse Valley`, `Douady's Rabbit`, and `Mandelbrot × Julia` (labeled `Fractal Explorer`), each with a live-rendered non-blank canvas thumbnail

#### Scenario: Launching a Fractal Explorer preset from Gallery
- **WHEN** a visitor activates any of the 6 Fractal Explorer cards in `/gallery`
- **THEN** the corresponding `/fractals/*` workbench opens with that preset's exact configuration restored
- **AND** existing saved curve presets in browser storage continue to list, open, and remove normally
