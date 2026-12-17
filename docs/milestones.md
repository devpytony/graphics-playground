# Implementation notes

## G1 · Foundation and app shell

React Router owns the six public routes. The shell applies the shared devnull.express UI tokens, keeps future experiments noninteractive, and stacks the workbench below 49rem. Vite builds static assets and Nginx serves the SPA entry point for direct route requests. Vitest covers core logic as it is added, and Playwright checks the shell across viewport sizes.

Verified with a clean `npm ci`, `npm run check`, `npm run build`, and 15 Playwright checks in Chromium. The checks cover the six direct routes, keyboard focus, touch navigation, the 320px layout, and the shell under reduced motion.

Built the container and verified HTTP 200 for all six direct routes through Nginx and HTTP 404 for a missing hashed asset.
