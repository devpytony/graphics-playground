import { expect, test } from '@playwright/test';

const routes = [
  ['/', 'Graphics Playground'],
  ['/experiments', 'Experiments'],
  ['/curves', 'Mathematical Curves'],
  ['/curves/epicycloid', 'Epicycloid'],
  ['/curves/epitrochoid', 'Epitrochoid'],
  ['/rasterization', 'Rasterization'],
  ['/rasterization/line-drawing', 'Line Drawing'],
  ['/rasterization/line-clipping', 'Line Clipping'],
  ['/gallery', 'Gallery'],
  ['/about', 'About Graphics Playground'],
] as const;

for (const [path, title] of routes) {
  test(`renders ${path} on a direct visit`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    const experiments = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Experiments' });
    if (/^\/(experiments|curves|rasterization)/.test(path)) {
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

for (const path of ['/', '/experiments']) {
  test(`shows catalog availability on ${path}`, async ({ page }) => {
    await page.goto(path);
    const catalog = page.getByRole('region', { name: 'Experiments', exact: true });
    for (const [name, href] of [['Mathematical Curves', '/curves'], ['Rasterization', '/rasterization']]) {
      const card = catalog.getByRole('link', { name: new RegExp(`^.*${name}`) });
      await expect(card).toHaveAttribute('href', href);
      await expect(card).toContainText('Available');
    }
    for (const [name, status] of [['3D Playground', 'Coming next'], ['Fractal Explorer', 'Planned']]) {
      const card = catalog.locator('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
      await expect(card).toContainText(status);
      await expect(card.getByRole('link')).toHaveCount(0);
    }
    await catalog.getByRole('link', { name: /Rasterization/ }).click();
    await expect(page).toHaveURL(/\/rasterization$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Rasterization', exact: true })).toBeVisible();
  });
}

test('opens both rasterization workbenches from rendered previews', async ({ page }) => {
  await page.goto('/rasterization');
  for (const [name, artwork, href] of [
    ['Line Drawing', 'The Staircase artwork', '/rasterization/line-drawing'],
    ['Line Clipping', 'Clipped — Both Outside artwork', '/rasterization/line-clipping'],
  ]) {
    const card = page.getByRole('link', { name: new RegExp(name) });
    await expect(card).toHaveAttribute('href', href);
    const blank = await card.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      return pixels.every((value, index) => value === pixels[index % 4]);
    });
    expect(blank).toBe(false);
    await expect(card.locator('canvas')).toHaveAttribute('aria-label', artwork);
  }
  await page.getByRole('link', { name: /Line Clipping/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Line Clipping', exact: true })).toBeVisible();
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
