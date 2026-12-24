# experiment-discovery Specification

## Purpose

Provides multi-module discovery, top-level navigation, Home live experiment showcases, and curated Gallery presets across Graphics Playground's available interactive modules.

## Requirements

### Requirement: Unified experiments catalog route and navigation
The application SHALL expose `/experiments` as the single experiments page, link the top-level `Experiments` navigation item to it, and show active navigation state across `/experiments`, `/curves*`, and `/rasterization*`. The former family pages `/curves` and `/rasterization` SHALL redirect to `/experiments#curves` and `/experiments#rasterization`, while `/curves/epicycloid` and `/curves/epitrochoid` remain intact.

#### Scenario: Navigating to Experiments from the header
- **WHEN** a visitor activates the `Experiments` link in the main navigation by click, tap, or keyboard Enter
- **THEN** the application navigates to `/experiments`, renders the level-1 heading `Experiments`, displays every experiment family, and marks `Experiments` as active

#### Scenario: Active navigation state inside sub-experiments
- **WHEN** a visitor opens `/curves/epicycloid`, `/rasterization/line-drawing`, or `/rasterization/line-clipping` directly
- **THEN** the route loads with HTTP 200 and the main navigation marks `Experiments` as the active section

#### Scenario: Former family pages redirect to their sections
- **WHEN** a visitor opens `/curves` or `/rasterization` directly or from an old link
- **THEN** the application replaces the URL with `/experiments#curves` or `/experiments#rasterization` without adding a history entry
- **AND** scrolls the matching section heading into view, sets the document title to `Experiments`, and marks `Experiments` as active

#### Scenario: Preserved Curves workbenches and updated About call to action
- **WHEN** a visitor navigates directly to `/curves/epicycloid` or `/curves/epitrochoid`
- **THEN** each Mathematical Curves workbench continues to work identically to prior behavior
- **AND** the `About` page primary call-to-action button links to `/experiments`

### Requirement: Sectioned experiments page
The `/experiments` page SHALL show all experiments on one page, grouped in this order into sections with level-2 headings: `Mathematical Curves` (`Epicycloid`, `Epitrochoid`), `Rasterization` (`Line Drawing`, `Line Clipping`), and `Coming next` (`3D Playground`, `Fractal Explorer`). Each available experiment SHALL be a card with a rendered preview linking to its workbench; upcoming experiments SHALL be non-interactive.

#### Scenario: Viewing every experiment family on one page
- **WHEN** a visitor opens `/experiments`
- **THEN** the sections `Mathematical Curves`, `Rasterization`, and `Coming next` appear in that order, each visually separated and labelled by its level-2 heading
- **AND** the `Mathematical Curves` section shows `Epicycloid` and `Epitrochoid` cards linking to their `/curves/epicycloid` and `/curves/epitrochoid` deep links
- **AND** the `Rasterization` section shows `Line Drawing` and `Line Clipping` cards linking to `/rasterization/line-drawing` and `/rasterization/line-clipping`
- **AND** every available card renders a non-blank canvas preview

#### Scenario: Upcoming experiments stay non-interactive
- **WHEN** a visitor views the `Coming next` section on `/experiments`
- **THEN** `3D Playground` renders with status `Coming next` and `Fractal Explorer` with status `Planned`, and neither contains a link

#### Scenario: Narrow touch and keyboard use
- **WHEN** a visitor opens `/experiments` on a `320px` wide touch viewport or moves through it with the keyboard
- **THEN** the sections stack in a single column without horizontal page scrolling and every experiment card is reachable as a link with a visible focus indicator

### Requirement: Experiment catalog availability progression
The Home page experiment catalog SHALL list `Mathematical Curves` and `Rasterization` as interactive `Available` cards linking to `/experiments#curves` and `/experiments#rasterization`, `3D Playground` as non-interactive `Coming next`, and `Fractal Explorer` as non-interactive `Planned`.

#### Scenario: Catalog status badges on the Home page
- **WHEN** a visitor views the catalog section on `/`
- **THEN** `Mathematical Curves` and `Rasterization` render as clickable cards with status `Available`
- **AND** `3D Playground` renders as a non-interactive card with status `Coming next`
- **AND** `Fractal Explorer` renders as a non-interactive card with status `Planned`

#### Scenario: Opening Rasterization from the Home catalog
- **WHEN** a visitor activates the `Rasterization` catalog card on `/`
- **THEN** the application navigates to `/experiments#rasterization` and scrolls the `Rasterization` section heading into view

### Requirement: Multi-module Home live experiment showcase
The Home page `Live experiment` showcase SHALL keep the `Aurora` curve preset first in rotation, include two Rasterization showcases (`String Art` and `Trapezoid Clip`) in the featured rotation, display experiment-appropriate parameters, link both artwork and `Open experiment` to the active scene URL, and provide a `Next preview` button alongside `Pause preview` / `Play preview`.

#### Scenario: Initial showcase preserves Aurora and reduced-motion behavior
- **WHEN** a visitor opens `/` with `prefers-reduced-motion: reduce` enabled
- **THEN** `Live experiment` displays the completed `Aurora` preset without automatic animation
- **AND** both the artwork link and `Open experiment` button point to the `Aurora` deep link

#### Scenario: Stepping to Rasterization showcases with Next preview
- **WHEN** a visitor activates `Next preview` on `/`
- **THEN** the showcase advances sequentially through the featured rotation, including `String Art` and `Trapezoid Clip`
- **AND** for each Rasterization showcase the canvas renders real pixels, the parameter list displays that experiment's properties, and both artwork and `Open experiment` link directly to that exact Rasterization URL

#### Scenario: Automatic rotation and pause behavior
- **WHEN** `prefers-reduced-motion` is not enabled and the showcase completes an item after its dwell interval
- **THEN** the showcase advances automatically to the next featured item
- **AND** activating `Pause preview` or hiding the browser tab pauses playback and rotation

### Requirement: Gallery curated presets include Rasterization entries
The Gallery page `Curated presets` section SHALL retain all 12 curated curve presets and include two curated Rasterization presets (`String Art` for Line Drawing and `Trapezoid Clip` for Line Clipping) with live-rendered thumbnails and deep links to their workbenches, while keeping local saved curve presets unchanged.

#### Scenario: Rasterization cards render in Curated presets
- **WHEN** a visitor opens `/gallery`
- **THEN** `Curated presets` displays the 12 curve presets plus `String Art` (labeled `Line Drawing`) and `Trapezoid Clip` (labeled `Line Clipping`)
- **AND** each Rasterization thumbnail renders non-blank canvas artwork matching its preset

#### Scenario: Launching a Rasterization preset from Gallery
- **WHEN** a visitor activates the `String Art` or `Trapezoid Clip` card in `/gallery`
- **THEN** the corresponding Rasterization workbench opens with that preset's exact configuration restored
- **AND** existing saved curve presets in browser storage continue to list, open, and remove normally
