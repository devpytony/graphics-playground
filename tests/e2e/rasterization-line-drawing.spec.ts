import { expect, test, type Page } from '@playwright/test'
import { createGridViewport } from '../../src/modules/rasterization/rendering/gridViewport'

const route = '/rasterization/line-drawing'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const coordinate = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Step explanation' })
const phase = (page: Page) => page.getByRole('group', { name: 'Playback' }).getByRole('status')
const canvas = (page: Page) => page.getByRole('img', { name: / grid$/ })

test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' })

async function expectEndpoints(page: Page, ax: number, ay: number, bx: number, by: number) {
  for (const [name, value] of Object.entries({ 'A x': ax, 'A y': ay, 'B x': bx, 'B y': by })) {
    await expect(coordinate(page, name)).toHaveValue(String(value))
  }
}

// Look for solid token colors inside each cell, excluding shared grid boundaries.
async function paintedCells(page: Page, grid: 16 | 64 = 16) {
  const element = canvas(page)
  const { width, height } = (await element.boundingBox())!
  const { left, top, cell } = createGridViewport(grid, width, height, 2)
  return element.evaluate((canvas: HTMLCanvasElement, { grid, left, top, cell, width, height }) => {
    const styles = getComputedStyle(canvas)
    const color = (token: string) => parseInt(styles.getPropertyValue(token).trim().slice(1), 16)
    const tokens = { candidate: color('--violet'), plotted: color('--brand-blue'), current: color('--accent-hover'), accent: color('--accent') }
    const cells: Record<string, string[]> = { candidate: [], plotted: [], current: [], accent: [] }
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    for (let y = 0; y < grid; y++) {
      for (let x = 0; x < grid; x++) {
        const colors = new Set<number>()
        const startX = (left + x * cell) * canvas.width / width
        const startY = (top + (grid - 1 - y) * cell) * canvas.height / height
        for (let j = Math.ceil(startY); j < Math.floor(startY + cell * canvas.height / height); j++) {
          for (let i = Math.ceil(startX); i < Math.floor(startX + cell * canvas.width / width); i++) {
            const offset = (j * canvas.width + i) * 4
            colors.add((pixels[offset] << 16) | (pixels[offset + 1] << 8) | pixels[offset + 2])
          }
        }
        for (const [name, color] of Object.entries(tokens)) {
          if (colors.has(color)) cells[name].push(`${x},${y}`)
        }
      }
    }
    return cells
  }, { grid, left, top, cell, width, height })
}

test('starts complete, then shows neutral predictions and three synchronized integer decisions', async ({ page }) => {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1, name: 'Line Drawing' })).toBeVisible()
  await expect(page).toHaveTitle(/^Line Drawing · Graphics Playground/)
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Step 13 / 13')
  await expectEndpoints(page, 2, 2, 15, 7)

  await button(page, 'Restart').click()
  await expect(phase(page)).toHaveText('Paused')
  for (const text of ['Step 0 / 13', 'A = (2, 2)', 'Δx = 13 · Δy = 5', 'd = -3', 'd < 0 → straight, d ≥ 0 → diagonal.']) {
    await expect(inspector(page)).toContainText(text)
  }
  expect(await paintedCells(page)).toMatchObject({ current: ['2,2'], plotted: [], candidate: ['3,2', '3,3'] })

  const decisions = [
    { explanation: 'd = -3 < 0 → straight to (3, 2); new d = +7.', point: '3,2', next: ['4,2', '4,3'] },
    { explanation: 'd = +7 ≥ 0 → diagonal to (4, 3); new d = -9.', point: '4,3', next: ['5,3', '5,4'] },
    { explanation: 'd = -9 < 0 → straight to (5, 3); new d = +1.', point: '5,3', next: ['6,3', '6,4'] },
  ]
  for (const [index, { explanation, point, next }] of decisions.entries()) {
    await button(page, 'Next Step').click()
    await expect(inspector(page)).toContainText(`Step ${index + 1} / 13`)
    await expect(inspector(page)).toContainText(explanation)
    expect(await paintedCells(page)).toMatchObject({ current: [point], candidate: next })
  }
})

test('One Pixel Difference moves exactly seven of the fourteen filled cells', async ({ page }) => {
  await page.goto(route)
  await page.getByText('Presets', { exact: true }).click()
  await button(page, 'The Perfect Line').click()
  const horizontal = await paintedCells(page)
  expect([...horizontal.plotted, ...horizontal.current]).toEqual(Array.from({ length: 14 }, (_, i) => `${i + 2},4`))
  await button(page, 'Restart').click()
  await button(page, 'One Pixel Difference').click()
  await expectEndpoints(page, 2, 4, 15, 5)
  await expect(phase(page)).toHaveText('Complete')
  const shifted = await paintedCells(page)
  expect([...shifted.plotted, ...shifted.current]).toEqual(Array.from({ length: 14 }, (_, i) => `${i + 2},${i < 7 ? 4 : 5}`))
  await button(page, 'A Single Point').click()
  await expect(inspector(page)).toContainText('Step 0 / 0')
  await expect(button(page, 'Play')).toBeDisabled()
})

test('preserves a paused step on layer changes and scales cell centers on each grid change', async ({ page }) => {
  await page.goto(route)
  await button(page, 'Restart').click()
  await button(page, 'Next Step').click()
  for (const name of ['Grid', 'Coordinates', 'Ideal line', 'Pixels']) {
    const frame = () => canvas(page).evaluate((element: HTMLCanvasElement) => element.toDataURL())
    const before = await frame()
    await page.getByRole('checkbox', { name, exact: true }).uncheck()
    expect(await frame() !== before).toBe(true)
    await expect(phase(page)).toHaveText('Paused')
    await expect(inspector(page)).toContainText('Step 1 / 13')
  }
  await expectEndpoints(page, 2, 2, 15, 7)
  const grid = page.getByLabel('Grid resolution')
  await grid.selectOption('32')
  await expectEndpoints(page, 5, 5, 31, 15)
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Step 26 / 26')
  await grid.selectOption('64')
  await expectEndpoints(page, 11, 11, 63, 31)
  await expect(inspector(page)).toContainText('Step 52 / 52')
})

test('rejects invalid edits, cancels drafts and finishes playback on an exact edit', async ({ page }) => {
  await page.goto(route)
  await button(page, 'Restart').click()
  const field = coordinate(page, 'A x')
  for (const value of ['-1', '16', '2.5', '']) {
    await field.fill(value)
    await field.press('Enter')
    await expect(field).toHaveValue('2')
    await expect(page.getByRole('alert')).toContainText('integer from 0 to 15')
    await expect(phase(page)).toHaveText('Paused')
  }
  await field.fill('6')
  await field.press('Escape')
  await expect(field).toHaveValue('2')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await field.fill('5')
  await field.press('Enter')
  await expect(field).toBeFocused()
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Step 10 / 10')
  await field.fill('4')
  await field.press('Tab')
  await expectEndpoints(page, 4, 2, 15, 7)
})

test.describe('pointer editing', () => {
  test.use({ hasTouch: true })

  test('snaps mouse and touch drags to y-up cells, including a captured drag beyond the grid', async ({ page }) => {
    await page.goto(route)
    await button(page, 'Restart').click()
    await canvas(page).scrollIntoViewIfNeeded()
    const box = (await canvas(page).boundingBox())!
    const view = createGridViewport(16, box.width, box.height, 2)
    function position(x: number, y: number) {
      const point = view.project({ x, y })
      return { x: box.x + point.x, y: box.y + point.y }
    }
    const start = position(2, 2)
    const end = position(4.2, 9.7)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y)
    await expectEndpoints(page, 4, 10, 15, 7)
    await expect(phase(page)).toHaveText('Complete')
    await page.mouse.move(box.x - 5, box.y - 5)
    await page.mouse.up()
    await expectEndpoints(page, 0, 15, 15, 7)

    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [position(15, 7)] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [position(11, 5)] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expectEndpoints(page, 0, 15, 11, 5)
  })
})

test('draws String Art one segment at a time and recolors without restarting', async ({ page }) => {
  await page.goto(route)
  await button(page, 'Multi-Line Art').click()
  await expect(inspector(page)).toContainText('Segment 48 / 48')
  await button(page, 'Restart').click()
  await expect(inspector(page)).toContainText('No segments drawn yet')
  expect((await paintedCells(page, 64)).plotted).toHaveLength(0)
  await button(page, 'Next Step').click()
  await expect(inspector(page)).toContainText('Bresenham: (32, 34) → (60, 32) · 29 pixels.')
  const first = (await paintedCells(page, 64)).plotted
  expect(first).toHaveLength(29)
  await page.getByLabel('Palette').selectOption('accent')
  await expect(phase(page)).toHaveText('Paused')
  await expect(inspector(page)).toContainText('Segment 1 / 48')
  expect((await paintedCells(page, 64)).accent).toEqual(first)
  await button(page, 'Play').click()
  await expect.poll(async () => Number(await page.getByLabel('Timeline').inputValue())).toBeGreaterThan(1)
  await button(page, 'Finish').click()
  await expect(inspector(page)).toContainText('Segment 48 / 48')
  await page.getByText('Presets', { exact: true }).click()
  await button(page, 'String Art (Corner)').click()
  await expect(inspector(page)).toContainText('Segment 10 / 10')
  await page.getByRole('slider', { name: 'Lines per axis' }).press('ArrowRight')
  await expect(inspector(page)).toContainText('Segment 11 / 11')
})

test('plays Radial Lines and remembers edits but not progress when switching modes', async ({ page }) => {
  await page.goto(route)
  await coordinate(page, 'B y').fill('9')
  await coordinate(page, 'B y').press('Enter')
  await button(page, 'Multi-Line Art').click()
  await page.getByLabel('Pattern').selectOption('radial')
  await expect(inspector(page)).toContainText('Radial Lines')
  await button(page, 'Restart').click()
  await button(page, 'Next Step').click()
  await expect(inspector(page)).toContainText('Segment 1 / 16')
  await expect(inspector(page)).toContainText('(32, 32) → (60, 32)')
  await page.getByRole('slider', { name: 'Rays' }).press('ArrowRight')
  await expect(inspector(page)).toContainText('Segment 20 / 20')
  await button(page, 'Play').click()
  await expect(phase(page)).toHaveText('Playing')
  await expect(phase(page)).toHaveText('Complete')
  await button(page, 'Restart').click()
  await button(page, 'Single Line').click()
  await expectEndpoints(page, 2, 2, 15, 9)
  await expect(phase(page)).toHaveText('Complete')
  await button(page, 'Multi-Line Art').click()
  await expect(page.getByLabel('Pattern')).toHaveValue('radial')
  await expect(inspector(page)).toContainText('Segment 20 / 20')
})

test('shares only paused steps, restores layers and updates live KaTeX equations', async ({ page }) => {
  await page.goto(route)
  await page.getByText('Share', { exact: true }).click()
  const url = page.getByLabel('Share URL')
  const base = `${page.url()}?grid=16&a=2,2&b=15,7`
  await expect(url).toHaveValue(base)
  await page.getByRole('checkbox', { name: 'Ideal line' }).uncheck()
  await button(page, 'Restart').click()
  await button(page, 'Next Step').click()
  await expect(url).toHaveValue(`${base}&ideal=0&step=1`)
  const paused = await url.inputValue()
  await button(page, 'Play').click()
  await expect(phase(page)).toHaveText('Playing')
  await expect(url).toHaveValue(`${base}&ideal=0`)
  await page.goto(paused)
  await expect(phase(page)).toHaveText('Paused')
  await expect(inspector(page)).toContainText('Step 1 / 13')
  await expect(page.getByRole('checkbox', { name: 'Ideal line' })).not.toBeChecked()
  await page.getByText('Mathematical Insight', { exact: true }).click()
  await expect(page.locator('.katex-html').first()).toBeVisible()
  const decision = page.locator('.katex annotation').last()
  await expect(decision).toHaveText('d_{1}=7')
  await button(page, 'Next Step').click()
  await expect(decision).toHaveText('d_{2}=-9')
})

test('restores paused art links and falls back visibly on malformed coordinates', async ({ page }) => {
  await page.goto(`${route}?mode=radial&grid=32&rays=12&palette=spectrum&coords=0&step=3`)
  await expect(inspector(page)).toContainText('Segment 3 / 12')
  await expect(phase(page)).toHaveText('Paused')
  await expect(page.getByLabel('Grid resolution')).toHaveValue('32')
  await expect(page.getByLabel('Palette')).toHaveValue('spectrum')
  await expect(page.getByRole('checkbox', { name: 'Coordinates' })).not.toBeChecked()
  await page.goto(`${route}?grid=16&a=broken&b=15,7`)
  await expect(page.getByRole('alert')).toContainText(/default preset/i)
  await expectEndpoints(page, 2, 2, 15, 7)
  await expect(phase(page)).toHaveText('Complete')
  await expect(inspector(page)).toContainText('Step 13 / 13')
})
