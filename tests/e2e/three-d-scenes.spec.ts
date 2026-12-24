import { expect, test, type Locator, type Page } from '@playwright/test'
import { formatNumber } from '../../src/modules/graphics3d/format'
import { TRACKED_PIECE, pieceCenter } from '../../src/modules/graphics3d/scenes/compositions'
import { waveFloor } from '../../src/modules/graphics3d/scenes/cubeWave'

const route = '/3d/scenes'

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const option = (page: Page, groupName: string, name: string) => button(group(page, groupName), name)
const inspector = (page: Page) => page.getByRole('region', { name: 'Live inspector' })
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const badge = (page: Page, text: string | RegExp) =>
  inspector(page).locator('.three-d-badge', { hasText: typeof text === 'string' ? new RegExp(`^${escapeRegExp(text)}$`) : text })
const sceneCanvas = (page: Page) => page.getByRole('img', { name: /^(Cube Wave|Infinite Tunnel|Double Helix|Exploded Cube): / })
const clockTime = (page: Page) => group(page, 'Playback').getByText(/^t = \d+\.\d{2} s$/)
const shareUrl = (page: Page) => page.getByRole('textbox', { name: 'Share URL' })

test.use({ deviceScaleFactor: 2 })

async function expectSharedPath(page: Page, href: string) {
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
  await expect.poll(async () => {
    const url = new URL(await shareUrl(page).inputValue())
    return url.pathname + url.search
  }).toBe(href)
}

async function openDisclosure(page: Page, summary: string | RegExp) {
  const details = page.locator('details', { has: page.locator('summary', { hasText: summary }) })
  if (!await details.evaluate((element: HTMLDetailsElement) => element.open)) await details.locator('summary').click()
  return details
}

type CanvasSnapshots = { __canvasSnapshots?: Record<string, Uint8ClampedArray> }

/** Keeps a copy of the canvas pixels under `key` for `changedPixels`. */
async function snapshotCanvas(target: Locator, key: string) {
  await target.evaluate((element: HTMLCanvasElement, key) => {
    const store = ((window as unknown as CanvasSnapshots).__canvasSnapshots ??= {})
    store[key] = element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data
  }, key)
}

/** Device pixels that differ from a snapshot by more than two levels in any channel (tolerates GPU/CPU readback noise). */
async function changedPixels(target: Locator, key: string) {
  return target.evaluate((element: HTMLCanvasElement, key) => {
    const reference = (window as unknown as CanvasSnapshots).__canvasSnapshots![key]
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    if (data.length !== reference.length) return data.length / 4
    let changed = 0
    for (let index = 0; index < data.length; index += 4) {
      if ([0, 1, 2].some(channel => Math.abs(data[index + channel] - reference[index + channel]) > 2)) changed++
    }
    return changed
  }, key)
}

/** Mean RGB of a coarse `32 × 16` cell grid, comparable across page loads. */
async function canvasSignature(target: Locator) {
  return target.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    const columns = 32
    const rows = 16
    const sums = new Float64Array(columns * rows * 3)
    const counts = new Float64Array(columns * rows)
    for (let y = 0; y < element.height; y++) {
      const row = Math.min(rows - 1, Math.floor(y * rows / element.height))
      for (let x = 0; x < element.width; x++) {
        const cell = row * columns + Math.min(columns - 1, Math.floor(x * columns / element.width))
        const index = (y * element.width + x) * 4
        sums[cell * 3] += data[index]
        sums[cell * 3 + 1] += data[index + 1]
        sums[cell * 3 + 2] += data[index + 2]
        counts[cell]++
      }
    }
    return Array.from(sums, (sum, index) => sum / counts[Math.floor(index / 3)])
  })
}

/**
 * Most background-to-cube transitions found along the rows and the columns of the canvas center band. In a top-down
 * view every separated cube adds one transition, so `>= grid` in both directions means each cube stays distinguishable.
 */
async function separatedCubes(target: Locator) {
  return target.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext('2d')!
    const background = context.getImageData(2, 2, 1, 1).data
    const transitions = (data: Uint8ClampedArray) => {
      let count = 0
      let previous = false
      for (let index = 0; index < data.length; index += 4) {
        const distance = Math.abs(data[index] - background[0]) + Math.abs(data[index + 1] - background[1]) + Math.abs(data[index + 2] - background[2])
        const inside = distance > 40
        if (inside && !previous) count++
        previous = inside
      }
      return count
    }
    let rows = 0
    let columns = 0
    for (let sample = 0; sample <= 40; sample++) {
      const fraction = 0.3 + 0.4 * sample / 40
      rows = Math.max(rows, transitions(context.getImageData(0, Math.round(element.height * fraction), element.width, 1).data))
      columns = Math.max(columns, transitions(context.getImageData(Math.round(element.width * fraction), 0, 1, element.height).data))
    }
    return Math.min(rows, columns)
  })
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
}

async function dragCanvas(page: Page, dx: number, dy: number) {
  const canvas = sceneCanvas(page)
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 8 })
  await page.mouse.up()
}

test('redraws the frozen Cube Wave for every pattern, palette, amplitude and frequency, and shares the speed', async ({ page }) => {
  await page.goto(`${route}?t=1.6`)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(badge(page, 'Paused at t = 1.60 s')).toBeVisible()
  await expect(clockTime(page)).toHaveText('t = 1.60 s')
  const canvas = sceneCanvas(page)
  await expect(canvas).toHaveAttribute('aria-label', /^Cube Wave: Linear Wave · 32 × 32 \(1,024 cubes\), Oceanic palette, Solid, 3\/4 Orbit, Perspective$/)
  await snapshotCanvas(canvas, 'linear')

  let previous = 'linear'
  for (const pattern of ['Radial Wave', 'Interference', 'Spiral']) {
    await option(page, 'Wave pattern', pattern).click()
    await expect(option(page, 'Wave pattern', pattern)).toHaveAttribute('aria-pressed', 'true')
    await expect(badge(page, `Cube Wave · ${pattern}`)).toBeVisible()
    await expect(canvas).toHaveAttribute('aria-label', new RegExp(`^Cube Wave: ${pattern} · 32 × 32`))
    await expect.poll(() => changedPixels(canvas, previous)).toBeGreaterThan(5000)
    await snapshotCanvas(canvas, pattern)
    previous = pattern
  }
  await option(page, 'Wave pattern', 'Linear Wave').click()
  await expect.poll(() => changedPixels(canvas, 'linear')).toBeLessThan(200)

  for (const palette of ['Blue Amber', 'Aurora', 'Spectrum']) {
    await option(page, 'Palette', palette).click()
    await expect(badge(page, palette)).toBeVisible()
    await expect(canvas).toHaveAttribute('aria-label', new RegExp(`, ${palette} palette, `))
    await expect.poll(() => changedPixels(canvas, previous)).toBeGreaterThan(5000)
    await snapshotCanvas(canvas, palette)
    previous = palette
  }
  await option(page, 'Palette', 'Oceanic').click()
  await expect.poll(() => changedPixels(canvas, 'linear')).toBeLessThan(200)

  await slider(page, 'Amplitude').fill('2')
  await expect(inspector(page)).toContainText(`Column tops y = A · h ∈ [−${formatNumber(2)}, ${formatNumber(2)}] on the floor y = ${formatNumber(waveFloor(2, 32), 3)}`)
  await expect.poll(() => changedPixels(canvas, 'linear')).toBeGreaterThan(5000)
  await snapshotCanvas(canvas, 'amplitude')
  await slider(page, 'Frequency').fill('3')
  await expect.poll(() => changedPixels(canvas, 'amplitude')).toBeGreaterThan(5000)

  await page.getByLabel('Speed').selectOption('2')
  await expect(badge(page, 'Paused at t = 1.60 s')).toBeVisible()
  await expectSharedPath(page, `${route}?amp=2&freq=3&speed=2&t=1.6`)
  await button(page, 'Play').click()
  await expect(badge(page, 'Playing · 2×')).toBeVisible()
  await expectSharedPath(page, `${route}?amp=2&freq=3&speed=2`)
})

test('pauses Cube Wave and keeps the frozen t through Wireframe and Top-Down Ortho with every cube distinguishable', async ({ page }) => {
  await page.goto(route)
  await expect(badge(page, 'Playing · 1×')).toBeVisible()
  await expect(clockTime(page)).not.toHaveText('t = 0.00 s')
  await button(page, 'Pause').click()
  await expect(button(page, 'Play')).toBeVisible()
  const frozen = (await clockTime(page).textContent())!
  const seconds = frozen.replace(/^t = | s$/g, '')
  await expect(badge(page, `Paused at t = ${seconds} s`)).toBeVisible()

  await option(page, 'Render', 'Wireframe').click()
  await expect(badge(page, 'Wireframe')).toBeVisible()
  await expect(clockTime(page)).toHaveText(frozen)

  const topDown = button(page, 'Top-Down Ortho')
  await topDown.click()
  await expect(topDown).toHaveAttribute('aria-pressed', 'true')
  await expect(badge(page, 'Top-Down · Orthographic')).toBeVisible()
  await expect(option(page, 'Camera', 'Top-Down')).toHaveAttribute('aria-pressed', 'true')
  await expect(option(page, 'Projection', 'Orthographic')).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(400)
  await expect(clockTime(page)).toHaveText(frozen)
  await expect(badge(page, `Paused at t = ${seconds} s`)).toBeVisible()
  const canvas = sceneCanvas(page)
  await expect.poll(() => separatedCubes(canvas)).toBeGreaterThanOrEqual(32)
  await expectSharedPath(page, `${route}?render=wireframe&proj=orthographic&cam=top&t=${Number(seconds)}`)

  await option(page, 'Render', 'Solid').click()
  await expect(clockTime(page)).toHaveText(frozen)
  await expect.poll(() => separatedCubes(canvas)).toBeGreaterThanOrEqual(32)

  await topDown.click()
  await expect(topDown).toHaveAttribute('aria-pressed', 'false')
  await expect(badge(page, '3/4 Orbit · Perspective')).toBeVisible()
  await expect(clockTime(page)).toHaveText(frozen)
  await expectSharedPath(page, `${route}?t=${Number(seconds)}`)

  await button(page, 'Play').click()
  await expect(badge(page, 'Playing · 1×')).toBeVisible()
  await expect(clockTime(page)).not.toHaveText(frozen)
})

test('auto-orbits Cube Wave by default and stops on pause, toggle, drag, and reduced motion', async ({ page }) => {
  const autoOrbit = page.getByRole('checkbox', { name: 'Auto-orbit' })
  const yaw = slider(page, 'Orbit yaw')

  await page.goto(route)
  await expect(autoOrbit).toBeChecked()
  await openDisclosure(page, /^Orbit/)
  await expect.poll(async () => Number(await yaw.inputValue())).toBeGreaterThan(37)
  await expect(badge(page, '3/4 Orbit · Perspective')).toBeVisible()
  await expectSharedPath(page, route)

  await button(page, 'Pause').click()
  const frozen = await yaw.inputValue()
  const canvas = sceneCanvas(page)
  await snapshotCanvas(canvas, 'paused')
  await page.waitForTimeout(400)
  await expect(yaw).toHaveValue(frozen)
  expect(await changedPixels(canvas, 'paused')).toBe(0)

  await button(page, 'Play').click()
  await autoOrbit.uncheck()
  await expect(yaw).toHaveValue('35')
  await expectSharedPath(page, `${route}?orbit=0`)
  await page.waitForTimeout(400)
  await expect(yaw).toHaveValue('35')

  await page.goto(`${route}?orbit=0&t=2`)
  await expect(autoOrbit).not.toBeChecked()
  await option(page, 'Camera', '3/4 Orbit').click()
  await expect(autoOrbit).toBeChecked()
  await openDisclosure(page, /^Orbit/)
  // 35° preset + 2 s · 8°/s; manual input continues from that angle instead of jumping back to the preset.
  await expect(yaw).toHaveValue('51')
  await expectSharedPath(page, `${route}?t=2`)
  await dragCanvas(page, 40, 20)
  await expect(autoOrbit).not.toBeChecked()
  await expect(badge(page, 'Orbit 31°, 38° · Perspective')).toBeVisible()
  await expectSharedPath(page, `${route}?yaw=31&pitch=38&t=2`)
  await button(page, 'Play').click()
  await page.waitForTimeout(400)
  await expect(yaw).toHaveValue('31')

  await button(page, 'Reset').click()
  await expect(autoOrbit).toBeChecked()
  await expect.poll(async () => Number(await yaw.inputValue())).toBeGreaterThan(36)
  await slider(page, 'Orbit pitch').fill('40')
  await expect(autoOrbit).not.toBeChecked()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(autoOrbit).toBeChecked()
  await expect(badge(page, 'Paused at t = 1.60 s')).toBeVisible()
  await openDisclosure(page, /^Orbit/)
  await expect(yaw).toHaveValue('48')
  await page.waitForTimeout(400)
  await expect(yaw).toHaveValue('48')
})

test('restores the default speed when switching compositions', async ({ page }) => {
  await page.goto(route)
  const speed = page.getByLabel('Speed')
  await speed.selectOption('2')
  await expect(badge(page, 'Playing · 2×')).toBeVisible()
  await expectSharedPath(page, `${route}?speed=2`)

  await option(page, 'Composition', 'Cube Wave').click()
  await expect(speed).toHaveValue('2')
  await option(page, 'Composition', 'Infinite Tunnel').click()
  await expect(speed).toHaveValue('1')
  await expect(badge(page, 'Playing · 1×')).toBeVisible()
  await expectSharedPath(page, `${route}?scene=tunnel`)
})

test('scrubs compositions on the Timeline within the current window and steps by 0.1 s', async ({ page }) => {
  await page.goto(`${route}?t=23.4`)
  const timeline = slider(page, 'Timeline')
  await expect(timeline).toHaveAttribute('max', '9.99')
  await expect(timeline).toHaveValue('3.4')
  await expect(timeline).toHaveAttribute('aria-valuetext', 't = 23.40 s')
  const canvas = sceneCanvas(page)
  await snapshotCanvas(canvas, 'before')
  await button(page, 'Next Frame').click()
  await expect(clockTime(page)).toHaveText('t = 23.50 s')
  await button(page, 'Previous Frame').click()
  await expect(clockTime(page)).toHaveText('t = 23.40 s')
  await expect.poll(() => changedPixels(canvas, 'before')).toBeLessThan(200)

  await timeline.fill('5')
  await expect(clockTime(page)).toHaveText('t = 25.00 s')
  await expect.poll(() => changedPixels(canvas, 'before')).toBeGreaterThan(5000)
  await expectSharedPath(page, `${route}?t=25`)

  await option(page, 'Composition', 'Exploded Cube').click()
  await expect(badge(page, 'Playing · 1×')).toBeVisible()
  await expect(timeline).toHaveAttribute('max', '5.99')
  await timeline.fill('3')
  await expect(badge(page, 'Paused at t = 3.00 s')).toBeVisible()
  await expect(badge(page, 'e = 1.00 · oscillating')).toBeVisible()
  await button(page, 'Next Frame').click()
  await expect(clockTime(page)).toHaveText('t = 3.10 s')
})

test('defaults Cube Wave to 32 × 32 from 768 px and 16 × 16 below it, and honors an explicit grid=32 on mobile', async ({ page }) => {
  await page.goto(route)
  await expect(badge(page, '32 × 32 grid')).toBeVisible()
  await expect(badge(page, '1,024 cubes · 8,192 v')).toBeVisible()
  await expect(option(page, 'Grid density', '32 × 32')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Responsive default: 32 × 32 at 768 px and wider, 16 × 16 on narrower screens.')).toBeVisible()

  await page.setViewportSize({ width: 767, height: 844 })
  await expect(badge(page, '16 × 16 grid')).toBeVisible()
  await expect(badge(page, '256 cubes · 2,048 v')).toBeVisible()
  await page.setViewportSize({ width: 768, height: 844 })
  await expect(badge(page, '32 × 32 grid')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(route)
  await expect(badge(page, '16 × 16 grid')).toBeVisible()
  await expect(option(page, 'Grid density', '16 × 16')).toHaveAttribute('aria-pressed', 'true')
  await expectSharedPath(page, route)
  await expectNoHorizontalOverflow(page)

  await page.goto(`${route}?grid=32`)
  await expect(badge(page, '32 × 32 grid')).toBeVisible()
  await expect(badge(page, '1,024 cubes · 8,192 v')).toBeVisible()
  await expect(option(page, 'Grid density', '32 × 32')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Fixed at 32 × 32 on every screen (kept in the share link).')).toBeVisible()
  await expect(sceneCanvas(page)).toHaveAttribute('aria-label', /^Cube Wave: Linear Wave · 32 × 32 \(1,024 cubes\)/)
  await expectNoHorizontalOverflow(page)
  const canvas = sceneCanvas(page)
  await snapshotCanvas(canvas, 'mobile32')
  await expect.poll(() => changedPixels(canvas, 'mobile32')).toBeGreaterThan(1000)
  await expectSharedPath(page, `${route}?grid=32`)

  await button(page, 'Use responsive default').click()
  await expect(badge(page, '16 × 16 grid')).toBeVisible()
  await expectSharedPath(page, route)
  await option(page, 'Grid density', '24 × 24').click()
  await expect(badge(page, '576 cubes · 4,608 v')).toBeVisible()
  await expectSharedPath(page, `${route}?grid=24`)
})

test('animates the Infinite Tunnel, frames the Double Helix from Side, 3/4 and Top-Down, and tracks an Exploded Cube piece', async ({ page }) => {
  await page.goto(route)
  const canvas = sceneCanvas(page)

  await option(page, 'Composition', 'Infinite Tunnel').click()
  await expect(badge(page, 'Infinite Tunnel')).toBeVisible()
  await expect(badge(page, '24 cubes · 192 v')).toBeVisible()
  await expect(badge(page, 'See-through wireframe')).toBeVisible()
  await expect(badge(page, 'Looking straight ahead · Perspective')).toBeVisible()
  await expect(group(page, 'Render')).toHaveCount(0)
  await expect(group(page, 'Camera')).toHaveCount(0)
  await expect(page.getByText('Infinite Tunnel is always drawn as see-through wireframe edges.')).toBeVisible()
  await snapshotCanvas(canvas, 'tunnel')
  await expect.poll(() => changedPixels(canvas, 'tunnel')).toBeGreaterThan(1000)
  await slider(page, 'Cubes').fill('30')
  await expect(badge(page, '30 cubes · 240 v')).toBeVisible()
  await expectSharedPath(page, `${route}?scene=tunnel&count=30`)

  await option(page, 'Composition', 'Double Helix').click()
  await expect(badge(page, 'Double Helix')).toBeVisible()
  await expect(badge(page, '54 cubes · 432 v')).toBeVisible()
  await expect(group(page, 'Camera').getByRole('button')).toHaveText(['Side', '3/4', 'Top-Down'])
  await expect(option(page, 'Camera', '3/4')).toHaveAttribute('aria-pressed', 'true')
  await expect(inspector(page)).toContainText('Strand B = strand A + 180°')
  await button(page, 'Pause').click()
  const seconds = Number((await clockTime(page).textContent())!.replace(/^t = | s$/g, ''))
  await snapshotCanvas(canvas, 'helix-3/4')
  let previous = 'helix-3/4'
  for (const camera of ['Side', 'Top-Down']) {
    await option(page, 'Camera', camera).click()
    await expect(badge(page, `${camera} · Perspective`)).toBeVisible()
    await expect.poll(() => changedPixels(canvas, previous)).toBeGreaterThan(5000)
    await snapshotCanvas(canvas, camera)
    previous = camera
  }
  await expectSharedPath(page, `${route}?scene=helix&cam=top&t=${seconds}`)
  await option(page, 'Camera', 'Side').click()
  await expectSharedPath(page, `${route}?scene=helix&cam=side&t=${seconds}`)

  await option(page, 'Composition', 'Exploded Cube').click()
  await expect(badge(page, 'Exploded Cube')).toBeVisible()
  await expect(badge(page, '27 cubes · 216 v')).toBeVisible()
  await expect(badge(page, /^e = \d\.\d{2} · oscillating$/)).toBeVisible()
  await expect(badge(page, 'Playing · 1×')).toBeVisible()
  await expect(inspector(page)).toContainText('Corner (+1, +1, +1) · local radial travel')
  await option(page, 'Separation', 'Manual').click()
  await slider(page, 'Separation e').fill('0.5')
  await expect(badge(page, 'e = 0.50 · manual')).toBeVisible()
  const assembled = pieceCenter(TRACKED_PIECE, 0)
  const separated = pieceCenter(TRACKED_PIECE, 0.5)
  const travel = Math.hypot(separated[0] - assembled[0], separated[1] - assembled[1], separated[2] - assembled[2])
  await expect(inspector(page)).toContainText(`local radial travel ${formatNumber(travel, 3)} along its own diagonal`)
  await page.getByRole('checkbox', { name: 'Track corner piece (+1, +1, +1)' }).uncheck()
  await expect(inspector(page)).toContainText(`Separation e = ${formatNumber(0.5)} · whole-cube spin ψ =`)
  await expectSharedPath(page, `${route}?scene=exploded&explode=0.5&track=0`)
})

test('round-trips a shared paused composition, orbits by drag, and falls back to the default Cube Wave on invalid links', async ({ page }) => {
  const shared = `${route}?pattern=spiral&grid=24&amp=1.2&freq=3&palette=spectrum&render=solid-wireframe&cam=low&t=2.4`
  await page.goto(shared)
  await expect(button(page, 'Play')).toBeVisible()
  await expect(clockTime(page)).toHaveText('t = 2.40 s')
  for (const text of ['Cube Wave · Spiral', '24 × 24 grid', '576 cubes · 4,608 v', 'Paused at t = 2.40 s', 'Low Angle · Perspective', 'Solid + Wireframe', 'Spectrum']) {
    await expect(badge(page, text)).toBeVisible()
  }
  await expect(slider(page, 'Amplitude')).toHaveValue('1.2')
  await expect(slider(page, 'Frequency')).toHaveValue('3')
  await expectSharedPath(page, shared)
  const canvas = sceneCanvas(page)
  await expect(canvas).toHaveAttribute('aria-label', /^Cube Wave: Spiral · 24 × 24 \(576 cubes\), Spectrum palette, Solid \+ Wireframe, Low Angle, Perspective$/)
  const signature = await canvasSignature(canvas)

  await page.goto(shared)
  await expect(clockTime(page)).toHaveText('t = 2.40 s')
  await expect.poll(async () => {
    const again = await canvasSignature(canvas)
    return Math.max(...again.map((value, index) => Math.abs(value - signature[index])))
  }).toBeLessThan(1)

  await dragCanvas(page, 40, 20)
  await expect(badge(page, 'Orbit 8°, 18° · Perspective')).toBeVisible()
  await expect(badge(page, 'Paused at t = 2.40 s')).toBeVisible()
  const orbit = await openDisclosure(page, /^Orbit/)
  await expect(orbit.locator('summary')).toHaveText('Orbit · custom')
  await expect(slider(page, 'Orbit yaw')).toHaveValue('8')
  await expect(slider(page, 'Orbit pitch')).toHaveValue('18')
  await expectSharedPath(page, `${route}?pattern=spiral&grid=24&amp=1.2&freq=3&palette=spectrum&render=solid-wireframe&cam=low&yaw=8&pitch=18&t=2.4`)
  await button(page, 'Back to camera preset').click()
  await expect(badge(page, 'Low Angle · Perspective')).toBeVisible()
  await expectSharedPath(page, shared)

  await openDisclosure(page, 'Presets')
  const preset = page.getByRole('button', { name: /^Interference Wave/ })
  await preset.click()
  await expect(preset).toHaveAttribute('aria-pressed', 'true')
  await expect(badge(page, 'Cube Wave · Interference')).toBeVisible()
  await expect(badge(page, 'Aurora')).toBeVisible()
  await expect(badge(page, 'Playing · 1×')).toBeVisible()
  await expectSharedPath(page, `${route}?pattern=interference&palette=aurora`)

  await page.getByRole('navigation', { name: '3D Graphics workbenches' }).getByRole('link', { name: 'Scenes' }).click()
  await expect(page).toHaveURL(route)
  await expect(badge(page, 'Cube Wave · Linear Wave')).toBeVisible()
  await expect(badge(page, 'Oceanic')).toBeVisible()

  for (const query of ['render=vertices', 'grid=13', 'amp=5', 'speed=3', 'proj=ortho', 'yaw=10', 't=-1', 'scene=tunnel&render=solid', 'pattern=radial&pattern=spiral']) {
    await page.goto(`${route}?${query}`)
    await expect(page.getByRole('alert')).toContainText('The default preset will be used.')
    await expect(option(page, 'Composition', 'Cube Wave')).toHaveAttribute('aria-pressed', 'true')
    await expect(badge(page, 'Cube Wave · Linear Wave')).toBeVisible()
    await expect(badge(page, '3/4 Orbit · Perspective')).toBeVisible()
  }
})

test('explains each composition with live formulas in Mathematical Insight', async ({ page }) => {
  await page.goto(`${route}?t=1.6`)
  const insight = await openDisclosure(page, 'Mathematical Insight')
  await expect(insight.getByRole('heading', { name: 'Linear Wave: one height per grid cell' })).toBeVisible()
  await expect(insight).toContainText('Live sample, cell')
  await expect(insight).toContainText('at t = 1.60 s')
  await expect(insight.getByRole('heading', { name: 'Why every column stays readable without lighting' })).toBeVisible()
  await expect(insight.locator('.katex').first()).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)
  await expect(insight.locator('.katex .texttt')).toHaveText(/^#[0-9a-f]{6}$/)

  await option(page, 'Wave pattern', 'Spiral').click()
  await expect(insight.getByRole('heading', { name: 'Spiral: one height per grid cell' })).toBeVisible()
  await option(page, 'Composition', 'Infinite Tunnel').click()
  await expect(insight.getByRole('heading', { name: 'Concentric cubes sliding along −Z' })).toBeVisible()
  await option(page, 'Composition', 'Double Helix').click()
  await expect(insight.getByRole('heading', { name: 'Two strands, one helix' })).toBeVisible()
  await option(page, 'Composition', 'Exploded Cube').click()
  await expect(insight.getByRole('heading', { name: 'Local radial travel' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Whole-cube rotation' })).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)
})
