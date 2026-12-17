# Implementation notes

## G1 · Foundation and app shell

React Router owns the six public routes. The shell applies the shared devnull.express UI tokens, keeps future experiments noninteractive, and stacks the workbench below 49rem. Vite builds static assets and Nginx serves the SPA entry point for direct route requests. Vitest covers core logic as it is added, and Playwright checks the shell across viewport sizes.

Verified with a clean `npm ci`, `npm run check`, `npm run build`, and 15 Playwright checks in Chromium. The checks cover the six direct routes, keyboard focus, touch navigation, the 320px layout, and the shell under reduced motion.

Built the container and verified HTTP 200 for all six direct routes through Nginx and HTTP 404 for a missing hashed asset.

## G2 · Curve math and Canvas rendering

The domain model uses a versioned configuration and separates curve geometry, duration, sampling, appearance, and viewport. Radii are 0.1–1000 with up to three decimal places. Exact integer reduction of the decimal radius ratio determines the orbital period. Complete mode accepts periods up to 100 revolutions, and a centered tracer closes after one revolution.

The configured density is 48–4,000 steps per orbital revolution. The sampler raises it to at least 16 steps per tracing turn when required by the radius ratio. Each finite drawing is capped at 200,000 points including its initial and final points. The sampler includes the exact closing point when the trajectory completes a period.

Canvas 2D renders y-up mathematical coordinates onto a DPR-aware viewport. Artwork and guides use separate canvas layers. The renderer commits deterministic stroke chunks and draws the incomplete chunk on the overlay, so changes in frame cadence leave the finished stroke geometry and color boundaries consistent.

Verified the parametric equations, decimal closure, finite bounds, validation, sampling, viewport orientation, and display of real Canvas pixels before and after resize.

## G3 · Animation and workbench

The workbench opens the trajectory automatically. A reduced-motion preference displays a completed finite path or the first revolution of Infinite mode, with playback available on request. Playback advances one orbit per second at 1×, with elapsed frame time capped at 100 ms and work capped at 4,096 steps per frame. An overloaded frame slows playback while keeping each sampled segment. Hiding the document pauses playback, and resuming establishes a fresh frame timestamp.

Geometry, sampling, and duration changes start a fresh run. Color, guides, zoom, speed, and responsive resizing preserve progress. Infinite playback retains a connected recent trail and drops its oldest blocks periodically. The renderer regenerates the retained index range for repainting and keeps no point history. The workbench includes precise inputs, fit, fullscreen artwork, and KaTeX equations with current values and the closure period. The G6 measurements document the final retention limit.

Verified 57 unit tests, the production build, and Chromium workbench checks for reduced motion, pause/resume, seek/step, visibility, geometry reset, appearance changes, and resize.

## G4 · Live home, gallery, and sharing

The home showcase animates the first four curated presets and switches after a 1.65-second dwell. Both the artwork and the Open experiment action carry the currently shown configuration. A reduced-motion preference shows the completed preset and offers Play preview. The Gallery renders its 12 thumbnails from actual curve samples and lists presets saved on the current browser.

Share links contain a canonical versioned configuration without a local preset name or playback state. The relative path and query are limited to 1,800 characters. The same validation handles malformed links, unsupported versions, wrong-curve links, and JSON files up to 16 KiB. Local storage has room for 40 presets, with clear feedback for blocked, corrupt, or full storage.

Verified 76 unit tests and 22 Chromium checks against the built app. Also checked live preset rotation, matching artwork and button links, manual reduced-motion playback, real thumbnail pixels, and local removal across reloads.

## G5 · Wallpaper Studio and export

Opening Wallpaper Studio pauses playback and captures the current retained curve range. The same framing controls drive the preview and output. Phone (1290 × 2796), Tablet (2360 × 1640), Desktop (3840 × 2160), Square (2160 × 2160), and Custom sizes support independent background, scale, and position. Custom artwork is limited to 4,096 pixels per side and 16 million pixels total.

PNG and SVG are generated from the curve samples at the selected dimensions. Current artwork uses the captured range. Completed trajectory is available for finite runs, and Infinite mode exports the retained window. Artwork exports exclude the guides, grid, and tracing point. PNG includes glow when enabled, and SVG exports the underlying strokes and colors. JSON transfers the validated configuration for reopening in another browser.

Verified a nonblank 3840 × 2160 PNG and a parseable SVG. Chromium produced identical pixels in a 640 × 480 export from desktop DPR 1 and 320px touch DPR 3. Tests also checked preview placement, both size limits, invalid JSON, configuration restore, and Infinite source availability.

The export controller releases the canvas buffer when encoding settles. A browser regression check held a PNG encoder open, canceled the export, and verified that retry became available only after the first operation finished.

## G6 · Release candidate

The production image pins the Node and Nginx bases by digest. Nginx runs as an unprivileged user with a read-only root and serves the static build, a local health endpoint, revalidated HTML, and immutable hashed assets. The app includes route titles, Open Graph metadata, and an original favicon and social card generated from curve samples. CI runs the lockfile install, type checks, unit tests, build, and Chromium workflows.

The Chromium accessibility pass included keyboard fullscreen and modal focus return, reduced-motion playback, 320px touch and DPR 3 layouts, and 200% text sizing. The sampled UI text contrasts ranged from 6.97:1 to 14.45:1, with a 12.16:1 focus outline. Form borders now reach 3.34:1 or higher against their adjoining surfaces.

Infinite mode keeps up to 100 revolutions or 32,768 steps, whichever fits first. At maximum sampling density the retained trail covers part of an orbit. Trimming removes the oldest quarter-window without skipping any connection between the retained samples. The screen, reduced-motion view, thumbnail, and artwork export use the same retention bound.

Measured in headless Chromium 156 on Debian 13 with SwiftShader, a two-CPU allocation, and a 1280 × 900 viewport at DPR 1. Both scenes ran in Infinite mode at 4×.

| Scene | Duration | Revolutions | Trims | p95 frame interval | Longest interval | Post-GC JS heap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Aurora, glow on, 960 steps per revolution | 120 s | 472.78 | 52 | 16.8 ms | 333.3 ms | 5.02 → 5.57 MiB |
| Dense curve, glow off, 160,016 steps per revolution | 18 s | 27.29 | 529 | 16.8 ms | 66.6 ms | 5.12 → 5.60 MiB |

Before tuning the retained window, the dense curve reached 13.77 revolutions in 18 seconds with a 116.8 ms p95 frame interval. Both tuned runs completed without page errors. The heap figures measure JavaScript allocations. Physical device testing still needs to cover browser and graphics memory behavior.

The final revision passed 95 Vitest cases and 29 Chromium checks against the read-only Nginx container. The container passed health, direct navigation, cache revalidation, missing asset, and social image checks.

Article media was captured from the running application, including desktop and 320px views and a 6.3-second Aurora drawing. See the [deployment runbook](deployment.md) for the owner’s physical MacBook and iPhone checks and the approved public rollout. This environment could not download WebKit or request the public hub and Wikipedia links. Those cross-browser and public-link checks remain open.
