import { expect, test } from '@playwright/test';

const routes = [
  ['/', 'Graphics Playground'],
  ['/curves', 'Mathematical Curves'],
  ['/curves/epicycloid', 'Epicycloid'],
  ['/curves/epitrochoid', 'Epitrochoid'],
  ['/gallery', 'Gallery'],
  ['/about', 'About Graphics Playground'],
] as const;

for (const [path, title] of routes) {
  test(`renders ${path} on a direct visit`, async ({ page }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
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
  await expect(page).toHaveURL(/\/curves$/);
  await expect(experiments).toHaveAttribute('aria-current', 'page');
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
    await expect(page.getByRole('heading', { level: 1, name: 'Mathematical Curves' })).toBeVisible();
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
