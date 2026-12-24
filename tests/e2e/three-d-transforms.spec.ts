import { expect, test, type Locator, type Page } from '@playwright/test'
import { CUBE_FACES } from '../../src/modules/graphics3d/engine/geometry'
import { DEFAULT_TRANSFORMS, transformsPresets } from '../../src/modules/graphics3d/presets'
import { cameraHandoffHref, pipelineHandoffHref } from '../../src/modules/graphics3d/sharing'

const route = '/3d/transforms'
const TOPOLOGY = '8 vertices · 12 edges · 6 faces (12 triangles)'
const VIOLET = 0xd7bcff
const FACE_COLORS = CUBE_FACES.map(({ color }) => parseInt(color.slice(1), 16))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Live inspector' })
const badge = (page: Page, text: string) => inspector(page).locator('.three-d-badge', { hasText: text })
const cubeCanvas = (page: Page) => page.getByRole('img', { name: /^Cube rendered as / })
const playback = (page: Page) => page.getByRole('group', { name: 'Playback' })
const shareUrl = (page: Page) => page.getByRole('textbox', { name: 'Share URL' })

test.use({ deviceScaleFactor: 2 })

function pathAndSearch(page: Page) {
  const url = new URL(page.url())
  return url.pathname + url.search
}

async function openShare(page: Page) {
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
}

async function expectSharedPath(page: Page, href: string) {
  await openShare(page)
  await expect.poll(async () => {
    const url = new URL(await shareUrl(page).inputValue())
    return url.pathname + url.search
  }).toBe(href)
}

async function expectRotation(page: Page, rx: number, ry: number, rz: number) {
  await expect(slider(page, 'Rotate X')).toHaveValue(String(rx))
  await expect(slider(page, 'Rotate Y')).toHaveValue(String(ry))
  await expect(slider(page, 'Rotate Z')).toHaveValue(String(rz))
  const degrees = (value: number) => `${value < 0 ? '−' : ''}${Math.abs(value)}°`
  const readout = `R = (${degrees(rx)}, ${degrees(ry)}, ${degrees(rz)})`
  await expect(badge(page, readout)).toBeVisible()
  await expect(cubeCanvas(page)).toHaveAttribute('aria-label', new RegExp(`at ${readout.replace(/[()]/g, '\\$&')}$`))
}

/** Counts canvas pixels per exact `0xRRGGBB` color (alpha ignored). */
async function colorHistogram(canvas: Locator): Promise<Map<number, number>> {
  const entries = await canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    const counts = new Map<number, number>()
    for (let index = 0; index < data.length; index += 4) {
      const rgb = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2]
      counts.set(rgb, (counts.get(rgb) ?? 0) + 1)
    }
    return [...counts]
  })
  return new Map(entries)
}

async function canvasDigest(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let hash = 0
    for (let index = 0; index < data.length; index += 4) hash = (Math.imul(hash, 31) + data[index] + data[index + 1] * 7 + data[index + 2] * 13) | 0
    return hash
  })
}

async function pixelsNear(canvas: Locator, color: number, tolerance = 12) {
  const histogram = await colorHistogram(canvas)
  let count = 0
  for (const [rgb, pixels] of histogram) {
    const distance = Math.max(
      Math.abs(((rgb >> 16) & 255) - ((color >> 16) & 255)),
      Math.abs(((rgb >> 8) & 255) - ((color >> 8) & 255)),
      Math.abs((rgb & 255) - (color & 255)),
    )
    if (distance <= tolerance) count += pixels
  }
  return count
}

test('opens the clean, stationary University Assignment cube', async ({ page }) => {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1, name: 'Cube & Transforms' })).toBeVisible()
  await expect(badge(page, 'University Assignment')).toBeVisible()
  await expect(badge(page, TOPOLOGY)).toBeVisible()
  await expect(badge(page, 'Solid')).toBeVisible()
  await expectRotation(page, 22, -32, 8)
  await expect(button(page, 'Solid')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Auto-rotate: Off')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('checkbox', { name: 'Triangle Diagonals' })).not.toBeChecked()
  await expect(playback(page)).toHaveCount(0)

  const canvas = cubeCanvas(page)
  await expect.poll(async () => {
    const histogram = await colorHistogram(canvas)
    return FACE_COLORS.filter(color => (histogram.get(color) ?? 0) > 500).length
  }).toBe(3)
  const first = await canvasDigest(canvas)
  await page.waitForTimeout(400)
  expect(await canvasDigest(canvas)).toBe(first)
  await expectSharedPath(page, route)

  await page.locator('summary', { hasText: 'Scale, Translate & Vertex Trail' }).click()
  for (const name of ['World Axes', 'Ghost Silhouette', 'Vertex Trail']) {
    await expect(page.getByRole('checkbox', { name })).not.toBeChecked()
  }
  await expect(page.getByRole('combobox', { name: 'Inspected vertex' })).toHaveValue('')
})

test('keeps the X / Y / Z sliders and canvas drag-to-rotate in sync, and Reset restores the assignment pose', async ({ page }) => {
  await page.goto(route)
  await slider(page, 'Rotate Y').fill('10')
  await expectRotation(page, 22, 10, 8)
  await expect(badge(page, 'Custom')).toBeVisible()

  const box = (await cubeCanvas(page).boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 20, { steps: 8 })
  await page.mouse.up()
  await expectRotation(page, 32, 30, 8)
  await expectSharedPath(page, '/3d/transforms?rx=32&ry=30')

  await button(page, 'Auto-rotate: Off').click()
  await expect(button(page, 'Auto-rotate: On')).toHaveAttribute('aria-pressed', 'true')
  await expect(slider(page, 'Rotate Y')).not.toHaveValue('30')
  await button(page, 'Auto-rotate: On').click()
  const stopped = await slider(page, 'Rotate Y').inputValue()
  await page.waitForTimeout(300)
  await expect(slider(page, 'Rotate Y')).toHaveValue(stopped)

  await button(page, 'Reset').click()
  await expectRotation(page, 22, -32, 8)
  await expect(badge(page, 'University Assignment')).toBeVisible()
  await expect(page).toHaveURL(route)
})

test('hands Auto-rotate over to manual dragging and the rotation sliders, but not to other controls', async ({ page }) => {
  await page.goto(route)
  await button(page, 'Auto-rotate: Off').click()
  await expect(slider(page, 'Rotate Y')).not.toHaveValue('-32')
  await button(page, 'Wireframe').click()
  await expect(button(page, 'Auto-rotate: On')).toBeVisible()

  const box = (await cubeCanvas(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 8 })
  await expect(button(page, 'Auto-rotate: Off')).toHaveAttribute('aria-pressed', 'false')
  await page.mouse.up()
  const dragged = await slider(page, 'Rotate Y').inputValue()
  await page.waitForTimeout(300)
  await expect(slider(page, 'Rotate Y')).toHaveValue(dragged)

  for (const [axis, value] of [['X', '40'], ['Y', '15'], ['Z', '-20']]) {
    await button(page, 'Auto-rotate: Off').click()
    await expect(button(page, 'Auto-rotate: On')).toBeVisible()
    await slider(page, `Rotate ${axis}`).fill(value)
    await expect(button(page, 'Auto-rotate: Off')).toBeVisible()
    await expect(slider(page, `Rotate ${axis}`)).toHaveValue(value)
  }
  const stopped = await slider(page, 'Rotate Y').inputValue()
  await page.waitForTimeout(300)
  await expectRotation(page, 40, Number(stopped), -20)
})

test('switches render modes in place and draws Triangle Diagonals in a distinct style', async ({ page }) => {
  await page.goto(route)
  await slider(page, 'Rotate Z').fill('30')
  for (const mode of ['Vertices', 'Wireframe', 'Solid + Wireframe', 'Solid']) {
    await button(page, mode).click()
    await expect(button(page, mode)).toHaveAttribute('aria-pressed', 'true')
    await expect(cubeCanvas(page)).toHaveAttribute('aria-label', new RegExp(`^Cube rendered as ${mode.replace('+', '\\+')} at`))
    await expect(badge(page, TOPOLOGY)).toBeVisible()
    await expectRotation(page, 22, -32, 30)
  }

  await button(page, 'Wireframe').click()
  const canvas = cubeCanvas(page)
  await expect.poll(() => pixelsNear(canvas, VIOLET)).toBe(0)
  await page.getByRole('checkbox', { name: 'Triangle Diagonals' }).check()
  await expect.poll(() => pixelsNear(canvas, VIOLET)).toBeGreaterThan(200)
  await expectRotation(page, 22, -32, 30)
  await expectSharedPath(page, '/3d/transforms?rz=30&render=wireframe&diag=1')
})

test('reads out p_local and p_world = M · p_local for the vertex trail under T · R · S', async ({ page }) => {
  await page.goto(route)
  await page.locator('summary', { hasText: 'Presets' }).click()
  await page.getByRole('button', { name: /^Single-Axis Orbit Trace/ }).click()
  await expect(badge(page, 'Single-Axis Orbit Trace')).toBeVisible()
  await expectRotation(page, 0, 45, 0)
  await expect(inspector(page)).toContainText('V6 p_local = (1, 1, 1) → p_world = M · p_local = (1.41, 1.00, 0.00)')

  await page.locator('summary', { hasText: 'Scale, Translate & Vertex Trail' }).click()
  for (const name of ['World Axes', 'Ghost Silhouette', 'Vertex Trail']) {
    await expect(page.getByRole('checkbox', { name })).toBeChecked()
  }
  await expect(page.getByRole('combobox', { name: 'Inspected vertex' })).toHaveValue('6')
  const preset = transformsPresets.find(({ id }) => id === 'single-axis-orbit-trace')!
  await expectSharedPath(page, preset.href)

  await slider(page, 'Scale X').fill('2')
  await slider(page, 'Translate X').fill('1')
  await expect(badge(page, 'S = (2.00, 1.00, 1.00)')).toBeVisible()
  await expect(badge(page, 'T = (1.00, 0.00, 0.00)')).toBeVisible()
  await expect(inspector(page)).toContainText('p_world = M · p_local = (3.12, 1.00, −0.71)')

  await page.getByRole('combobox', { name: 'Inspected vertex' }).selectOption('0')
  await expect(inspector(page)).toContainText('V0 p_local = (−1, −1, −1) → p_world = M · p_local = (−1.12, −1.00, 0.71)')
  await expect(page.getByRole('link', { name: 'Trace V0 in Pipeline →' })).toBeVisible()
})

test('runs Order Matters synchronously: R → T spins at d while T → R orbits, and Swap Order exchanges them', async ({ page }) => {
  await page.goto(route)
  await button(page, 'Order Matters').click()
  await expect(playback(page).getByRole('status')).toHaveText('Playing')
  await expect(page.getByRole('img', { name: 'Rotate → Translate cube, M = T(d) · R(θ)' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Translate → Rotate cube, M = R(θ) · T(d)' })).toBeVisible()
  await expect(badge(page, 'Synchronized · playing')).toBeVisible()

  // Pause mid-sweep, where one frame visibly moves the orbiting center.
  await expect.poll(async () => Number(/[\d.]+/.exec(await playback(page).locator('.three-d-time').innerText())![0]), { intervals: [50] })
    .toBeGreaterThan(0.6)
  await playback(page).getByRole('button', { name: 'Pause' }).click()
  await expect(playback(page).getByRole('status')).toHaveText('Paused')
  const left = inspector(page).locator('p', { hasText: /^Left/ })
  const right = inspector(page).locator('p', { hasText: /^Right/ })
  await expect(left).toContainText('Left · Rotate → Translate · center c = (1.40, 0.00, 0.00) · |c| = 1.40 · fixed at d')
  await expect(right).toContainText('Right · Translate → Rotate')
  await expect(right).toContainText('|c| = 1.40 · orbits the origin')

  const before = await right.textContent()
  const paused = await badge(page, 'Paused at t =').textContent()
  await playback(page).getByRole('button', { name: 'Next Frame' }).click()
  await expect(badge(page, 'Paused at t =')).not.toHaveText(paused!)
  await expect(right).not.toHaveText(before!)
  await expect(left).toContainText('center c = (1.40, 0.00, 0.00)')

  const frozen = await badge(page, 'Paused at t =').textContent()
  const time = Number(/t = ([\d.]+) s/.exec(frozen!)![1])
  await expectSharedPath(page, `/3d/transforms?mode=order&t=${time}`)

  await button(page, 'Swap Order').click()
  await expect(left).toContainText('Left · Translate → Rotate')
  await expect(left).toContainText('orbits the origin')
  await expect(right).toContainText('Right · Rotate → Translate · center c = (1.40, 0.00, 0.00)')
  await expect(badge(page, 'Paused at t =')).toHaveText(frozen!)
  await expect(page.getByRole('img', { name: /cube, M = / }).first()).toHaveAttribute('aria-label', 'Translate → Rotate cube, M = R(θ) · T(d)')
  await expectSharedPath(page, `/3d/transforms?mode=order&order=tr&t=${time}`)
})

test('scrubs the Order Matters cycle on the Timeline and steps it by 0.1 s', async ({ page }) => {
  await page.goto(`${route}?mode=order&t=1.6`)
  const controls = playback(page)
  const timeline = controls.getByRole('slider', { name: 'Timeline', exact: true })
  const time = controls.locator('.three-d-time')
  await expect(timeline).toHaveValue('1.6')
  await expect(timeline).toHaveAttribute('aria-valuetext', 't = 1.60 s')

  await controls.getByRole('button', { name: 'Next Frame' }).click()
  await expect(time).toHaveText('t = 1.70 s')
  await expect(timeline).toHaveValue('1.7')
  await controls.getByRole('button', { name: 'Previous Frame' }).click()
  await controls.getByRole('button', { name: 'Previous Frame' }).click()
  await expect(time).toHaveText('t = 1.50 s')

  await controls.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(controls.getByRole('status')).toHaveText('Playing')
  await timeline.fill('2.5')
  await expect(controls.getByRole('status')).toHaveText('Paused')
  await expect(time).toHaveText('t = 2.50 s')
  await expect(badge(page, 'θ = 120.0° of 120°')).toBeVisible()
  await expectSharedPath(page, '/3d/transforms?mode=order&t=2.5')

  await timeline.press('End')
  await expect(time).toHaveText('t = 4.99 s')
  await expect(timeline).toHaveValue('4.99')
})

test('hands the exact pose to Camera and Pipeline only through the explicit links', async ({ page }) => {
  await page.goto(route)
  await slider(page, 'Rotate X').fill('-40')
  const posed = { ...DEFAULT_TRANSFORMS, pose: { ...DEFAULT_TRANSFORMS.pose, rx: -40 } }
  await expect(page.getByRole('link', { name: 'Inspect in Camera →' })).toHaveAttribute('href', cameraHandoffHref(posed))

  await page.getByRole('link', { name: 'Trace V6 in Pipeline →' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Rendering Pipeline' })).toBeVisible()
  expect(pathAndSearch(page)).toBe(pipelineHandoffHref(posed))
  expect(pathAndSearch(page)).toContain('rx=-40')

  await page.getByRole('navigation', { name: '3D Graphics workbenches' }).getByRole('link', { name: 'Transforms' }).click()
  await expect(page).toHaveURL(route)
  await expectRotation(page, 22, -32, 8)
})

test('round-trips a shared pose and falls back to the default preset on an invalid link', async ({ page }) => {
  const shared = '/3d/transforms?rx=10&ry=20&rz=30&render=wireframe&diag=1&axes=1'
  await page.goto(shared)
  await expectRotation(page, 10, 20, 30)
  await expect(button(page, 'Wireframe')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('checkbox', { name: 'Triangle Diagonals' })).toBeChecked()
  await expectSharedPath(page, shared)

  await page.goto('/3d/transforms?rx=999')
  await expect(page.getByRole('alert')).toContainText('The default preset will be used.')
  await expectRotation(page, 22, -32, 8)
  await expect(badge(page, 'University Assignment')).toBeVisible()
})

test('explains M = T · R · S with live matrices in Mathematical Insight', async ({ page }) => {
  await page.goto(route)
  const insight = page.locator('details', { has: page.locator('summary', { hasText: 'Mathematical Insight' }) })
  await insight.locator('summary').click()
  await expect(insight.getByRole('heading', { name: 'Model matrix M = T · R · S' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Rotation R = R_z · R_y · R_x' })).toBeVisible()
  await expect(insight.locator('.katex').first()).toBeVisible()
  await expect(insight).toContainText('Live vertex V6')

  await button(page, 'Order Matters').click()
  await expect(insight.locator('summary')).toContainText('M = T(d) · R(θ) versus M = R(θ) · T(d)')
  await expect(insight.getByRole('heading', { name: 'Matrix multiplication does not commute' })).toBeVisible()
})
