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
