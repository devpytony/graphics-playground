# Deployment and rollback

Graphics Playground serves a static Vite build through unprivileged Nginx on container port 8080. The target hostname is `graphics.devnull.express`. DNS, TLS, and the reverse proxy are configured by the owner outside this repository.

## Build and verify a release candidate

Build an image from the approved candidate commit and tag it with that commit. Keep the image or image digest available for rollback.

```sh
graphics_revision="$(git rev-parse --short=12 HEAD)"
docker build --pull -t "graphics-playground:$graphics_revision" .
docker run --rm -d --name graphics-playground-candidate \
  --read-only --tmpfs /tmp -p 127.0.0.1:4180:8080 \
  "graphics-playground:$graphics_revision"
curl --fail http://127.0.0.1:4180/healthz
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4180 npm run test:e2e
docker stop graphics-playground-candidate
```

Check all six public paths directly and reload a generated share link. Check that `/healthz` returns HTTP 200, nonexistent hashed assets return HTTP 404, and HTML is revalidated after updates. Keep the Playwright output with the tested image revision.

## Verify on physical devices

Use the approved candidate on a MacBook and iPhone with Safari. Record the OS and browser versions, device, and results.

- Open each experiment directly and verify automatic playback, pause, step, timeline, zoom, and fullscreen. Test iPhone portrait and landscape.
- Check keyboard navigation and focus on the MacBook. On iPhone, check touch targets, the stacked layout, numeric entry, and modal scrolling. Verify at 200% browser zoom and with Reduce Motion enabled.
- Run Infinite playback through the retained-window limit and observe responsiveness during trimming and after returning from another tab.
- Export Phone and Desktop PNGs, verify 1290 × 2796 and 3840 × 2160 dimensions, and open the files on the device. Check SVG and JSON downloads, JSON import, local preset restore, and the share-link handoff.

## Switch over after approval

1. Run the chosen image on a loopback port behind the production reverse proxy. Confirm container health before changing the upstream.
2. Point `graphics.devnull.express` to the approved reverse proxy, configure its certificate, and forward HTTPS to that loopback listener.
3. Verify public HTTPS and certificate validity. Open every public route directly, follow the brand and repository links, and confirm the social preview assets are reachable.
4. Once the Playground and hub are verified, switch the hub link to the Playground and verify both directions. Keep the previous hub landing available for rollback.
5. Confirm source visibility and licensing with the owner before adding the public algorithm link to Mathematical Insight. Publish the article and announcements after the two sites are verified.

To roll back, switch the proxy upstream to the previous healthy image and verify the direct routes again. If rolling back the initial launch, restore the previous hub landing and remove the Playground link. Retain the candidate image and logs for diagnosis.
