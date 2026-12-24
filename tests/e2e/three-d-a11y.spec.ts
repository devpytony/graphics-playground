import { expect, test, type Page } from '@playwright/test'
import { CURATED_SCENE_TIME, ORDER_STILL_TIME } from '../../src/modules/graphics3d/presets'

const workbenches = [
  {
    route: '/3d/transforms', title: 'Cube & Transforms', inspector: 'Live inspector',
    modes: ['/3d/transforms?mode=order', '/3d/transforms?render=wireframe&diag=1'],
  },
  {
    route: '/3d/camera', title: 'Camera & Projection', inspector: 'Live inspector',
    modes: ['/3d/camera?mode=projections&dist=7.5', '/3d/camera?mode=relative&action=compare&showObs=1'],
  },
  {
    route: '/3d/visibility', title: 'Visibility & Rasterization', inspector: 'Back-face culling readout',
    modes: ['/3d/visibility?mode=triangle&grid=20&step=42', '/3d/visibility?mode=depth'],
  },
  {
    route: '/3d/pipeline', title: 'Rendering Pipeline', inspector: 'Pipeline readout',
    modes: ['/3d/pipeline?step=7', '/3d/pipeline?tx=4.2&step=4', '/3d/pipeline?mode=parallel'],
  },
  {
    route: '/3d/scenes', title: '3D Compositions', inspector: 'Live inspector',
    modes: ['/3d/scenes?scene=tunnel', '/3d/scenes?scene=helix', '/3d/scenes?scene=exploded'],
  },
] as const
const mobileViewports = [{ width: 320, height: 720 }, { width: 390, height: 844 }] as const
// Continuous animations that open paused on a curated frame when motion is reduced.
const animatedScenes = [
  { href: '/3d/transforms?mode=order', title: 'Cube & Transforms', time: ORDER_STILL_TIME },
  { href: '/3d/scenes', title: '3D Compositions', time: CURATED_SCENE_TIME.wave },
  { href: '/3d/scenes?scene=tunnel', title: '3D Compositions', time: CURATED_SCENE_TIME.tunnel },
  { href: '/3d/scenes?scene=helix', title: '3D Compositions', time: CURATED_SCENE_TIME.helix },
  { href: '/3d/scenes?scene=exploded', title: '3D Compositions', time: CURATED_SCENE_TIME.exploded },
] as const

const stage = (page: Page) => page.locator('main .three-d-stage:not(.three-d-fullscreen)')
const playback = (page: Page) => page.getByRole('group', { name: 'Playback' })

test.use({ reducedMotion: 'reduce' })

async function openWorkbench(page: Page, href: string, title: string) {
  await page.goto(href)
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
  await expect(page.locator('main .three-d-inspector')).toBeVisible()
  await expect(stage(page).locator('canvas').first()).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
}

async function expectNoHorizontalOverflow(page: Page) {
  const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth)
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

async function runningAnimations(page: Page) {
  return page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === 'running').length)
}

async function stageFrames(page: Page) {
  return stage(page).locator('canvas').evaluateAll(canvases => canvases.map(canvas => (canvas as HTMLCanvasElement).toDataURL()))
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value ? 'hidden' : 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

for (const viewport of mobileViewports) {
  test.describe(`${viewport.width} × ${viewport.height} touch viewport`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

    for (const workbench of workbenches) {
      test(`shows the ${workbench.title} stage and compact inspector together without horizontal scrolling`, async ({ page }) => {
        await openWorkbench(page, workbench.route, workbench.title)
        const inspector = page.getByRole('region', { name: workbench.inspector, exact: true })
        expect(await page.evaluate(() => window.scrollY)).toBe(0)
        await expectNoHorizontalOverflow(page)
        await expect(stage(page)).toBeInViewport()

        const stageBox = (await stage(page).boundingBox())!
        const inspectorBox = (await inspector.boundingBox())!
        expect(inspectorBox.y + inspectorBox.height - stageBox.y).toBeLessThanOrEqual(viewport.height)

        if (viewport.width === 390) {
          await expect(stage(page)).toBeInViewport({ ratio: 1 })
          await expect(inspector).toBeInViewport({ ratio: 1 })
        } else {
          // At 320px the site header pushes the stage down; one scroll brings stage and inspector into a single screen.
          await page.evaluate(top => window.scrollTo(0, Math.floor(top) - 4), stageBox.y)
          await expect(stage(page)).toBeInViewport({ ratio: 1 })
          await expect(inspector).toBeInViewport({ ratio: 1 })
        }
      })

      test(`keeps every ${workbench.title} control at least 44px with touch-action scoped to canvases`, async ({ page }) => {
        for (const href of [workbench.route, ...workbench.modes]) {
          await openWorkbench(page, href, workbench.title)
          await expandDisclosures(page)
          expect(await smallTargets(page), href).toEqual([])
          await expectNoHorizontalOverflow(page)
          // Playback-only views (Order Matters, Parallel Vertices) have no canvas gestures and keep native scrolling.
          const tags = await touchActionNoneTags(page)
          expect(tags.filter(tag => tag !== 'canvas'), href).toEqual([])
          if (href === workbench.route) expect(tags.length).toBeGreaterThan(0)
        }
      })
    }
  })
}

test.describe('desktop keyboard', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  for (const workbench of workbenches) {
    test(`shows a focus indicator on every ${workbench.title} control without trapping Tab`, async ({ page }) => {
      await openWorkbench(page, workbench.route, workbench.title)
      await expandDisclosures(page)
      await page.getByRole('heading', { level: 1, name: workbench.title }).click()
      const focusable = await page.locator('main').evaluate(main => [...main.querySelectorAll('button, input, select, summary, a[href]')]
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
      await openWorkbench(page, workbench.route, workbench.title)
      const openFullscreen = page.getByRole('button', { name: 'Fullscreen artwork', exact: true })
      const fullscreen = page.getByRole('dialog', { name: 'Fullscreen artwork' })

      await openFullscreen.focus()
      await page.keyboard.press('Enter')
      await expect(fullscreen).toBeVisible()
      await expect(fullscreen.getByRole('img').first()).toBeVisible()
      await expect(fullscreen.getByRole('button', { name: 'Exit fullscreen' })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(fullscreen).not.toBeVisible()
      await expect(openFullscreen).toBeFocused()
      await expect(stage(page).getByRole('img').first()).toBeVisible()

      await page.keyboard.press('Space')
      await expect(fullscreen).toBeVisible()
      await page.keyboard.press('Enter')
      await expect(fullscreen).not.toBeVisible()
      await expect(openFullscreen).toBeFocused()
    })
  }
})

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`200% text at ${viewport.width}px`, () => {
    test.use({ viewport })

    for (const workbench of workbenches) {
      test(`reflows ${workbench.title} without overflow or undersized targets`, async ({ page }) => {
        await openWorkbench(page, workbench.route, workbench.title)
        const heading = page.getByRole('heading', { level: 1, name: workbench.title })
        const originalSize = await heading.evaluate(element => parseFloat(getComputedStyle(element).fontSize))
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
        const resizedSize = await heading.evaluate(element => parseFloat(getComputedStyle(element).fontSize))
        expect(resizedSize).toBeGreaterThan(originalSize * 1.5)

        await expandDisclosures(page)
        const insight = page.locator('main details').filter({ has: page.locator('summary', { hasText: 'Mathematical Insight' }) })
        await expect(insight).toHaveAttribute('open', '')
        await expect(insight.locator('.katex').first()).toBeVisible()
        await expect(insight.locator('.katex-error')).toHaveCount(0)
        await expect(page.locator('main .three-d-inspector')).toBeVisible()
        await expectNoHorizontalOverflow(page)
        expect(await smallTargets(page)).toEqual([])
      })
    }
  })
}

test.describe('prefers-reduced-motion: reduce', () => {
  test('keeps every 3D route and discovery entry free of running animations', async ({ page }) => {
    await page.clock.install()
    await page.goto('/experiments#3d')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await runningAnimations(page)).toBe(0)

    await page.goto('/3d')
    await expect(page).toHaveURL(/\/experiments#3d$/)
    await expect(page.getByRole('heading', { level: 2, name: '3D Graphics', exact: true })).toBeVisible()
    expect(await runningAnimations(page)).toBe(0)

    for (const workbench of workbenches) {
      for (const href of [workbench.route, ...workbench.modes]) {
        await openWorkbench(page, href, workbench.title)
        await page.clock.runFor(2_000)
        expect(await runningAnimations(page), href).toBe(0)
        await expect(playback(page).getByRole('status').filter({ hasText: 'Playing' })).toHaveCount(0)
      }
    }
  })

  test('opens animated scenes paused on their curated frame', async ({ page }) => {
    await page.clock.install()
    for (const scene of animatedScenes) {
      await openWorkbench(page, scene.href, scene.title)
      const status = playback(page).getByRole('status')
      const time = playback(page).getByText(/^t = /)
      await expect(status).toHaveText('Paused')
      await expect(time).toHaveText(`t = ${scene.time.toFixed(2)} s`)
      await page.clock.runFor(100)
      const frame = await stageFrames(page)

      await page.clock.runFor(10_000)
      await expect(status).toHaveText('Paused')
      await expect(time).toHaveText(`t = ${scene.time.toFixed(2)} s`)
      expect(await stageFrames(page), scene.href).toEqual(frame)
      expect(await runningAnimations(page)).toBe(0)
    }

    await openWorkbench(page, '/3d/pipeline?mode=parallel', 'Rendering Pipeline')
    const timeline = playback(page).getByRole('slider', { name: 'Timeline' })
    const ticks = Number(await timeline.getAttribute('max'))
    const curated = String(Math.max(1, Math.floor(ticks / 2)))
    await expect(playback(page).getByRole('status')).toHaveText('Paused')
    await expect(timeline).toHaveValue(curated)
    await page.clock.runFor(100)
    const frame = await stageFrames(page)
    await page.clock.runFor(10_000)
    await expect(timeline).toHaveValue(curated)
    expect(await stageFrames(page)).toEqual(frame)
    expect(await runningAnimations(page)).toBe(0)
  })
})

test.describe('tab visibility', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('pauses continuous scenes when the tab is hidden and resumes them when it returns', async ({ page }) => {
    for (const scene of animatedScenes.slice(0, 3)) {
      await openWorkbench(page, scene.href, scene.title)
      const status = playback(page).getByRole('status')
      const time = playback(page).getByText(/^t = /)
      await expect(status).toHaveText('Playing')

      await setHidden(page, true)
      await expect(status).toHaveText('Paused')
      const frozen = await time.textContent()
      await page.waitForTimeout(300)
      await expect(time).toHaveText(frozen!)

      await setHidden(page, false)
      await expect(status).toHaveText('Playing')
      await expect(time).not.toHaveText(frozen!)
    }
  })

  test('freezes Cube & Transforms Auto-rotate in a hidden tab and resumes it on return', async ({ page }) => {
    await openWorkbench(page, '/3d/transforms', 'Cube & Transforms')
    const rotateY = page.getByRole('slider', { name: 'Rotate Y', exact: true })
    await page.getByRole('button', { name: 'Auto-rotate: Off', exact: true }).click()
    await expect(rotateY).not.toHaveValue('-32')

    await setHidden(page, true)
    const frozen = await rotateY.inputValue()
    await page.waitForTimeout(400)
    await expect(rotateY).toHaveValue(frozen)

    await setHidden(page, false)
    await expect(rotateY).not.toHaveValue(frozen)
    await expect(page.getByRole('button', { name: 'Auto-rotate: On', exact: true })).toBeVisible()
  })

  test('pauses stepped playback when hidden and keeps a manual pause after the tab returns', async ({ page }) => {
    await openWorkbench(page, '/3d/pipeline?mode=parallel', 'Rendering Pipeline')
    const status = playback(page).getByRole('status')
    const timeline = playback(page).getByRole('slider', { name: 'Timeline' })
    await expect(status).toHaveText('Playing')

    // Stepped playback shares the rasterization controller: it stays paused on return, like a manual pause.
    await setHidden(page, true)
    await expect(status).toHaveText('Paused')
    const frozen = await timeline.inputValue()
    await page.waitForTimeout(600)
    await expect(timeline).toHaveValue(frozen)
    await setHidden(page, false)
    await page.waitForTimeout(300)
    await expect(status).toHaveText('Paused')
    await expect(timeline).toHaveValue(frozen)

    await openWorkbench(page, '/3d/scenes', '3D Compositions')
    await playback(page).getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(playback(page).getByRole('status')).toHaveText('Paused')
    await setHidden(page, true)
    await setHidden(page, false)
    await expect(playback(page).getByRole('status')).toHaveText('Paused')
  })
})
