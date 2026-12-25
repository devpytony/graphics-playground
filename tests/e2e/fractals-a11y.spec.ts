import { expect, test, type Page } from '@playwright/test'

const route = {
  mandelbrot: '/fractals/mandelbrot-julia',
  orbits: '/fractals/orbits',
  geometry: '/fractals/geometry',
}
const seahorse = 'cx=-0.743643887037159&cy=0.131825904205312'
const workbenches = [
  {
    route: route.mandelbrot, title: 'Mandelbrot & Julia',
    modes: [
      `${route.mandelbrot}?view=mandelbrot&${seahorse}&zoom=1000000&iter=600&prec=f32&inspector=1`,
      `${route.mandelbrot}?view=julia`,
      `${route.mandelbrot}?journey=seahorse&ju=0.5`,
      `${route.mandelbrot}?cx=-0.77568377&cy=0.13646737&zoom=250&jr=-0.77568377&ji=0.13646737&iter=400`,
    ],
    interactive: true,
  },
  {
    route: route.orbits, title: 'Complex Plane & Orbits',
    modes: [`${route.orbits}?mode=complex`, `${route.orbits}?mode=patience`],
    interactive: false,
  },
  {
    route: route.geometry, title: 'Nature & Geometry',
    modes: [
      `${route.geometry}?coast=norway&ruler=4`, `${route.geometry}?tab=koch`, `${route.geometry}?tab=koch&box=1`,
      `${route.geometry}?tab=chaos`, `${route.geometry}?tab=chaos&sview=chaos`, `${route.geometry}?tab=chaos&mode=fern`,
    ],
    interactive: false,
  },
] as const
const hrefs = workbenches.flatMap(workbench => [workbench.route, ...workbench.modes].map(href => ({ href, ...workbench })))
const mobileViewports = [{ width: 320, height: 720 }, { width: 390, height: 844 }] as const

const stage = (page: Page) => page.locator('main .fractal-stage:not(.fractal-fullscreen)')
const inspector = (page: Page) => page.getByRole('region', { name: 'Live inspector', exact: true })

test.use({ reducedMotion: 'reduce' })

async function open(page: Page, href: string, title: string) {
  await page.goto(href)
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
  await expect(inspector(page)).toBeVisible()
  await expect(stage(page).locator('canvas').first()).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
}

async function expectNoHorizontalOverflow(page: Page, context: string) {
  const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(scrollWidth, context).toBeLessThanOrEqual(innerWidth)
}

async function expandDisclosures(page: Page) {
  const closed = page.locator('main details:not([open]) > summary')
  while (await closed.count()) await closed.first().click()
}

// Checkboxes are hit through their wrapping label, matching how touch users activate them.
async function smallTargets(page: Page) {
  return page.locator('main').evaluate(main => [...main.querySelectorAll('button, input, select, textarea, summary, a[href]')]
    .filter(element => element.checkVisibility())
    .map(element => {
      const target = element instanceof HTMLInputElement && element.type === 'checkbox'
        ? element.closest('label') ?? element
        : element
      const { width, height } = target.getBoundingClientRect()
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.tagName
      return { name: `${element.tagName.toLowerCase()} "${name}"`, width, height }
    })
    .filter(({ width, height }) => width < 44 || height < 44)
    .map(({ name, width, height }) => `${name} ${width.toFixed(1)}×${height.toFixed(1)}`))
}

async function touchActionNoneTags(page: Page) {
  return page.locator('main').evaluate(main => [...main.querySelectorAll('*')]
    .filter(element => getComputedStyle(element).touchAction === 'none')
    .map(element => element.tagName.toLowerCase()))
}

async function stageFrames(page: Page) {
  return stage(page).locator('canvas').evaluateAll(canvases => canvases.map(canvas => (canvas as HTMLCanvasElement).toDataURL()))
}

async function settled(page: Page) {
  for (const canvas of await stage(page).locator('canvas[data-set]').all()) {
    await expect(canvas).toHaveAttribute('data-render', 'done', { timeout: 30_000 })
  }
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

async function disclosure(page: Page, name: string) {
  const details = page.locator('details').filter({ has: page.locator('summary', { hasText: name }) })
  if (!await details.evaluate((element: HTMLDetailsElement) => element.open)) await details.locator('summary').click()
  return details
}

for (const viewport of mobileViewports) {
  test.describe(`${viewport.width} × ${viewport.height} touch viewport`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

    for (const workbench of workbenches) {
      test(`shows the ${workbench.title} stage and inspector together without horizontal scrolling`, async ({ page }) => {
        for (const href of [workbench.route, ...workbench.modes]) {
          await open(page, href, workbench.title)
          expect(await page.evaluate(() => window.scrollY), href).toBe(0)
          await expectNoHorizontalOverflow(page, href)
          const stageBox = (await stage(page).boundingBox())!
          const inspectorBox = (await inspector(page).boundingBox())!
          const height = inspectorBox.y + inspectorBox.height - stageBox.y
          expect(height, `${href}: stage and inspector share one screen`).toBeLessThanOrEqual(viewport.height)
          // On 390 × 844 the default workbench fits above the fold without scrolling.
          if (viewport.width === 390 && href === workbench.route) {
            expect(inspectorBox.y + inspectorBox.height, `${href}: above the fold`).toBeLessThanOrEqual(viewport.height)
          }
        }
      })

      // Phone browsers without element fullscreen use the dialog fallback.
      test(`fills the screen with the ${workbench.title} fullscreen fallback`, async ({ page }) => {
        await page.addInitScript(() => {
          Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
        })
        await open(page, workbench.route, workbench.title)
        await page.getByRole('button', { name: 'Fullscreen artwork', exact: true }).tap()
        const fullscreen = page.getByRole('dialog', { name: 'Fullscreen artwork' })
        await expect(fullscreen.locator('canvas').first()).toBeVisible()
        for (const canvas of await fullscreen.locator('canvas').all()) {
          const box = (await canvas.boundingBox())!
          expect(box.height).toBeGreaterThan(150)
          expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
        }
        await expectNoHorizontalOverflow(page, 'fullscreen')
        await fullscreen.getByRole('button', { name: 'Exit fullscreen' }).tap()
        await expect(fullscreen).not.toBeVisible()
      })

      test(`keeps every ${workbench.title} control at least 44px with touch-action scoped to canvases`, async ({ page }) => {
        for (const href of [workbench.route, ...workbench.modes]) {
          await open(page, href, workbench.title)
          await expandDisclosures(page)
          expect(await smallTargets(page), href).toEqual([])
          await expectNoHorizontalOverflow(page, href)
          const tags = await touchActionNoneTags(page)
          expect(tags.filter(tag => tag !== 'canvas'), href).toEqual([])
          if (href === workbench.route) expect(tags.length > 0, href).toBe(workbench.interactive)
          if (href.endsWith('mode=complex')) expect(tags, href).toEqual(['canvas'])
        }
      })
    }
  })
}

test.describe('desktop keyboard', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  for (const workbench of workbenches) {
    test(`shows a focus indicator on every ${workbench.title} control without trapping Tab`, async ({ page }) => {
      await open(page, workbench.route, workbench.title)
      await expandDisclosures(page)
      await page.getByRole('heading', { level: 1, name: workbench.title }).click()
      const focusable = await page.locator('main').evaluate(main => [...main.querySelectorAll('button, input, select, summary, a[href], [tabindex="0"]')]
        .filter(element => element.checkVisibility() && !(element as HTMLButtonElement).disabled).length)
      const visited = new Set<string>()
      let leftMain = false
      for (let presses = 0; presses <= focusable + 20; presses += 1) {
        await page.keyboard.press('Tab')
        const focus = await page.evaluate(() => {
          const element = document.activeElement!
          const { outlineStyle, outlineWidth } = getComputedStyle(element)
          return {
            inMain: element.closest('main') !== null,
            id: `${element.tagName}:${element.getAttribute('aria-label') ?? element.textContent?.trim()}`,
            outline: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2,
          }
        })
        if (!focus.inMain) {
          if (visited.size) {
            leftMain = true
            break
          }
          continue
        }
        expect(focus.outline, `${focus.id} has a visible focus indicator`).toBe(true)
        visited.add(focus.id)
      }
      expect(leftMain).toBe(true)
      expect(visited.size).toBeGreaterThan(10)
    })

    test(`opens the ${workbench.title} fullscreen fallback from the keyboard and returns focus`, async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
      })
      await open(page, workbench.route, workbench.title)
      const trigger = page.getByRole('button', { name: 'Fullscreen artwork', exact: true })
      const fullscreen = page.getByRole('dialog', { name: 'Fullscreen artwork' })
      await trigger.focus()
      await page.keyboard.press('Enter')
      await expect(fullscreen).toBeVisible()
      await expect(fullscreen.locator('canvas').first()).toBeVisible()
      for (const canvas of await fullscreen.locator('canvas').all()) {
        expect((await canvas.boundingBox())!.height).toBeGreaterThan(200)
      }
      await expect(fullscreen.getByRole('button', { name: 'Exit fullscreen' })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(fullscreen).not.toBeVisible()
      await expect(trigger).toBeFocused()
      await expect(stage(page).locator('canvas').first()).toBeVisible()
    })
  }

  test('switches workbenches from the keyboard', async ({ page }) => {
    await page.goto(route.mandelbrot)
    const nav = page.getByRole('navigation', { name: 'Fractal Explorer workbenches' })
    await nav.getByRole('link', { name: 'Orbits' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Complex Plane & Orbits' })).toBeVisible()
    await nav.getByRole('link', { name: 'Geometry' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Nature & Geometry' })).toBeVisible()
  })
})

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`200% text at ${viewport.width}px`, () => {
    test.use({ viewport })

    for (const workbench of workbenches) {
      test(`reflows ${workbench.title} without overflow or undersized targets`, async ({ page }) => {
        for (const href of [workbench.route, ...workbench.modes]) {
          await open(page, href, workbench.title)
          const heading = page.getByRole('heading', { level: 1, name: workbench.title })
          const original = await heading.evaluate(element => parseFloat(getComputedStyle(element).fontSize))
          await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
          expect(await heading.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThan(original * 1.5)
          await expandDisclosures(page)
          await expect(page.locator('.fractal-insight .katex-error')).toHaveCount(0)
          await expectNoHorizontalOverflow(page, href)
          expect(await smallTargets(page), href).toEqual([])
        }
      })
    }
  })
}

test.describe('prefers-reduced-motion: reduce', () => {
  test('keeps every fractal route free of running animations and auto-play', async ({ page }) => {
    for (const path of ['/experiments#fractals', '/fractals']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 2, name: 'Fractal Explorer', exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === 'running').length)).toBe(0)
    }
    for (const { href, title } of hrefs) {
      await open(page, href, title)
      await settled(page)
      const before = await stageFrames(page)
      await page.waitForTimeout(300)
      expect(await stageFrames(page), href).toEqual(before)
      expect(await page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === 'running').length), href).toBe(0)
      await expect(page.getByRole('status').filter({ hasText: 'Playing' }), href).toHaveCount(0)
    }
  })
})

test.describe('automatic pause', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('pauses palette cycling, c animation, and journeys when the tab hides', async ({ page }) => {
    await page.goto(`${route.mandelbrot}?view=julia`)
    const cycle = page.getByRole('button', { name: 'Cycle palette' })
    const animate = page.getByRole('button', { name: 'Animate c' })
    await cycle.click()
    await animate.click()
    await expect(cycle).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('spinbutton', { name: 'Re(c)' })).not.toHaveValue('-0.122561')
    await setHidden(page, true)
    await expect(cycle).toHaveAttribute('aria-pressed', 'false')
    await expect(animate).toHaveAttribute('aria-pressed', 'false')
    const paused = await page.getByRole('spinbutton', { name: 'Re(c)' }).inputValue()
    await page.waitForTimeout(300)
    await expect(page.getByRole('spinbutton', { name: 'Re(c)' })).toHaveValue(paused)
    await setHidden(page, false)

    await (await disclosure(page, 'Guided Journeys')).getByRole('button', { name: 'Julia Rabbit' }).click()
    const journey = page.getByRole('group', { name: 'Journey playback' }).getByRole('status')
    await expect(journey).toHaveText('Playing')
    await setHidden(page, true)
    await expect(journey).toHaveText('Paused')
  })

  test('pauses animations on canvas interaction and when reduced motion turns on', async ({ page }) => {
    await page.goto(`${route.mandelbrot}?view=julia`)
    const cycle = page.getByRole('button', { name: 'Cycle palette' })
    await cycle.click()
    const canvas = page.locator('canvas[data-set="julia"]')
    const box = (await canvas.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -100)
    await expect(cycle).toHaveAttribute('aria-pressed', 'false')

    await cycle.click()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(cycle).toHaveAttribute('aria-pressed', 'false')
  })

  test('pauses orbit playback and point accumulation in hidden tabs', async ({ page }) => {
    await page.goto(route.orbits)
    const transport = page.getByRole('group', { name: 'Playback', exact: true })
    await transport.getByRole('button', { name: 'Play' }).click()
    await setHidden(page, true)
    await expect(transport.getByRole('status')).toHaveText('Paused')
    await setHidden(page, false)

    await page.goto(`${route.geometry}?tab=chaos`)
    await page.getByRole('group', { name: 'Attractor' }).getByRole('button', { name: 'Barnsley Fern' }).click()
    const accumulation = page.getByRole('group', { name: 'Point accumulation' })
    await expect(accumulation.getByRole('button', { name: 'Pause' })).toBeVisible()
    await setHidden(page, true)
    await expect(accumulation.getByRole('button', { name: 'Play' })).toBeVisible()
    const fern = page.getByRole('img', { name: /^Barnsley Fern/ })
    const points = await fern.getAttribute('data-points')
    await page.waitForTimeout(300)
    await expect(fern).toHaveAttribute('data-points', points!)
  })
})
