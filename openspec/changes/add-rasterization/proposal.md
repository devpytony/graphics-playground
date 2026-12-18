# Add the Rasterization experiment

> Initial proposal for specification review. No implementation or final UX design has been approved yet.

## Why

Graphics Playground currently explores mathematical curves. The next educational experiment should reveal a more fundamental graphics operation: how a continuous line becomes discrete pixels and how clipping limits what is drawn. The learner should be able to inspect the calculation, not just see its final result.

## What Changes

- Add a Rasterization experiment within the existing laboratory, discoverable from its experiment catalog.
- Show a pixel grid, the ideal mathematical line and the discrete rasterized result. Let the visitor choose start and end points and inspect the difference.
- Teach Bresenham's line algorithm with a deterministic step-by-step visualization, including intermediate decisions, and a way to restart or inspect the completed result.
- Teach line clipping against a visible rectangular boundary: show input segment, boundary, accepted/clipped or rejected result, and the reasoning. The precise clipping algorithm and interaction design are specification decisions; alternatives can be explored before review.
- Keep the shared visual language, navigation, accessibility and responsive behavior consistent with the existing app. The current curves and gallery must continue to work.
- Produce verifiable examples, testable acceptance scenarios and real-browser visual evidence suitable for educational documentation.
- Do not include 3D rendering, fractals, GPU pipelines, or unrelated redesigns. Algorithm comparisons beyond the agreed core are optional and require review.

## Capabilities

### New Capabilities

- `rasterization-lab`: interactive line rasterization and clipping with inspectable algorithm steps.

### Modified Capabilities

- No existing formal OpenSpec capabilities are present at the proposal's creation. Integration with existing application navigation and the catalog is in scope; existing behaviors must remain intact.

## Impact

Expected areas include the experiment catalog (`src/components/ExperimentCatalog.tsx`), routing (`src/app/App.tsx`), a new isolated module, reusable styles/tokens, algorithm unit tests and browser tests. The actual design and file boundaries are to be determined from the current codebase. Existing deployment and tests are documented in `README.md` and `docs/milestones.md`.

## Specification review handoff

Before implementing:

1. Inspect the current application in a real browser and read its architecture, visual tokens and test conventions. Capture current UI references where useful; choose a coherent desktop and mobile interaction and distinguish proposed mockups from actual screenshots.
2. Expand this proposal into OpenSpec delta requirements and acceptance scenarios, then a technical design and ordered implementation tasks. Document coordinate conventions, endpoint treatment, tie-breaking, line directions, boundary inclusivity, rejected and degenerate segments, animation/step state, accessibility and bounded inputs. Resolve ambiguous choices explicitly rather than silently expanding scope.
3. Include design references or mockups needed to execute the specification (layout, states, parameter controls, step visualization and responsive considerations), with relative links to versioned assets in this repository. Use existing design tokens. Clearly label proposed visuals.
4. Specify unit-test cases for horizontal, vertical, diagonal, steep/shallow, reversed, negative-slope and single-point lines; fully inside, fully outside, crossing, boundary and corner clipping cases. Specify browser coverage for navigation, interaction, keyboard/touch and regressions. The tests should reflect the selected algorithm conventions.
5. Submit the specification for review before application-code changes. Review includes scope, design, required artifacts and testable acceptance criteria. Implementation and final evidence follow separately.

After implementation, capture representative actual UI states (ideal line versus pixels, a meaningful algorithm step, clipping before/after, and responsive views as applicable). Record tested configurations and the source revision; don't use design mockups as proof of functionality.
