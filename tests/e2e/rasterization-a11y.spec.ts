import { expect, test, type Page } from '@playwright/test'
import { featuredRasterizationPresets } from '../../src/modules/rasterization/presets'
import { createGridViewport } from '../../src/modules/rasterization/rendering/gridViewport'
import type { GridSize, Point } from '../../src/modules/rasterization/types'

const [stringArt, trapezoidClip] = featuredRasterizationPresets
const workbenches = [
  { name: 'Line Drawing', route: '/rasterization/line-drawing', featured: stringArt, alternateMode: 'Multi-Line Art' },
  { name: 'Line Clipping', route: '/rasterization/line-clipping', featured: trapezoidClip, alternateMode: 'Freeform' },
] as const
const mobileViewports = [{ width: 320, height: 720 }, { width: 390, height: 844 }] as const

const canvas = (page: Page) => page.locator('.raster-stage').getByRole('img')
const inspector = (page: Page) => page.getByRole('region', { name: 'Step explanation' })
const playback = (page: Page) => page.getByRole('group', { name: 'Playback' })
const coordinate = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })

test.use({ reducedMotion: 'reduce' })

async function openWorkbench(page: Page, href: string, name: string) {
  await page.goto(href)
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()
  await expect(inspector(page)).toBeVisible()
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

async function gridPointer(page: Page, grid: GridSize) {
  const box = (await canvas(page).boundingBox())!
  const view = createGridViewport(grid, box.width, box.height, 2)
  return (point: Point, offset: Point = { x: 0, y: 0 }) => {
    const projected = view.project(point)
    return { x: box.x + projected.x + offset.x, y: box.y + projected.y + offset.y }
  }
}

async function touchDrag(page: Page, from: Point, to: Point) {
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
}

async function expectFields(page: Page, values: Record<string, number>) {
  for (const [name, value] of Object.entries(values)) await expect(coordinate(page, name)).toHaveValue(String(value))
}

for (const viewport of mobileViewports) {
  test.describe(`${viewport.width} × ${viewport.height} touch viewport`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

    for (const workbench of workbenches) {
      test(`shows the ${workbench.name} canvas and step explanation together without horizontal scrolling`, async ({ page }) => {
        for (const href of [workbench.route, workbench.featured.href]) {
          await openWorkbench(page, href, workbench.name)
          expect(await page.evaluate(() => window.scrollY)).toBe(0)
          await expectNoHorizontalOverflow(page)
          await expect(canvas(page)).toBeInViewport({ ratio: 1 })
          await expect(inspector(page)).toBeInViewport({ ratio: 1 })
        }
      })

      test(`keeps every ${workbench.name} control at least 44px in both modes`, async ({ page }) => {
        await openWorkbench(page, workbench.route, workbench.name)
        await expandDisclosures(page)
        expect(await smallTargets(page)).toEqual([])
        await expectNoHorizontalOverflow(page)

        await page.getByRole('button', { name: workbench.alternateMode, exact: true }).click()
        await expandDisclosures(page)
        expect(await smallTargets(page)).toEqual([])
        await expectNoHorizontalOverflow(page)
      })
    }

    test('grabs Line Drawing endpoints with a touch inside the 44px handle target', async ({ page }) => {
      await openWorkbench(page, '/rasterization/line-drawing', 'Line Drawing')
      await canvas(page).scrollIntoViewIfNeeded()
      const at = await gridPointer(page, 16)
      await touchDrag(page, at({ x: 15, y: 7 }, { x: 0, y: -30 }), at({ x: 10, y: 10 }))
      await expectFields(page, { 'A x': 2, 'A y': 2, 'B x': 15, 'B y': 7 })

      await touchDrag(page, at({ x: 2, y: 2 }, { x: 14, y: -14 }), at({ x: 6, y: 12 }))
      await expectFields(page, { 'A x': 6, 'A y': 12, 'B x': 15, 'B y': 7 })
    })

    test('grabs Line Clipping endpoints with a touch inside the 44px handle target', async ({ page }) => {
      await openWorkbench(page, '/rasterization/line-clipping', 'Line Clipping')
      await canvas(page).scrollIntoViewIfNeeded()
      const at = await gridPointer(page, 32)
      await touchDrag(page, at({ x: 3, y: 10 }, { x: -14, y: 14 }), at({ x: 5, y: 4 }))
      await expectFields(page, { 'A x': 5, 'A y': 4, 'B x': 29, 'B y': 23 })
    })
  })
}

test.describe('desktop keyboard', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  for (const workbench of workbenches) {
    test(`shows a focus indicator on every ${workbench.name} control without trapping Tab`, async ({ page }) => {
      await openWorkbench(page, workbench.route, workbench.name)
      await expandDisclosures(page)
      await page.getByRole('heading', { level: 1, name: workbench.name }).click()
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
      expect(visited.size).toBeGreaterThan(20)
    })

    test(`opens the ${workbench.name} fullscreen fallback from the keyboard and returns focus`, async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
      })
      await openWorkbench(page, workbench.route, workbench.name)
      const openFullscreen = page.getByRole('button', { name: 'Fullscreen artwork', exact: true })
      const fullscreen = page.getByRole('dialog', { name: 'Fullscreen artwork' })

      await openFullscreen.focus()
      await page.keyboard.press('Enter')
      await expect(fullscreen).toBeVisible()
      await expect(fullscreen.getByRole('img')).toBeVisible()
      await expect(fullscreen.getByRole('button', { name: 'Exit fullscreen' })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(fullscreen).not.toBeVisible()
      await expect(openFullscreen).toBeFocused()
      await expect(canvas(page)).toBeVisible()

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
      test(`reflows ${workbench.name} without overflow or undersized targets`, async ({ page }) => {
        await openWorkbench(page, workbench.route, workbench.name)
        const timeline = playback(page).getByRole('slider', { name: 'Timeline' })
        const originalSize = await timeline.evaluate(element => parseFloat(getComputedStyle(element.parentElement!).fontSize))
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
        const resizedSize = await timeline.evaluate(element => parseFloat(getComputedStyle(element.parentElement!).fontSize))
        expect(resizedSize).toBeCloseTo(originalSize * 2)

        await expandDisclosures(page)
        const insight = page.locator('details').filter({ has: page.getByText('Mathematical Insight', { exact: true }) })
        await expect(insight).toHaveAttribute('open', '')
        await expect(insight.locator('.katex').first()).toBeVisible()
        await expectNoHorizontalOverflow(page)
        expect(await smallTargets(page)).toEqual([])
        expect((await timeline.boundingBox())!.width).toBeGreaterThanOrEqual(88)
      })
    }
  })
}

test.describe('prefers-reduced-motion: reduce', () => {
  test('keeps the discovery pages static and opens each workbench completed without autoplay', async ({ page }) => {
    await page.clock.install()
    for (const route of ['/experiments', '/rasterization']) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === 'running').length)).toBe(0)
    }

    for (const workbench of workbenches) {
      await openWorkbench(page, workbench.route, workbench.name)
      const timeline = playback(page).getByRole('slider', { name: 'Timeline' })
      const maxStep = await timeline.getAttribute('max')
      await expect(playback(page).getByRole('status')).toHaveText('Complete')
      await expect(timeline).toHaveValue(maxStep!)
      const frame = await canvas(page).evaluate((element: HTMLCanvasElement) => element.toDataURL())

      await page.clock.runFor(10_000)
      await expect(playback(page).getByRole('status')).toHaveText('Complete')
      await expect(timeline).toHaveValue(maxStep!)
      expect(await canvas(page).evaluate((element: HTMLCanvasElement) => element.toDataURL())).toBe(frame)
      expect(await page.evaluate(() => document.getAnimations().filter(({ playState }) => playState === 'running').length)).toBe(0)
    }
  })
})
