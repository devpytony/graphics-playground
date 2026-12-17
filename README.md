# Graphics Playground

Graphics Playground is a browser lab for mathematical art at the intersection of geometry and animation. The first experiments explore the epicycloid and epitrochoid.

## Development

Use Node.js 24 and npm. The application builds to static files.

```sh
npm ci
npm run dev
npm run check
npm run build
```

Run the browser tests with `npx playwright install chromium` followed by `npm run test:e2e`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` if using an installed compatible Chromium.

## Milestones

See [implementation notes](docs/milestones.md) for milestone scope and verification.
