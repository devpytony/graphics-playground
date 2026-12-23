# Graphics Playground

Graphics Playground is a browser lab for mathematical art. Animate an epicycloid or epitrochoid, change its geometry and palette, and see the current equations and closure period beside the drawing. In Rasterization, follow Bresenham’s algorithm as it turns a line into pixels, and watch Cohen–Sutherland and Cyrus–Beck clip a line to a rectangle or a convex window, one step at a time.

The Gallery includes 14 curated presets (12 curves and 2 Rasterization scenes) and the curve presets saved in the current browser. Share a link to reopen any scene, or a JSON configuration to reopen the same curve. Wallpaper Studio exports PNG and SVG curve artwork with custom framing and sizes up to 4,096 pixels per side and 16 million pixels total.

## Run with Docker Compose

```sh
docker compose up --build --wait
```

The app listens on loopback at port `4180`. [Open Graphics Playground](http://127.0.0.1:4180)

Set `GRAPHICS_PLAYGROUND_PORT` to use a different host port. Run `docker compose down` to stop the app.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
npm run check
npm run build
```

Install the Playwright Chromium browser with `npx playwright install chromium` and run `npm run test:e2e`. To use a compatible system Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Set `PLAYWRIGHT_BASE_URL` to check a running build or Nginx container.

## Deployment and verification

The deployment target is `graphics.devnull.express`. The app builds to static files served by Nginx. See the [deployment and rollback runbook](docs/deployment.md) and [milestone verification](docs/milestones.md).

The application source is provided under the [MIT License](LICENSE). Bundled dependency notices are included with the build. [Build license notices](public/notices.txt)
