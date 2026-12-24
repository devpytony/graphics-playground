import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  CAMERA_VIEW_FRAME, COMPARISON_FRAME, OBSERVER_ORBITS, compareProjection, compareRelative, cubeRotation, inspectorFocus,
  inspectorMatrices, observerCamera, projectionCamera, projectVertex, testCubeCenter,
} from '../../src/modules/graphics3d/engine/camera'
import { CUBE_FACES } from '../../src/modules/graphics3d/engine/geometry'
import { THREE_D_RGB } from '../../src/modules/graphics3d/engine/colors'
import { formatNumber, formatTuple } from '../../src/modules/graphics3d/format'
import { cameraMatrices, transformPoint } from '../../src/modules/graphics3d/math/mat4'
import { DEFAULT_CAMERA, defaultCameraState } from '../../src/modules/graphics3d/presets'
import { cameraPipelineHandoffHref } from '../../src/modules/graphics3d/sharing'
import type { CameraState, Projection, Vec3, VertexIndex } from '../../src/modules/graphics3d/types'

const route = '/3d/camera'
const ORANGE = 0xffc284
const HALO = 0x0c121a
const FACE_COLORS = CUBE_FACES.map(({ color }) => parseInt(color.slice(1), 16))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const inspector = (page: Page) => page.getByRole('region', { name: 'Live inspector' })
const badge = (page: Page, text: string) => inspector(page).locator('.three-d-badge', { hasText: text })
const observerCanvas = (page: Page) => page.getByRole('img', { name: /^Observer View/ })
const cameraCanvas = (page: Page) => page.getByRole('img', { name: /^Camera View:/ })
const relativeCanvas = (page: Page) => page.getByRole('img', { name: /^Landmark-free Camera View/ })
const projectionCanvas = (page: Page, projection: 'Perspective' | 'Orthographic') =>
  page.getByRole('img', { name: new RegExp(`^${projection} viewport`) })
const shareUrl = (page: Page) => page.getByRole('textbox', { name: 'Share URL' })

test.use({ deviceScaleFactor: 2 })

function pathAndSearch(page: Page) {
  const url = new URL(page.url())
  return url.pathname + url.search
}

async function expectSharedPath(page: Page, href: string) {
  const share = page.locator('details.share-tools')
  if (!await share.evaluate((element: HTMLDetailsElement) => element.open)) await share.locator('summary').click()
  await expect.poll(async () => {
    const url = new URL(await shareUrl(page).inputValue())
    return url.pathname + url.search
  }).toBe(href)
}

function inspectorTrace(state: CameraState, vertex: VertexIndex = state.vertex) {
  return projectVertex(vertex, cubeRotation(state.rotation), inspectorMatrices(state))
}

function screenBadge(state: CameraState, vertex: VertexIndex = state.vertex) {
  const { screen } = inspectorTrace(state, vertex).trace
  return `Screen (${formatNumber(screen!.x, 1)}, ${formatNumber(screen!.y, 1)}) px`
}

/** Per-sample RGB of canvas device pixels at CSS offsets from `center`. */
async function sampleCss(canvas: Locator, center: { x: number; y: number }, offsets: [number, number][]) {
  return canvas.evaluate((element: HTMLCanvasElement, { cx, cy, points }) => {
    const rect = element.getBoundingClientRect()
    const scale = element.width / rect.width
    const context = element.getContext('2d')!
    return points.map(([dx, dy]) => {
      const { data } = context.getImageData(Math.floor((cx + dx) * scale), Math.floor((cy + dy) * scale), 1, 1)
      return (data[0] << 16) | (data[1] << 8) | data[2]
    })
  }, { cx: center.x, cy: center.y, points: offsets })
}

const near = (rgb: number, color: number, tolerance: number) => Math.max(
  Math.abs(((rgb >> 16) & 255) - ((color >> 16) & 255)),
  Math.abs(((rgb >> 8) & 255) - ((color >> 8) & 255)),
  Math.abs((rgb & 255) - (color & 255)),
) <= tolerance

const RING_OFFSETS: [number, number][] = [[8, 0], [-8, 0], [0, 8], [0, -8]]
const HALO_OFFSETS: [number, number][] = [[9.75, 0], [-9.75, 0], [0, 9.75], [0, -9.75]]

/** The shared highlight style: an orange ring of radius 8 inside a dark halo, centered on `center` (CSS px). */
async function expectRingAt(canvas: Locator, center: { x: number; y: number }) {
  await expect.poll(async () => {
    const ring = await sampleCss(canvas, center, RING_OFFSETS)
    const halo = await sampleCss(canvas, center, HALO_OFFSETS)
    return ring.every(rgb => near(rgb, ORANGE, 24)) && halo.every(rgb => near(rgb, HALO, 40))
  }).toBe(true)
}

async function cameraViewPoint(canvas: Locator, state: CameraState) {
  const box = (await canvas.boundingBox())!
  const { screen } = inspectorTrace(state).trace
  return { x: (screen!.x / CAMERA_VIEW_FRAME.width) * box.width, y: (screen!.y / CAMERA_VIEW_FRAME.height) * box.height }
}

/** Projects world points exactly like the Observer View renderer for the given observer preset. */
async function observerPoints(canvas: Locator, state: CameraState, points: Vec3[]) {
  const { width, height } = await canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element.getBoundingClientRect()
    return { width, height }
  })
  const spec = observerCamera(OBSERVER_ORBITS[state.observer], inspectorFocus(state), width / height)
  const { viewProjection } = cameraMatrices(spec, width / height)
  return points.map(point => {
    const [x, y, , w] = transformPoint(viewProjection, point)
    return { x: (x / w + 1) * 0.5 * width, y: (1 - y / w) * 0.5 * height }
  })
}

async function expectTripleHighlight(page: Page, state: CameraState) {
  const { trace, planeWorld } = inspectorTrace(state)
  const [vertex, plane] = await observerPoints(observerCanvas(page), state, [trace.world, planeWorld])
  await expectRingAt(observerCanvas(page), vertex)
  await expectRingAt(observerCanvas(page), plane)
  await expectRingAt(cameraCanvas(page), await cameraViewPoint(cameraCanvas(page), state))
}

async function canvasDigest(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let hash = 0
    for (let index = 0; index < data.length; index += 4) hash = (Math.imul(hash, 31) + data[index] + data[index + 1] * 7 + data[index + 2] * 13) | 0
    return hash
  })
}

/** Device pixels painted in one of the exact cube face colors. */
async function facePixels(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement, colors) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    const palette = new Set(colors)
    let count = 0
    for (let index = 0; index < data.length; index += 4) {
      if (palette.has((data[index] << 16) | (data[index + 1] << 8) | data[index + 2])) count++
    }
    return count
  }, FACE_COLORS)
}

test('opens Camera Inspector with a synchronized Observer View and Camera View', async ({ page }) => {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1, name: 'Camera & Projection' })).toBeVisible()
  await expect(button(page, 'Camera Inspector')).toHaveAttribute('aria-pressed', 'true')
  await expect(badge(page, 'Camera Inspector (Perspective)')).toBeVisible()
  await expect(badge(page, 'Vertex V6')).toBeVisible()
  await expect(badge(page, 'Converging rays')).toBeVisible()
  const { trace, plane } = inspectorTrace(DEFAULT_CAMERA)
  await expect(badge(page, `World ${formatTuple(trace.world)}`)).toBeVisible()
  await expect(badge(page, `Plane P′ ${formatTuple(plane)}`)).toBeVisible()
  await expect(badge(page, screenBadge(DEFAULT_CAMERA))).toBeVisible()

  await expect(observerCanvas(page)).toHaveAttribute('aria-label', /3\/4 View.*Perspective view volume.*converging rays to V6$/)
  await expect(cameraCanvas(page)).toHaveAttribute('aria-label', /V6 ringed$/)
  await expect.poll(() => facePixels(cameraCanvas(page))).toBeGreaterThan(20_000)
  await expect.poll(() => facePixels(observerCanvas(page))).toBeGreaterThan(5_000)
  await expectTripleHighlight(page, DEFAULT_CAMERA)

  await expect(button(page, '3/4 View')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('link', { name: 'Trace V6 in Pipeline →' })).toHaveAttribute('href', cameraPipelineHandoffHref(DEFAULT_CAMERA))
  await expectSharedPath(page, route)
})

test('moves the triple highlight with the tracked vertex, a canvas pick, and the projection', async ({ page }) => {
  await page.goto(route)
  const before = await canvasDigest(observerCanvas(page))
  await button(page, 'V2').click()
  const v2: CameraState = { ...DEFAULT_CAMERA, vertex: 2 }
  await expect(badge(page, 'Vertex V2')).toBeVisible()
  await expect(badge(page, screenBadge(v2))).toBeVisible()
  await expect(cameraCanvas(page)).toHaveAttribute('aria-label', /V2 ringed$/)
  expect(await canvasDigest(observerCanvas(page))).not.toBe(before)
  await expectTripleHighlight(page, v2)

  const v4 = await cameraViewPoint(cameraCanvas(page), { ...DEFAULT_CAMERA, vertex: 4 })
  await cameraCanvas(page).click({ position: v4 })
  await expect(badge(page, 'Vertex V4')).toBeVisible()
  await expect(button(page, 'V4')).toHaveAttribute('aria-pressed', 'true')

  await button(page, 'Orthographic').click()
  const ortho: CameraState = { ...DEFAULT_CAMERA, vertex: 4, projection: 'orthographic' }
  const { trace, plane } = inspectorTrace(ortho)
  await expect(badge(page, 'Parallel rays')).toBeVisible()
  expect(plane[0]).toBeCloseTo(trace.view[0], 6)
  expect(plane[1]).toBeCloseTo(trace.view[1], 6)
  await expect(badge(page, `Plane P′ ${formatTuple(plane)}`)).toBeVisible()
  await expect(badge(page, screenBadge(ortho))).toBeVisible()
  await expect(observerCanvas(page)).toHaveAttribute('aria-label', /Orthographic view volume.*parallel rays to V4$/)
  await expect(slider(page, 'Ortho half-height')).toHaveValue('2.2')
  await expect(slider(page, 'Field of view (FOV)')).toHaveCount(0)
  await expectTripleHighlight(page, ortho)
  await expectSharedPath(page, '/3d/camera?proj=orthographic&v=4')
})

test('orbits the Observer View by drag and snaps back to the observer presets', async ({ page }) => {
  await page.goto(route)
  const cameraBefore = await canvasDigest(cameraCanvas(page))
  const box = (await observerCanvas(page).boundingBox())!
  const x = box.x + box.width * 0.2
  const y = box.y + box.height * 0.8
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y - 30, { steps: 8 })
  await page.mouse.up()
  await expect(observerCanvas(page)).toHaveAttribute('aria-label', /^Observer View \(Custom orbit\)/)
  await expect(button(page, '3/4 View')).toHaveAttribute('aria-pressed', 'false')
  expect(await canvasDigest(cameraCanvas(page))).toBe(cameraBefore)
  await expect(badge(page, 'Camera Inspector (Perspective)')).toBeVisible()

  await button(page, 'Side YZ').click()
  await expect(button(page, 'Side YZ')).toHaveAttribute('aria-pressed', 'true')
  await expect(observerCanvas(page)).toHaveAttribute('aria-label', /^Observer View \(Side YZ\)/)
  await expectTripleHighlight(page, { ...DEFAULT_CAMERA, observer: 'side' })
  await expectSharedPath(page, '/3d/camera?obs=side')

  await button(page, 'Reset').click()
  await expect(button(page, '3/4 View')).toHaveAttribute('aria-pressed', 'true')
  await expectSharedPath(page, route)
})

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 720 }]) {
  test(`keeps the Observer View scene below its title and pickable at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto(route)
    const canvas = observerCanvas(page)
    // Canvas pixels in the title band that differ from the plain background.
    const drawnBehindTitle = () => canvas.evaluate((element: HTMLCanvasElement) => {
      const rect = element.getBoundingClientRect()
      const scale = element.width / rect.width
      const title = element.closest('.three-d-viewport')!.querySelector('.three-d-viewport-label')!.getBoundingClientRect()
      const context = element.getContext('2d')!
      const background = context.getImageData(1, 1, 1, 1).data
      const { data } = context.getImageData(0, 0, element.width, Math.ceil((title.bottom - rect.top) * scale))
      let drawn = 0
      for (let index = 0; index < data.length; index += 4) {
        if ([0, 1, 2].some(channel => Math.abs(data[index + channel] - background[channel]) > 6)) drawn++
      }
      return drawn
    })
    for (const preset of ['Side YZ', 'Top XZ', '3/4 View']) {
      await button(page, preset).click()
      await expect(button(page, preset)).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(drawnBehindTitle, preset).toBe(0)
    }

    const box = (await canvas.boundingBox())!
    const aspect = box.width / box.height
    const inset = (viewport.width === 390 ? 60 : 42) / box.height
    const { viewProjection } = cameraMatrices(observerCamera(OBSERVER_ORBITS.iso, inspectorFocus(DEFAULT_CAMERA), aspect, inset), aspect)
    const [x, y, , w] = transformPoint(viewProjection, inspectorTrace(DEFAULT_CAMERA, 5).trace.world)
    await canvas.click({ position: { x: (x / w + 1) / 2 * box.width, y: (1 - y / w) / 2 * box.height } })
    await expect(badge(page, screenBadge({ ...DEFAULT_CAMERA, vertex: 5 }))).toBeVisible()
  })
}

test('Perspective vs Ortho: the test cube shrinks only in Perspective as it moves along the view axis', async ({ page }) => {
  await page.goto('/3d/camera?mode=projections&dist=7.5&v=6')
  await expect(badge(page, 'Perspective vs Orthographic')).toBeVisible()
  await expect(projectionCanvas(page, 'Perspective')).toHaveAttribute('aria-label', /V6 ringed$/)
  await expect(projectionCanvas(page, 'Orthographic')).toHaveAttribute('aria-label', /V6 ringed$/)

  const readout = async (dist: number) => {
    const state: CameraState = { ...defaultCameraState('projections'), dist }
    await slider(page, 'Test Cube Z').fill(String(dist))
    await expect(badge(page, `Test Cube Z = ${formatNumber(-dist)}`)).toBeVisible()
    for (const projection of ['perspective', 'orthographic'] as Projection[]) {
      const { screen, edge } = compareProjection(state, projection)
      const name = projection === 'perspective' ? 'Perspective' : 'Orthographic'
      await expect(inspector(page)).toContainText(
        `${name} · V6 (${formatNumber(screen!.x, 1)}, ${formatNumber(screen!.y, 1)}) px · edge V6–V7 = ${formatNumber(edge!, 1)} px`,
      )
    }
    await page.waitForTimeout(100)
    return {
      perspective: compareProjection(state, 'perspective').edge!,
      orthographic: compareProjection(state, 'orthographic').edge!,
      perspectivePixels: await facePixels(projectionCanvas(page, 'Perspective')),
      orthographicPixels: await facePixels(projectionCanvas(page, 'Orthographic')),
    }
  }

  const close = await readout(4.5)
  const reference = await readout(5)
  const far = await readout(8.5)
  const center = testCubeCenter(5)
  for (const point of [center, [center[0] + 0.5, center[1], center[2]] as Vec3]) {
    const [perspective, orthographic] = (['perspective', 'orthographic'] as Projection[]).map(projection => {
      const camera = cameraMatrices(projectionCamera(projection, 48), COMPARISON_FRAME.width / COMPARISON_FRAME.height)
      const [x, y, , w] = transformPoint(camera.viewProjection, point)
      return [x / w, y / w]
    })
    expect(perspective[0]).toBeCloseTo(orthographic[0], 6)
    expect(perspective[1]).toBeCloseTo(orthographic[1], 6)
  }
  expect(close.perspective).toBeGreaterThan(reference.perspective)
  expect(far.perspective).toBeLessThan(reference.perspective * 0.7)
  expect(close.orthographic).toBeCloseTo(reference.orthographic, 6)
  expect(close.orthographic).toBeCloseTo(far.orthographic, 6)
  expect(close.perspectivePixels).toBeGreaterThan(far.perspectivePixels * 2.5)
  expect(Math.abs(close.orthographicPixels - far.orthographicPixels)).toBeLessThan(far.orthographicPixels * 0.05)
  await expect(badge(page, 'Custom')).toBeVisible()
  await expectSharedPath(page, '/3d/camera?mode=projections&dist=8.5')
})

test('Object vs Camera: +Δz on the cube and −Δz on the camera give identical frames, and the Observer View tells them apart', async ({ page }) => {
  await page.goto('/3d/camera?mode=relative')
  await expect(button(page, 'Move Cube (+Δz)')).toHaveAttribute('aria-pressed', 'true')
  await expect(observerCanvas(page)).toHaveCount(0)
  await slider(page, 'Shift Δz').fill('1.05')
  await expect(relativeCanvas(page)).toHaveAttribute('aria-label', /Move Cube \(\+Δz\) with Δz = 1\.05$/)
  await expect.poll(() => facePixels(relativeCanvas(page))).toBeGreaterThan(20_000)
  const movedCube = await canvasDigest(relativeCanvas(page))

  await button(page, 'Move Camera (−Δz)').click()
  await expect(relativeCanvas(page)).toHaveAttribute('aria-label', /Move Camera \(−Δz\) with Δz = 1\.05$/)
  expect(await canvasDigest(relativeCanvas(page))).toBe(movedCube)

  await button(page, 'Compare Overlay').click()
  const state: CameraState = { ...defaultCameraState('relative'), dz: 1.05, action: 'compare' }
  const comparison = compareRelative(state, THREE_D_RGB.canvas)
  expect(comparison.difference.differingPixels).toBe(0)
  await expect(badge(page, '0 px difference')).toBeVisible()
  await expect(badge(page, 'Max channel Δ = 0')).toBeVisible()
  await expect(badge(page, 'p_view identical')).toBeVisible()
  const pView = formatTuple(comparison.cubeView[6], 3)
  await expect(inspector(page)).toContainText(`Move Cube (+Δz) · V6 p_view = V · M · p_local = ${pView}`)
  await expect(inspector(page)).toContainText(`Move Camera (−Δz) · V6 p_view = V′ · M′ · p_local = ${pView}`)

  await page.getByRole('checkbox', { name: 'Show Observer View' }).check()
  await expect(observerCanvas(page)).toHaveAttribute('aria-label', /the cube shifted \+Δz with eye E, and the camera E′ shifted −Δz$/)
  const observer = await canvasDigest(observerCanvas(page))
  await slider(page, 'Shift Δz').fill('2')
  await expect(badge(page, '0 px difference')).toBeVisible()
  expect(await canvasDigest(observerCanvas(page))).not.toBe(observer)
  await expectSharedPath(page, '/3d/camera?mode=relative&dz=2&action=compare&showObs=1')
})

test('hands the inspected pose and vertex to the Pipeline only through the explicit link', async ({ page }) => {
  await page.goto(route)
  await slider(page, 'Cube Rotate X').fill('-40')
  await button(page, 'V3').click()
  const posed: CameraState = { ...DEFAULT_CAMERA, rotation: { ...DEFAULT_CAMERA.rotation, rx: -40 }, vertex: 3 }
  await page.getByRole('link', { name: 'Trace V3 in Pipeline →' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Rendering Pipeline' })).toBeVisible()
  expect(pathAndSearch(page)).toBe(cameraPipelineHandoffHref(posed))

  await page.getByRole('navigation', { name: '3D Graphics workbenches' }).getByRole('link', { name: 'Camera' }).click()
  await expect(page).toHaveURL(route)
  await expect(badge(page, 'Camera Inspector (Perspective)')).toBeVisible()
})

test('round-trips a shared camera and falls back to the default preset on an invalid link', async ({ page }) => {
  const shared = '/3d/camera?proj=orthographic&ortho=1.8&dist=6&rx=10&ry=20&rz=30&v=3&obs=top'
  await page.goto(shared)
  await expect(button(page, 'Orthographic')).toHaveAttribute('aria-pressed', 'true')
  await expect(slider(page, 'Ortho half-height')).toHaveValue('1.8')
  await expect(slider(page, 'Camera distance')).toHaveValue('6')
  await expect(slider(page, 'Cube Rotate Z')).toHaveValue('30')
  await expect(button(page, 'V3')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Top XZ')).toHaveAttribute('aria-pressed', 'true')
  await expect(badge(page, 'Custom')).toBeVisible()
  await expectSharedPath(page, shared)

  await page.goto('/3d/camera?fov=999')
  await expect(page.getByRole('alert')).toContainText('The default preset will be used.')
  await expect(badge(page, 'Camera Inspector (Perspective)')).toBeVisible()
  await expect(slider(page, 'Field of view (FOV)')).toHaveValue('48')
})

test('explains each camera experiment with live formulas in Mathematical Insight', async ({ page }) => {
  await page.goto(route)
  const insight = page.locator('details', { has: page.locator('summary', { hasText: 'Mathematical Insight' }) })
  await insight.locator('summary').click()
  await expect(insight.getByRole('heading', { name: 'One vertex through M, V, and P' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Converging rays: similar triangles' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'From the plane to the 400 × 400 Camera View' })).toBeVisible()
  await expect(insight.locator('.katex').first()).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)

  await button(page, 'Orthographic').click()
  await expect(insight.getByRole('heading', { name: 'Parallel rays: depth is dropped' })).toBeVisible()

  await button(page, 'Perspective vs Ortho').click()
  await expect(insight.locator('summary')).toContainText('h = tan(FOV / 2) · |z_ref| calibration')
  await expect(insight.getByRole('heading', { name: 'Calibration at z_ref = −5' })).toBeVisible()

  await button(page, 'Object vs Camera').click()
  await expect(insight.getByRole('heading', { name: 'Only V · M reaches the rasterizer' })).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)
})
