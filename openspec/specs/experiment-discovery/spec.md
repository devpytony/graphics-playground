# experiment-discovery Specification

## Purpose

Provides multi-module discovery, top-level navigation, Home live experiment showcases, and curated Gallery presets across Graphics Playground's available interactive modules.

## Requirements

### Requirement: Unified experiments catalog route and navigation
The application SHALL expose `/experiments` as the single experiments page, link the top-level `Experiments` navigation item to it, and show active navigation state across `/experiments`, `/curves*`, `/rasterization*`, and `/3d*`. The family paths `/curves`, `/rasterization`, and `/3d` SHALL redirect to `/experiments#curves`, `/experiments#rasterization`, and `/experiments#3d`, while all direct experiment routes remain intact.

#### Scenario: Navigating to Experiments from the header
- **WHEN** a visitor activates the `Experiments` link in the main navigation by click, tap, or keyboard Enter
- **THEN** the application navigates to `/experiments`, renders the level-1 heading `Experiments`, displays every experiment family, and marks `Experiments` as active

#### Scenario: Active navigation state inside sub-experiments
- **WHEN** a visitor opens `/curves/epicycloid`, `/rasterization/line-drawing`, `/rasterization/line-clipping`, or any `/3d/*` workbench route directly
- **THEN** the route loads with HTTP 200 and the main navigation marks `Experiments` as the active section

#### Scenario: Former family pages redirect to their sections
- **WHEN** a visitor opens `/curves`, `/rasterization`, or `/3d` directly or from an old link
- **THEN** the application replaces the URL with `/experiments#curves`, `/experiments#rasterization`, or `/experiments#3d` without adding a history entry
- **AND** scrolls the matching section heading into view, sets the document title to `Experiments`, and marks `Experiments` as active

#### Scenario: Preserved Curves workbenches and updated About call to action
- **WHEN** a visitor navigates directly to `/curves/epicycloid`, `/curves/epitrochoid`, `/rasterization/line-drawing`, or `/rasterization/line-clipping`
- **THEN** each existing Mathematical Curves and Rasterization workbench continues to work identically to prior behavior
- **AND** the `About` page primary call-to-action button links to `/experiments`

### Requirement: Sectioned experiments page
The `/experiments` page SHALL show all experiments on one page, grouped in order into level-2 sections: `Mathematical Curves` (`Epicycloid`, `Epitrochoid`), `Rasterization` (`Line Drawing`, `Line Clipping`), `3D Graphics` (`Cube & Transforms`, `Camera & Projection`, `Visibility & Rasterization`, `Rendering Pipeline`, and featured `3D Compositions`), and `Coming next` (`Fractal Explorer`). Available cards SHALL render previews linking to workbenches; upcoming cards stay non-interactive.

#### Scenario: Viewing every experiment family on one page
- **WHEN** a visitor opens `/experiments`
- **THEN** the sections `Mathematical Curves`, `Rasterization`, `3D Graphics`, and `Coming next` appear in that order, each visually separated and labelled by its level-2 heading
- **AND** `Mathematical Curves` shows `Epicycloid` and `Epitrochoid`, `Rasterization` shows `Line Drawing` and `Line Clipping`, and `3D Graphics` shows `Cube & Transforms` (`/3d/transforms`), `Camera & Projection` (`/3d/camera`), `Visibility & Rasterization` (`/3d/visibility`), `Rendering Pipeline` (`/3d/pipeline`), and featured `3D Compositions` (`/3d/scenes`)
- **AND** every available card renders a non-blank canvas preview

#### Scenario: Upcoming experiments stay non-interactive
- **WHEN** a visitor views the `Coming next` section on `/experiments`
- **THEN** `Fractal Explorer` renders with status `Coming next` and contains no link

#### Scenario: Narrow touch and keyboard use
- **WHEN** a visitor opens `/experiments` on a `320px` wide touch viewport or moves through it with the keyboard
- **THEN** the sections stack in a single column without horizontal page scrolling and every experiment card is reachable as a link with a visible focus indicator

### Requirement: Experiment catalog availability progression
The Home page experiment catalog SHALL list `Mathematical Curves`, `Rasterization`, and `3D Graphics` (renamed from `3D Playground`) as interactive `Available` cards linking to `/experiments#curves`, `/experiments#rasterization`, and `/experiments#3d`, and `Fractal Explorer` as non-interactive `Coming next`.

#### Scenario: Catalog status badges on the Home page
- **WHEN** a visitor views the catalog section on `/`
- **THEN** `Mathematical Curves`, `Rasterization`, and `3D Graphics` render as clickable cards with status `Available`
- **AND** `Fractal Explorer` renders as a non-interactive card with status `Coming next`

#### Scenario: Opening Rasterization from the Home catalog
- **WHEN** a visitor activates the `Rasterization` catalog card on `/`
- **THEN** the application navigates to `/experiments#rasterization` and scrolls the `Rasterization` section heading into view

#### Scenario: Opening 3D Graphics from the Home catalog
- **WHEN** a visitor activates the `3D Graphics` catalog card on `/`
- **THEN** the application navigates to `/experiments#3d` and scrolls the `3D Graphics` section heading into view

### Requirement: Multi-module Home live experiment showcase
The Home page `Live experiment` showcase SHALL keep `Aurora` first in rotation, include Rasterization (`String Art`, `Trapezoid Clip`) and 3D Graphics (`Cube Wave`, `Infinite Tunnel`) showcases in the featured rotation, display experiment-appropriate parameters, link artwork and `Open experiment` to the active scene URL, and provide `Next preview` alongside `Pause preview` / `Play preview`.

#### Scenario: Initial showcase preserves Aurora and reduced-motion behavior
- **WHEN** a visitor opens `/` with `prefers-reduced-motion: reduce` enabled
- **THEN** `Live experiment` displays the completed `Aurora` preset without automatic animation
- **AND** both the artwork link and `Open experiment` button point to the `Aurora` deep link

#### Scenario: Stepping to Rasterization showcases with Next preview
- **WHEN** a visitor activates `Next preview` on `/` through the featured rotation
- **THEN** the showcase reaches `String Art` and `Trapezoid Clip` with rendered pixels, experiment-appropriate parameters, and direct links to each Rasterization scene URL

#### Scenario: Stepping to 3D Graphics showcases with Next preview
- **WHEN** a visitor activates `Next preview` on `/` through the featured rotation
- **THEN** the showcase reaches `Cube Wave` and `Infinite Tunnel` with live-rendered 3D software-renderer frames, 3D parameter summaries, and both artwork and `Open experiment` linking directly to each exact `/3d/scenes?...` URL

#### Scenario: Automatic rotation and pause behavior
- **WHEN** `prefers-reduced-motion` is not enabled and the showcase completes an item (or finishes a timed 3D showcase cycle) after its dwell interval
- **THEN** the showcase advances automatically to the next featured item
- **AND** activating `Pause preview` or hiding the browser tab pauses playback and rotation

### Requirement: Gallery curated presets span all available modules
The Gallery page `Curated presets` section SHALL retain all 12 curated curve presets and 2 Rasterization presets and append 4 curated 3D Graphics compositions (`Cube Wave`, `Infinite Tunnel`, `Double Helix`, `Exploded Cube`) — 18 curated presets total — with live-rendered thumbnails and deep links to their workbenches, while keeping local saved curve presets unchanged.

#### Scenario: Rasterization cards render in Curated presets
- **WHEN** a visitor opens `/gallery`
- **THEN** `Curated presets` displays the 12 curve presets plus `String Art` (labeled `Line Drawing`) and `Trapezoid Clip` (labeled `Line Clipping`), each with a non-blank rendered canvas thumbnail

#### Scenario: Launching a Rasterization preset from Gallery
- **WHEN** a visitor activates the `String Art` or `Trapezoid Clip` card in `/gallery`
- **THEN** the corresponding Rasterization workbench opens with that preset's exact configuration restored
- **AND** existing saved curve presets in browser storage continue to list, open, and remove normally

#### Scenario: 3D Graphics cards render in Curated presets
- **WHEN** a visitor opens `/gallery`
- **THEN** `Curated presets` displays 18 cards in total, appending `Cube Wave`, `Infinite Tunnel`, `Double Helix`, and `Exploded Cube` (labeled `3D Graphics`), each with a live-rendered non-blank 3D canvas thumbnail

#### Scenario: Launching a 3D Graphics preset from Gallery
- **WHEN** a visitor activates `Cube Wave`, `Infinite Tunnel`, `Double Helix`, or `Exploded Cube` in `/gallery`
- **THEN** `/3d/scenes` opens with that composition's exact parameters restored
