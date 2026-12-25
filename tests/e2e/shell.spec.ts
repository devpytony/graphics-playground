import { expect, test, type Locator } from '@playwright/test';

const routes = [
  ['/', 'Graphics Playground'],
  ['/experiments', 'Experiments'],
  ['/curves/epicycloid', 'Epicycloid'],
  ['/curves/epitrochoid', 'Epitrochoid'],
  ['/rasterization/line-drawing', 'Line Drawing'],
  ['/rasterization/line-clipping', 'Line Clipping'],
  ['/3d/transforms', 'Cube & Transforms'],
  ['/3d/camera', 'Camera & Projection'],
  ['/3d/visibility', 'Visibility & Rasterization'],
  ['/3d/pipeline', 'Rendering Pipeline'],
  ['/3d/scenes', '3D Compositions'],
  ['/fractals/mandelbrot-julia', 'Mandelbrot & Julia'],
  ['/fractals/orbits', 'Complex Plane & Orbits'],
  ['/fractals/geometry', 'Nature & Geometry'],
  ['/gallery', 'Gallery'],
  ['/about', 'About Graphics Playground'],
] as const;

for (const [path, title] of routes) {
  test(`renders ${path} on a direct visit`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    const experiments = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Experiments' });
    if (/^\/(experiments|curves|rasterization|3d|fractals)/.test(path)) {
      await expect(experiments).toHaveAttribute('aria-current', 'page');
    } else {
      await expect(experiments).not.toHaveAttribute('aria-current');
    }
    await expect(page.locator('header').getByRole('link', { name: 'devnull.express' }))
      .toHaveAttribute('href', /^https:\/\/devnull\.express\/?$/);

    if (path.startsWith('/curves/')) {
      await page.getByText('Mathematical Insight', { exact: true }).click();
      await expect(page.getByRole('link', { name: title + ' on Wikipedia' })).toBeVisible();
    }
    await expect(page.locator('a:not([href^="https://"])[target]')).toHaveCount(0);
    for (const link of await page.locator('a[href^="https://"]').all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toHaveAccessibleDescription('Opens in a new tab');
    }
  });
}

test('navigates by keyboard with a visible focus indicator', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('header');
  const title = header.getByRole('link', { name: 'Graphics Playground' });
  const experiments = header.getByRole('link', { name: 'Experiments' });

  await title.focus();
  await page.keyboard.press('Tab');
  await expect(experiments).toBeFocused();
  await expect(experiments).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/experiments$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Experiments', exact: true })).toBeVisible();
  await expect(experiments).toHaveAttribute('aria-current', 'page');
});

async function expectRenderedPreview(card: Locator) {
  await expect.poll(() => card.locator('canvas').evaluateAll((canvases: HTMLCanvasElement[]) => canvases.every(canvas => {
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.every((value, index) => value === pixels[index % 4]);
  }))).toBe(false);
}

test('shows every experiment family as Available on /', async ({ page }) => {
  await page.goto('/');
  const catalog = page.getByRole('region', { name: 'Experiments', exact: true });
  for (const [name, href] of [
    ['Mathematical Curves', '/experiments#curves'],
    ['Rasterization', '/experiments#rasterization'],
    ['3D Graphics', '/experiments#3d'],
    ['Fractal Explorer', '/experiments#fractals'],
  ]) {
    const card = catalog.getByRole('link', { name: new RegExp(`^.*${name}`) });
    await expect(card).toHaveAttribute('href', href);
    await expect(card).toContainText('Available');
  }
  await expect(catalog.getByRole('link')).toHaveCount(4);
  await expect(catalog.getByRole('article')).toHaveCount(0);
  await expect(catalog).not.toContainText(/Coming next|Planned/);
  await catalog.getByRole('link', { name: /Fractal Explorer/ }).click();
  await expect(page).toHaveURL(/\/experiments#fractals$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Experiments', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Fractal Explorer', exact: true })).toBeInViewport();
});

test('groups every experiment family into sections on /experiments', async ({ page }) => {
  await page.goto('/experiments');
  const sections = page.locator('main section section');
  await expect(sections.getByRole('heading', { level: 2 }))
    .toHaveText([/Mathematical Curves$/, /Rasterization$/, /3D Graphics$/, /Fractal Explorer$/]);
  for (const [family, cards] of [
    ['Mathematical Curves', [['Epicycloid', /^\/curves\/epicycloid\?config=/], ['Epitrochoid', /^\/curves\/epitrochoid\?config=/]]],
    ['Rasterization', [['Line Drawing', /^\/rasterization\/line-drawing$/], ['Line Clipping', /^\/rasterization\/line-clipping$/]]],
    ['3D Graphics', [
      ['Cube & Transforms', /^\/3d\/transforms$/],
      ['Camera & Projection', /^\/3d\/camera$/],
      ['Visibility & Rasterization', /^\/3d\/visibility$/],
      ['Rendering Pipeline', /^\/3d\/pipeline$/],
      ['3D Compositions', /^\/3d\/scenes$/],
    ]],
    ['Fractal Explorer', [
      ['Mandelbrot & Julia', /^\/fractals\/mandelbrot-julia$/],
      ['Complex Plane & Orbits', /^\/fractals\/orbits$/],
      ['Nature & Geometry', /^\/fractals\/geometry$/],
    ]],
  ] as const) {
    const section = page.getByRole('region', { name: family, exact: true });
    await expect(section.getByRole('link')).toHaveCount(cards.length);
    for (const [name, href] of cards) {
      const card = section.getByRole('link').filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
      await expect(card).toHaveAttribute('href', href);
      await expect(card).toContainText('Open experiment');
      await card.scrollIntoViewIfNeeded();
      await expect.poll(() => card.locator('canvas').count()).toBeGreaterThan(0);
      await expectRenderedPreview(card);
    }
  }
  await expect(page.getByRole('heading', { name: 'Coming next' })).toHaveCount(0);
  const fractals = page.getByRole('region', { name: 'Fractal Explorer', exact: true });
  const [featured, orbits, geometry] = await Promise.all(['Mandelbrot & Julia', 'Complex Plane & Orbits', 'Nature & Geometry']
    .map(async name => (await fractals.getByRole('link').filter({ has: page.getByRole('heading', { name, exact: true }) }).boundingBox())!));
  expect(featured.y + featured.height).toBeLessThanOrEqual(orbits.y);
  expect(orbits.y).toBeCloseTo(geometry.y, 0);
  expect(featured.width).toBeCloseTo(geometry.x + geometry.width - orbits.x, 0);

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('#main-content').focus();
  await page.keyboard.press('Tab');
  const first = page.getByRole('link', { name: /Epicycloid/ });
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('outline-style', 'solid');
});

for (const [legacy, id, family] of [
  ['/curves', 'curves', 'Mathematical Curves'],
  ['/rasterization', 'rasterization', 'Rasterization'],
  ['/3d', '3d', '3D Graphics'],
  ['/fractals', 'fractals', 'Fractal Explorer'],
]) {
  test(`redirects ${legacy} to its section on /experiments`, async ({ page }) => {
    const response = await page.goto(legacy);

    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`/experiments#${id}$`));
    await expect(page).toHaveTitle('Experiments · Graphics Playground · devnull.express');
    await expect(page.getByRole('heading', { level: 1, name: 'Experiments', exact: true })).toBeAttached();
    await expect(page.getByRole('heading', { level: 2, name: family, exact: true })).toBeInViewport();
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Experiments' }))
      .toHaveAttribute('aria-current', 'page');
  });
}

test('opens both rasterization workbenches from rendered previews', async ({ page }) => {
  await page.goto('/experiments');
  const section = page.getByRole('region', { name: 'Rasterization', exact: true });
  for (const [name, artwork, href] of [
    ['Line Drawing', 'The Staircase artwork', '/rasterization/line-drawing'],
    ['Line Clipping', 'Clipped — Both Outside artwork', '/rasterization/line-clipping'],
  ]) {
    const card = section.getByRole('link', { name: new RegExp(name) });
    await expect(card).toHaveAttribute('href', href);
    await expectRenderedPreview(card);
    await expect(card.locator('canvas')).toHaveAttribute('aria-label', artwork);
  }
  await section.getByRole('link', { name: /Line Clipping/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Line Clipping', exact: true })).toBeVisible();
});

test('opens every 3D workbench from a rendered preview', async ({ page }) => {
  await page.goto('/experiments#3d');
  const section = page.getByRole('region', { name: '3D Graphics', exact: true });
  for (const [name, artwork, href] of [
    ['Cube & Transforms', 'University Assignment artwork', '/3d/transforms'],
    ['Camera & Projection', 'Camera Inspector artwork', '/3d/camera'],
    ['Visibility & Rasterization', 'Depth Buffer artwork', '/3d/visibility'],
    ['Rendering Pipeline', 'Vertex to Pixel artwork', '/3d/pipeline'],
    ['3D Compositions', 'Cube Wave artwork', '/3d/scenes'],
  ]) {
    const card = section.getByRole('link').filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });
    await expect(card).toHaveAttribute('href', href);
    await expectRenderedPreview(card);
    await expect(card.locator('canvas')).toHaveAttribute('aria-label', artwork);
  }
  const [featured, grid] = await Promise.all([
    section.getByRole('link', { name: /3D Compositions/ }).boundingBox(),
    section.getByRole('link', { name: /Cube & Transforms/ }).locator('..').boundingBox(),
  ]);
  expect(featured!.width).toBeCloseTo(grid!.width, 0);
  await section.getByRole('link', { name: /Camera & Projection/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Camera & Projection', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/3d\/camera$/);
});

test('sends the About call to action to the experiments catalog', async ({ page }) => {
  await page.goto('/about');
  await page.getByRole('link', { name: 'Explore the experiments' }).click();
  await expect(page).toHaveURL(/\/experiments$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Experiments', exact: true })).toBeVisible();
});

test.describe('320px touch layout', () => {
  test.use({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });

  for (const [path, title] of routes) {
    test(`fits ${path} without horizontal page scrolling`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      const [scrollWidth, viewport] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);

      expect(viewport).toBe(320);
      expect(scrollWidth).toBeLessThanOrEqual(viewport);
    });
  }

  test('opens the gallery with a touch target', async ({ page }) => {
    await page.goto('/');
    await page.locator('header').getByRole('link', { name: 'Gallery' }).tap();
    await expect(page.getByRole('heading', { level: 1, name: 'Gallery', exact: true })).toBeVisible();
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('keeps experiment navigation usable without active animations', async ({ page }) => {
    await page.goto('/');
    await page.locator('header').getByRole('link', { name: 'Experiments' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Experiments' })).toBeVisible();
    const activeAnimations = await page.evaluate(() => document.getAnimations()
      .filter(animation => animation.playState === 'running').length);
    expect(activeAnimations).toBe(0);
  });
});

test('opening Wikipedia leaves the experiment open', async ({ page, context }) => {
  await page.goto('/curves/epitrochoid');
  await page.getByText('Mathematical Insight', { exact: true }).click();
  await context.route('https://en.wikipedia.org/**', route => route.fulfill({ body: 'Reference' }));
  const original = page.url();
  const popup = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Epitrochoid on Wikipedia' }).press('Enter');
  const reference = await popup;
  await expect(reference).toHaveURL('https://en.wikipedia.org/wiki/Epitrochoid');
  expect(await reference.evaluate(() => window.opener)).toBeNull();
  await expect(page).toHaveURL(original);
  await expect(page.locator('.curve-insight')).toHaveAttribute('open', '');
});
