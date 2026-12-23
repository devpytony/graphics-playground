import { expect, test, type Page } from '@playwright/test'
import { traceBresenham } from '../../src/modules/rasterization/algorithms/bresenham'
import { isValidQuadrilateral } from '../../src/modules/rasterization/algorithms/polygon'
import { createGridViewport } from '../../src/modules/rasterization/rendering/gridViewport'
import type { Point } from '../../src/modules/rasterization/types'

const route = '/rasterization/line-clipping'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const modeButton = (page: Page, name: 'Rectangle' | 'Freeform') =>
  page.getByRole('group', { name: 'Window mode' }).getByRole('button', { name, exact: true })
const coordinate = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Step explanation' })
const phase = (page: Page) => page.getByRole('group', { name: 'Playback' }).getByRole('status')
const canvas = (page: Page) => page.getByRole('img', { name: / clipping grid$/ })
const windowBounds = (page: Page) => page.locator('.raster-window')
const regionCodes = ['0000', '0001', '0010', '0100', '0101', '0110', '1000', '1001', '1010']

test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' })

async function openPresets(page: Page, summary: 'Presets' | 'Shape presets') {
  const disclosure = page.locator('details').filter({ has: page.getByText(summary, { exact: true }) })
  await disclosure.locator('summary').click()
  return disclosure
}

async function expectFields(page: Page, values: Record<string, number>) {
  for (const [name, value] of Object.entries(values)) await expect(coordinate(page, name)).toHaveValue(String(value))
}

async function vertices(page: Page) {
  const result: Point[] = []
  for (const index of [0, 1, 2, 3]) {
    result.push({
      x: Number(await coordinate(page, `V${index} x`).inputValue()),
      y: Number(await coordinate(page, `V${index} y`).inputValue()),
    })
  }
  return result
}

async function gridPointer(page: Page) {
  await canvas(page).scrollIntoViewIfNeeded()
  const box = (await canvas(page).boundingBox())!
  const view = createGridViewport(32, box.width, box.height, 2)
  return {
    box,
    view,
    at(x: number, y: number) {
      const point = view.project({ x, y })
      return { x: box.x + point.x, y: box.y + point.y }
    },
  }
}

async function frame(page: Page) {
  return canvas(page).evaluate((element: HTMLCanvasElement) =>
    new Promise<string>(resolve => requestAnimationFrame(() => resolve(element.toDataURL()))))
}

// Record the 4-bit labels painted in each canvas frame; every paint starts with setTransform.
async function recordRegionLabels(page: Page) {
  await page.addInitScript(() => {
    const frames: { text: string; x: number; y: number }[][] = []
    Object.assign(window, { regionFrames: frames })
    const prototype = CanvasRenderingContext2D.prototype
    const { fillText, setTransform } = prototype
    prototype.setTransform = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      frames.push([])
      return Reflect.apply(setTransform, this, args)
    }
    prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
      if (/^[01]{4}$/.test(text)) frames.at(-1)?.push({ text, x, y })
      return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth)
    }
  })
}

function lastRegionLabels(page: Page) {
  return page.evaluate(() => (window as unknown as { regionFrames: { text: string; x: number; y: number }[][] }).regionFrames.at(-1) ?? [])
}

// Collect cells that contain the solid rasterization pixel color, excluding shared grid boundaries.
async function rasterizedCells(page: Page) {
  const element = canvas(page)
  const { width, height } = (await element.boundingBox())!
  const { left, top, cell } = createGridViewport(32, width, height, 2)
  return element.evaluate((canvas: HTMLCanvasElement, { left, top, cell, width, height }) => {
    const target = parseInt(getComputedStyle(canvas).getPropertyValue('--brand-blue').trim().slice(1), 16)
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    const cells: string[] = []
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const startX = (left + x * cell) * canvas.width / width
        const startY = (top + (31 - y) * cell) * canvas.height / height
        let found = false
        for (let j = Math.ceil(startY); j < Math.floor(startY + cell * canvas.height / height) && !found; j++) {
          for (let i = Math.ceil(startX); i < Math.floor(startX + cell * canvas.width / width); i++) {
            const offset = (j * canvas.width + i) * 4
            if (((pixels[offset] << 16) | (pixels[offset + 1] << 8) | pixels[offset + 2]) === target) {
              found = true
              break
            }
          }
        }
        if (found) cells.push(`${x},${y}`)
      }
    }
    return cells
  }, { left, top, cell, width, height })
}

test('steps the crossing preset through TBRL clips and rejects the missing preset on the next code check', async ({ page }) => {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1, name: 'Line Clipping' })).toBeVisible()
  await expect(page).toHaveTitle(/^Line Clipping · Graphics Playground/)
  await expect(phase(page)).toHaveText('Complete')
  await expect(page.getByText('Algorithm: Cohen–Sutherland (TBRL)')).toBeVisible()
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [8, 24], y ∈ [8, 24]')
  for (const text of ['Step 3 / 3', 'Clipped', 'Visible segment: (8.00, 12.50) → (24.00, 20.50).', 'A against left → B against right']) {
    await expect(inspector(page)).toContainText(text)
  }

  await button(page, 'Restart').click()
  await expect(phase(page)).toHaveText('Paused')
  await expect(inspector(page)).toContainText('Step 0 / 3')
  await expect(inspector(page)).toContainText('A 0001 · B 0010')
  await expect(inspector(page)).toContainText('No shared outside bit.')
  const clips = [
    { codes: 'A 0000 · B 0010', explanation: 'Clip A against left at (8.00, 12.50).' },
    { codes: 'A 0000 · B 0000', explanation: 'Clip B against right at (24.00, 20.50).' },
  ]
  for (const [index, { codes, explanation }] of clips.entries()) {
    await button(page, 'Next Step').click()
    await expect(inspector(page)).toContainText(`Step ${index + 1} / 3`)
    await expect(inspector(page)).toContainText(codes)
    await expect(inspector(page)).toContainText(explanation)
  }
  await button(page, 'Next Step').click()
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Clipped')

  const presets = await openPresets(page, 'Presets')
  await presets.getByRole('button', { name: 'Both Outside — Misses Window', exact: true }).click()
  await expectFields(page, { 'A x': 3, 'A y': 20, 'B x': 12, 'B y': 29 })
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Step 2 / 2')
  await expect(inspector(page)).toContainText('Rejected')
  await expect(inspector(page)).toContainText('Both endpoints share an outside half-plane.')
  await button(page, 'Restart').click()
  await expect(inspector(page)).toContainText('A 0001 · B 1000')
  await button(page, 'Next Step').click()
  await expect(inspector(page)).toContainText('Clip A against left at (8.00, 25.00).')
  await expect(inspector(page)).toContainText('A 1000 · B 1000')

  await presets.getByRole('button', { name: 'Inside (Accepted)', exact: true }).click()
  await expect(inspector(page)).toContainText('Accepted')
  await presets.getByRole('button', { name: 'Outside (Rejected)', exact: true }).click()
  await expect(inspector(page)).toContainText('Rejected')
})

test('shows all nine region codes tracking interior and corner drags live', async ({ page }) => {
  await recordRegionLabels(page)
  await page.goto(route)
  await expect.poll(() => lastRegionLabels(page)).toEqual([])
  await page.getByRole('checkbox', { name: 'Show Region Codes', exact: true }).check()
  await expect.poll(async () => (await lastRegionLabels(page)).map(({ text }) => text).sort()).toEqual(regionCodes)

  const { at, box, view } = await gridPointer(page)
  async function expectInsideLabelAt(x: number, y: number) {
    const center = view.project({ x, y })
    await expect.poll(async () => {
      const inside = (await lastRegionLabels(page)).find(({ text }) => text === '0000')
      return inside && [Math.round(inside.x * 10), Math.round(inside.y * 10)]
    }).toEqual([Math.round(center.x * 10), Math.round(center.y * 10)])
  }
  await expectInsideLabelAt(16, 16)

  const start = at(16, 16)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const moved = at(14, 15)
  await page.mouse.move(moved.x, moved.y)
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [6, 22], y ∈ [7, 23]')
  await expectInsideLabelAt(14, 15)
  await page.mouse.up()
  await expectFields(page, { 'A x': 3, 'A y': 10, 'B x': 29, 'B y': 23 })

  const corner = at(22, 23)
  await page.mouse.move(corner.x, corner.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width + 5, box.y - 5)
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [6, 31], y ∈ [7, 31]')
  await expectInsideLabelAt(18.5, 19)
  await page.mouse.up()

  const opposite = at(6, 7)
  await page.mouse.move(opposite.x, opposite.y)
  await page.mouse.down()
  const collapsed = at(31, 31)
  await page.mouse.move(collapsed.x, collapsed.y)
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [29, 31], y ∈ [29, 31]')
  await page.mouse.up()
  await expect.poll(async () => (await lastRegionLabels(page)).map(({ text }) => text).sort()).toEqual(regionCodes)

  await page.getByRole('checkbox', { name: 'Show Region Codes', exact: true }).uncheck()
  await expect.poll(() => lastRegionLabels(page)).toEqual([])
  await modeButton(page, 'Freeform').click()
  await expect(page.getByRole('checkbox', { name: 'Show Region Codes' })).toHaveCount(0)
})

test('forms a trapezoid in Freeform with live updates and keeps the last convex window', async ({ page }) => {
  await page.goto(route)
  await modeButton(page, 'Freeform').click()
  await expect(modeButton(page, 'Freeform')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Algorithm: Cyrus–Beck (convex quad)')).toBeVisible()
  await expect(canvas(page)).toHaveAccessibleName('Freeform clipping grid')
  await expectFields(page, { 'V0 x': 8, 'V0 y': 8, 'V1 x': 24, 'V1 y': 8, 'V2 x': 24, 'V2 y': 24, 'V3 x': 8, 'V3 y': 24 })
  await expect(inspector(page)).toContainText('Visible segment: (8.00, 12.50) → (24.00, 20.50).')

  const { at } = await gridPointer(page)
  const left = at(8, 24)
  await page.mouse.move(left.x, left.y)
  await page.mouse.down()
  const halfway = at(10, 24)
  await page.mouse.move(halfway.x, halfway.y)
  await expect(inspector(page)).toContainText('Visible segment: (8.60, 12.80) → (24.00, 20.50).')
  const inward = at(12, 24)
  await page.mouse.move(inward.x, inward.y)
  await expect(inspector(page)).toContainText('Visible segment: (9.29, 13.14) → (24.00, 20.50).')
  await page.mouse.up()

  const right = at(24, 24)
  await page.mouse.move(right.x, right.y)
  await page.mouse.down()
  const target = at(20, 24)
  await page.mouse.move(target.x, target.y)
  await expect(inspector(page)).toContainText('Visible segment: (9.29, 13.14) → (21.22, 19.11).')
  await page.mouse.up()
  await expectFields(page, { 'V2 x': 20, 'V2 y': 24, 'V3 x': 12, 'V3 y': 24, 'A x': 3, 'A y': 10, 'B x': 29, 'B y': 23 })
  await expect(phase(page)).toHaveText('Complete')

  const status = inspector(page).getByRole('status')
  await page.mouse.move(target.x, target.y)
  await page.mouse.down()
  const concave = at(6, 6)
  await page.mouse.move(concave.x, concave.y, { steps: 8 })
  await expect(status).toHaveText('Window must remain convex')
  const blocked = await vertices(page)
  expect(isValidQuadrilateral(blocked, 32)).toBe(true)
  const withGhost = await frame(page)
  await page.mouse.up()
  await expect(status).toHaveCount(0)
  expect(await vertices(page)).toEqual(blocked)
  expect(await frame(page)).not.toBe(withGhost)

  const field = coordinate(page, 'V1 x')
  await field.fill('0')
  await field.press('Enter')
  await expect(page.getByRole('alert')).toHaveText(
    'Window must remain convex: keep the vertices counterclockwise, with edges of at least 2 cells and an area of at least 4.',
  )
  await expect(field).toHaveValue('24')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await field.fill('32')
  await field.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('Enter an integer from 0 to 31.')
  await field.fill('20')
  await field.press('Escape')
  await expect(field).toHaveValue('24')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await vertices(page)).toEqual(blocked)
})

test('steps Cyrus–Beck half-planes on the Trapezoid preset', async ({ page }) => {
  await page.goto(route)
  await modeButton(page, 'Freeform').click()
  const presets = await openPresets(page, 'Shape presets')
  await presets.getByRole('button', { name: 'Trapezoid', exact: true }).click()
  await expectFields(page, { 'V0 x': 7, 'V0 y': 7, 'V1 x': 25, 'V1 y': 7, 'V2 x': 21, 'V2 y': 25, 'V3 x': 11, 'V3 y': 25 })
  await button(page, 'Restart').click()
  await expect(inspector(page)).toContainText('Start with the full segment.')
  await expect(inspector(page)).toContainText('t ∈ [0.00, 1.00]')
  await button(page, 'Next Step').click()
  await expect(inspector(page)).toContainText('E0: Entering · t = -0.7500.')
  await expect(inspector(page)).toContainText('t ∈ [0.00, 1.00]')
  await button(page, 'Next Step').click()
  await expect(inspector(page)).toContainText('E1: Leaving · t = 0.7440.')
  await expect(inspector(page)).toContainText('t ∈ [0.00, 0.74]')
})

test('overlays Bresenham pixels of the rounded visible segment without resetting playback', async ({ page }) => {
  await page.goto(route)
  const toggle = page.getByRole('checkbox', { name: 'Show Rasterization', exact: true })
  expect(await rasterizedCells(page)).toEqual([])
  await toggle.check()
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Visible segment: (8.00, 12.50) → (24.00, 20.50).')
  await expect(inspector(page)).toContainText('Rasterized: (8, 13) → (24, 21).')
  const expected = traceBresenham({ x: 8, y: 13 }, { x: 24, y: 21 }).steps.map(({ point }) => `${point.x},${point.y}`)
  await expect.poll(async () => (await rasterizedCells(page)).sort()).toEqual(expected.sort())

  await button(page, 'Restart').click()
  await button(page, 'Next Step').click()
  await toggle.uncheck()
  await expect(phase(page)).toHaveText('Paused')
  await expect(inspector(page)).toContainText('Step 1 / 3')
  await button(page, 'Finish').click()
  await expect(inspector(page)).toContainText('A against left → B against right')
  expect(await rasterizedCells(page)).toEqual([])
})

test('announces the Freeform to Rectangle bounding box and resets the window', async ({ page }) => {
  await page.goto(route)
  await modeButton(page, 'Freeform').click()
  const presets = await openPresets(page, 'Shape presets')
  await presets.getByRole('button', { name: 'Trapezoid', exact: true }).click()
  await modeButton(page, 'Rectangle').click()
  await expect(page.locator('.raster-notice')).toHaveText(
    'Converted the quadrilateral to its bounding rectangle: x ∈ [7, 25], y ∈ [7, 25].',
  )
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [7, 25], y ∈ [7, 25]')
  await expectFields(page, { 'A x': 3, 'A y': 13, 'B x': 29, 'B y': 21 })
  await expect(page.getByText('Algorithm: Cohen–Sutherland (TBRL)')).toBeVisible()
  await button(page, 'Reset window').click()
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [8, 24], y ∈ [8, 24]')
  await expect(page.locator('.raster-notice')).toHaveCount(0)
  await expectFields(page, { 'A x': 3, 'A y': 13, 'B x': 29, 'B y': 21 })

  await modeButton(page, 'Freeform').click()
  await coordinate(page, 'V2 x').fill('22')
  await coordinate(page, 'V2 x').press('Enter')
  await button(page, 'Reset window').click()
  await expectFields(page, { 'V0 x': 8, 'V0 y': 8, 'V1 x': 24, 'V1 y': 8, 'V2 x': 24, 'V2 y': 24, 'V3 x': 8, 'V3 y': 24 })
})

test('round-trips paused share links and falls back visibly on malformed windows', async ({ page }) => {
  await page.goto(route)
  await page.getByText('Share', { exact: true }).click()
  const url = page.getByLabel('Share URL')
  await expect(url).toHaveValue(`${page.url()}?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,24`)
  await page.getByRole('checkbox', { name: 'Show Region Codes', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Coordinates', exact: true }).uncheck()
  await expect(url).toHaveValue(/&codes=1&coords=0$/)

  await modeButton(page, 'Freeform').click()
  const presets = await openPresets(page, 'Shape presets')
  await presets.getByRole('button', { name: 'Trapezoid', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Show Rasterization', exact: true }).check()
  await button(page, 'Restart').click()
  await button(page, 'Next Step').click()
  await button(page, 'Next Step').click()
  await expect(url).toHaveValue(/\?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,21,25,11,25&rast=1&coords=0&step=2$/)
  const paused = await url.inputValue()
  await button(page, 'Play').click()
  await expect(url).not.toHaveValue(/step=/)

  await page.goto(paused)
  await expect(modeButton(page, 'Freeform')).toHaveAttribute('aria-pressed', 'true')
  await expect(phase(page)).toHaveText('Paused')
  await expect(inspector(page)).toContainText('Step 2 / 5')
  await expect(inspector(page)).toContainText('E1: Leaving')
  await expectFields(page, { 'V2 x': 21, 'V2 y': 25, 'A x': 3, 'A y': 13 })
  await expect(page.getByRole('checkbox', { name: 'Show Rasterization', exact: true })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Coordinates', exact: true })).not.toBeChecked()

  await page.goto(`${route}?mode=rectangle&grid=32&a=1,1&b=30,30&rect=8,8,24,24&codes=1`)
  await expect(page.getByRole('checkbox', { name: 'Show Region Codes', exact: true })).toBeChecked()
  await expectFields(page, { 'A x': 1, 'A y': 1, 'B x': 30, 'B y': 30 })

  await page.goto(`${route}?mode=freeform&grid=32&a=3,10&b=29,23&poly=8,8,8,24,24,24,24,8`)
  await expect(page.getByRole('alert')).toContainText(/default preset/i)
  await expect(modeButton(page, 'Rectangle')).toHaveAttribute('aria-pressed', 'true')
  await expect(windowBounds(page)).toHaveText('Window: x ∈ [8, 24], y ∈ [8, 24]')
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Step 3 / 3')
})
