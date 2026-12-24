# Graphics Playground

Graphics Playground is a browser lab for mathematical art. Animate an epicycloid or epitrochoid, change its geometry and palette, and see the current equations and closure period beside the drawing. In Rasterization, follow Bresenham’s algorithm as it turns a line into pixels, and watch Cohen–Sutherland and Cyrus–Beck clip a line to a rectangle or a convex window, one step at a time. In 3D Graphics, rotate, scale, and move a cube, inspect the camera and its projection, see back-face culling, triangle rasterization, and the depth buffer at work, trace one vertex through the rendering pipeline to a pixel, and watch animated compositions of hundreds of cubes. A dependency-free software renderer in TypeScript draws every 3D frame with Canvas 2D. In Fractal Explorer, choose c on the Mandelbrot set and watch its Julia set, take guided zooms, compare `Float32` and `Float64` precision walls, follow complex orbits and the Patience Test at the cusp, measure the coasts of Georgia and Western Norway, and grow Koch snowflakes, Sierpiński triangles, and Barnsley ferns. A Web Worker renders escape-time frames progressively.

The Gallery includes 24 curated presets (12 curves, 2 Rasterization scenes, 4 3D compositions, and 6 fractals) and the curve presets saved in the current browser. Share a link to reopen any scene, or a JSON configuration to reopen the same curve. Wallpaper Studio exports PNG and SVG curve artwork and PNG fractal frames with custom framing and sizes up to 4,096 pixels per side and 16 million pixels total.

The coastline comparison uses public-domain [Natural Earth](https://www.naturalearthdata.com/) 1:10m data; see [the notices](public/notices.txt) for its provenance.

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
