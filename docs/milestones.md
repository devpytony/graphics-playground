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

Geometry, sampling, and duration changes start a fresh run. Color, guides, zoom, speed, and responsive resizing preserve progress. Infinite playback retains a connected recent trail of up to 100 orbits within the 200,000-point budget. It drops old blocks periodically, with whole-orbit trims for multi-orbit windows and quarter-orbit trims when the budget fits only one orbit. The renderer regenerates the retained index range for repainting and keeps no point history. The workbench includes precise inputs, fit, fullscreen artwork, and KaTeX equations with current values and the closure period.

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
