import { expect, test, type Locator, type Page } from '@playwright/test'
import { CUBE_FACES, CUBE_TRIANGLES } from '../../src/modules/graphics3d/engine/geometry'
import {
  PIPELINE_STAGES, inspectOwnership, pipelineCamera, traceVertex, type OwnershipReport,
} from '../../src/modules/graphics3d/engine/pipeline'
import { REFERENCE_VIEWPORT } from '../../src/modules/graphics3d/engine/frame'
import { THREE_D_COLORS } from '../../src/modules/graphics3d/engine/colors'
import { sampleTriangle } from '../../src/modules/graphics3d/engine/rasterizer'
import {
  VISIBILITY_FRAME, analyzeDepth, cullingReport, nextTie, probeDepth, scanIndex, scanPixel, triangleSplit, type TriangleSplit,
} from '../../src/modules/graphics3d/engine/visibility'
import { formatNumber, formatTuple } from '../../src/modules/graphics3d/format'
import { cameraMatrices, composeSRT } from '../../src/modules/graphics3d/math/mat4'
import { DEFAULT_PIPELINE, DEFAULT_VISIBILITY, VISIBILITY_ROTATIONS, pipelinePose } from '../../src/modules/graphics3d/presets'
import { ANALYTICAL_SCALE, PARALLEL_DISCLAIMER, formatCount } from '../../src/modules/graphics3d/scenes/parallelSim'
import type { PipelineState, Rotation, VertexIndex } from '../../src/modules/graphics3d/types'

const visibilityRoute = '/3d/visibility'
const TRIANGLE_RGB = [THREE_D_COLORS.brandBlue, THREE_D_COLORS.success].map(color => parseInt(color.slice(1), 16))

type Pixel = { x: number; y: number }

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const readout = (page: Page, name: string) => page.getByRole('region', { name })
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const badge = (region: Locator, text: string) => region.locator('.three-d-badge', { hasText: new RegExp(`^${escapeRegExp(text)}$`) })
const canvas = (page: Page, name: string) => page.getByRole('img', { name: new RegExp(`^${escapeRegExp(name)}`) })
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

async function canvasDigest(target: Locator) {
  return target.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let hash = 0
    for (let index = 0; index < data.length; index += 4) hash = (Math.imul(hash, 31) + data[index] + data[index + 1] * 7 + data[index + 2] * 13) | 0
    return hash
  })
}

type CanvasSnapshots = { __canvasSnapshots?: Record<string, Uint8ClampedArray> }

/** Keeps a copy of the canvas pixels under `key` for `changedPixels`. */
async function snapshotCanvas(target: Locator, key: string) {
  await target.evaluate((element: HTMLCanvasElement, key) => {
    const store = ((window as unknown as CanvasSnapshots).__canvasSnapshots ??= {})
    store[key] = element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data
  }, key)
}

/**
 * Device pixels that differ from a snapshot by more than two levels in any channel. Chrome may move a canvas between GPU
 * and CPU rasterization after a readback, which alone shifts a handful of pixels by one level.
 */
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

/** RGB of the device pixels under CSS points of the canvas. */
async function sampleCss(target: Locator, points: Pixel[]) {
  return target.evaluate((element: HTMLCanvasElement, points) => {
    const rect = element.getBoundingClientRect()
    const scale = element.width / rect.width
    const context = element.getContext('2d')!
    return points.map(({ x, y }) => {
      const { data } = context.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1)
      return (data[0] << 16) | (data[1] << 8) | data[2]
    })
  }, points)
}

const channels = (rgb: number) => [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255]
const distance = (a: number, b: number) => Math.max(...channels(a).map((value, index) => Math.abs(value - channels(b)[index])))
const isBlue = (rgb: number) => channels(rgb)[2] > channels(rgb)[0] + 40
const isAmber = (rgb: number) => channels(rgb)[0] > channels(rgb)[2] + 40

/** CSS center of an internal framebuffer pixel on a canvas pinned to a fixed `width × height` frame. */
async function pixelCss(target: Locator, pixel: Pixel, frame: { width: number; height: number }) {
  const box = (await target.boundingBox())!
  return { x: ((pixel.x + 0.5) / frame.width) * box.width, y: ((pixel.y + 0.5) / frame.height) * box.height }
}

/** Counts blue (Cube A) and amber (Cube B) device pixels of the Color Frame. */
async function cubeColorCounts(target: Locator) {
  return target.evaluate((element: HTMLCanvasElement) => {
    const { data } = element.getContext('2d')!.getImageData(0, 0, element.width, element.height)
    let blue = 0
    let amber = 0
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 2] > data[index] + 40) blue++
      else if (data[index] > data[index + 2] + 40) amber++
    }
    return { blue, amber }
  })
}

async function expectCullingTable(page: Page, rotation: Rotation, cull: boolean) {
  const report = cullingReport(rotation, cull)
  const rows = readout(page, 'Back-face culling readout').locator('tbody tr')
  await expect(rows).toHaveCount(6)
  for (const [index, face] of report.faces.entries()) {
    const status = face.status === 'kept' ? '✓ Kept' : face.status === 'culled' ? '✗ Culled' : '✗ Drawn'
    await expect(rows.nth(index).locator('th, td')).toHaveText([
      face.face.name,
      face.front ? 'Front' : 'Back',
      formatNumber(face.dot, 3),
      face.screenArea2 === null ? 'n/a' : formatNumber(face.screenArea2, 0),
      status,
    ])
  }
  return report
}

/** Edge-function rows of the triangle readout against the real rasterizer sample at the pixel center. */
async function expectEdgeTable(page: Page, split: TriangleSplit, pixel: Pixel) {
  const samples = split.triangles.map(({ a, b, c }) => sampleTriangle(a, b, c, pixel.x, pixel.y))
  const rows = readout(page, 'Triangle rasterization readout').locator('tbody tr')
  for (let edge = 0; edge < 3; edge++) {
    await expect(rows.nth(edge).locator('th, td')).toHaveText([
      `E${edge}`,
      ...samples.map(sample => new RegExp(`^${escapeRegExp(formatNumber(sample.edges[edge], 2))} ${sample.edgePass[edge] ? '✓' : '✗'}`)),
    ])
  }
  await expect(rows.nth(3).locator('th, td')).toHaveText(['Result', ...samples.map(sample => (sample.covered ? 'Inside' : 'Outside'))])
  return samples
}

function coverageText(split: TriangleSplit) {
  return `Coverage: T0 ${split.counts[0]} px · T1 ${split.counts[1]} px · ${split.ties.length} diagonal ties · 0 gaps · 0 double-painted`
}

test('opens Back-face Culling with a face table and a diagnostic view that survives the Z-buffer', async ({ page }) => {
  await page.goto(visibilityRoute)
  await expect(page.getByRole('heading', { level: 1, name: 'Visibility & Rasterization' })).toBeVisible()
  await expect(button(page, 'Back-face Culling')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('checkbox', { name: 'Back-face Culling' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Face Normals' })).toBeChecked()

  const panel = readout(page, 'Back-face culling readout')
  const on = await expectCullingTable(page, DEFAULT_VISIBILITY.rotation, true)
  expect(on.faces.filter(face => face.front).map(face => face.face.name)).toEqual(['Front', 'Right', 'Top'])
  for (const text of ['Back-face Culling', 'Culling ON', '3 kept', '3 culled', '6 / 12 triangles', `${on.fragments} fragments`]) {
    await expect(badge(panel, text)).toBeVisible()
  }
  const diagnostic = canvas(page, 'Culling Diagnostic')
  const solid = canvas(page, 'Solid Frame')
  await expect(diagnostic).toHaveAttribute('aria-label', 'Culling Diagnostic: front faces kept (Front, Right, Top), back faces culled (Left, Back, Bottom)')
  await expect(solid).toHaveAttribute('aria-label', /Back-face Culling ON and the Z-buffer ON, front-face normals shown$/)
  const solidOn = await canvasDigest(solid)
  const diagnosticOn = await canvasDigest(diagnostic)

  await button(page, 'Toggle Culling OFF').click()
  await expect(page.getByRole('checkbox', { name: 'Back-face Culling' })).not.toBeChecked()
  const off = await expectCullingTable(page, DEFAULT_VISIBILITY.rotation, false)
  expect(off.fragments).toBe(on.otherFragments)
  for (const text of ['Custom', 'Culling OFF', '3 kept', '3 drawn (back)', '12 / 12 triangles', `${off.fragments} fragments`]) {
    await expect(badge(panel, text)).toBeVisible()
  }
  await expect(diagnostic).toHaveAttribute('aria-label', /back faces drawn \(Left, Back, Bottom\)$/)
  await expect(solid).toHaveAttribute('aria-label', /Back-face Culling OFF/)
  await expect.poll(() => canvasDigest(diagnostic)).not.toBe(diagnosticOn)
  expect(await canvasDigest(solid)).toBe(solidOn)
  await expectSharedPath(page, `${visibilityRoute}?cull=0`)

  await page.getByRole('checkbox', { name: 'Face Normals' }).uncheck()
  await expect(solid).toHaveAttribute('aria-label', /Z-buffer ON$/)
  expect(await canvasDigest(solid)).not.toBe(solidOn)
  await expectSharedPath(page, `${visibilityRoute}?cull=0&normals=0`)

  await button(page, 'Reset').click()
  await expect(badge(panel, 'Back-face Culling')).toBeVisible()
  await expect.poll(() => canvasDigest(solid)).toBe(solidOn)
})

test('reclassifies the faces live as the cube rotates by slider and by drag', async ({ page }) => {
  await page.goto(visibilityRoute)
  const on = cullingReport(DEFAULT_VISIBILITY.rotation, true)
  await slider(page, 'Cube Rotate Y').fill('150')
  const turned = await expectCullingTable(page, { rx: 24, ry: 150, rz: 0 }, true)
  const names = (front: boolean) => turned.faces.filter(face => face.front === front).map(face => face.face.name)
  expect(names(true)).not.toEqual(on.faces.filter(face => face.front).map(face => face.face.name))
  await expect(canvas(page, 'Culling Diagnostic')).toHaveAttribute(
    'aria-label',
    `Culling Diagnostic: front faces kept (${names(true).join(', ')}), back faces culled (${names(false).join(', ')})`,
  )

  const box = (await canvas(page, 'Solid Frame').boundingBox())!
  const x = box.x + box.width * 0.5
  const y = box.y + box.height * 0.5
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y - 50, { steps: 10 })
  await page.mouse.up()
  await expect(slider(page, 'Cube Rotate Y')).not.toHaveValue('150')
  await expect(slider(page, 'Cube Rotate X')).not.toHaveValue('24')
  const rotation = {
    rx: Number(await slider(page, 'Cube Rotate X').inputValue()),
    ry: Number(await slider(page, 'Cube Rotate Y').inputValue()),
    rz: 0,
  }
  await expectCullingTable(page, rotation, true)
  await expect(badge(readout(page, 'Back-face culling readout'), 'Custom')).toBeVisible()
  await expectSharedPath(page, `${visibilityRoute}?rx=${rotation.rx}&ry=${rotation.ry}`)
})

test('steps through Triangle Rasterization and proves top-left ownership on the shared diagonal', async ({ page }) => {
  await page.goto(`${visibilityRoute}?mode=triangle`)
  await expect(button(page, 'Triangle Rasterization')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '16 × 16')).toHaveAttribute('aria-pressed', 'true')
  const panel = readout(page, 'Triangle rasterization readout')
  const split = triangleSplit(VISIBILITY_ROTATIONS.triangle, 16)
  expect(split.gaps).toBe(0)
  expect(split.overdraw).toBe(0)
  expect(split.ties.length).toBeGreaterThanOrEqual(2)

  const firstTie = scanPixel(16, split.ties[0])
  await expect(badge(panel, 'Complete')).toBeVisible()
  await expect(badge(panel, `Pixel (${firstTie.x}, ${firstTie.y})`)).toBeVisible()
  await expect(panel).toContainText(coverageText(split))

  await button(page, 'Restart').click()
  await expect(badge(panel, 'Step 0 / 256')).toBeVisible()
  await expect(badge(panel, 'Pixel (0, 0)')).toBeVisible()
  await expect(badge(panel, 'Outside both')).toBeVisible()
  await button(page, 'Next Step').click()
  await button(page, 'Next Step').click()
  await expect(badge(panel, 'Step 2 / 256')).toBeVisible()
  await expect(badge(panel, 'Center (2.5, 0.5)')).toBeVisible()
  await expectEdgeTable(page, split, { x: 2, y: 0 })

  for (const tie of split.ties.slice(0, 2)) {
    expect(nextTie(split, tie - 1)).toBe(tie)
    await button(page, 'Jump to shared diagonal').click()
    const pixel = scanPixel(16, tie)
    await expect(badge(panel, `Step ${tie} / 256`)).toBeVisible()
    await expect(badge(panel, `Pixel (${pixel.x}, ${pixel.y})`)).toBeVisible()
    await expect(badge(panel, 'Diagonal tie')).toBeVisible()
    await expect(badge(panel, `Inside T${split.diagonalOwner}`)).toBeVisible()
    const samples = await expectEdgeTable(page, split, pixel)
    expect(samples.map(sample => sample.covered)).toEqual([split.diagonalOwner === 0, split.diagonalOwner === 1])
    expect(split.owners[scanIndex(16, pixel)]).toBe(split.diagonalOwner)
    await expect(panel.locator('tbody')).toContainText('0.00 ✓ top-left')
    await expect(panel.locator('tbody')).toContainText('0.00 ✗ not top-left')
    await expect(panel).toContainText(`only T${split.diagonalOwner}'s directed diagonal is a top-left edge`)
  }
  await expect(page.getByRole('slider', { name: 'Timeline' })).toHaveValue(String(split.ties[1]))
  await expectSharedPath(page, `${visibilityRoute}?mode=triangle&step=${split.ties[1]}`)
})

test('paints every diagonal tie in exactly one triangle color and inspects picked or nudged pixels', async ({ page }) => {
  await page.goto(`${visibilityRoute}?mode=triangle`)
  const panel = readout(page, 'Triangle rasterization readout')
  const split = triangleSplit(VISIBILITY_ROTATIONS.triangle, 16)
  const grid = canvas(page, 'Zoomed Pixel Grid')
  await expect(grid).toHaveAttribute('aria-label', /^Zoomed Pixel Grid 16 × 16 \(y down\)/)

  const [a, , c] = split.corners
  const length = Math.hypot(c.x - a.x, c.y - a.y)
  const normal = { x: -(c.y - a.y) / length, y: (c.x - a.x) / length }
  const box = (await grid.boundingBox())!
  const cell = box.width / 16
  for (const tie of split.ties.slice(1)) {
    const pixel = scanPixel(16, tie)
    const center = await pixelCss(grid, pixel, { width: 16, height: 16 })
    const sides = [1, -1].map(side => ({ x: center.x + side * normal.x * cell * 0.3, y: center.y + side * normal.y * cell * 0.3 }))
    await expect.poll(async () => (await sampleCss(grid, sides)).map(rgb => distance(rgb, TRIANGLE_RGB[split.diagonalOwner]) <= 28)).toEqual([true, true])
  }

  const index = split.owners.findIndex((owner, scan) => owner === 1 - split.diagonalOwner && !split.ties.includes(scan) && scan % 16 < 15)
  const pixel = scanPixel(16, index)
  await grid.click({ position: await pixelCss(grid, pixel, { width: 16, height: 16 }) })
  await expect(badge(panel, `Pixel (${pixel.x}, ${pixel.y}) · picked`)).toBeVisible()
  await expect(badge(panel, `Inside T${1 - split.diagonalOwner}`)).toBeVisible()
  await expectEdgeTable(page, split, pixel)
  await expect(page.getByRole('group', { name: `Inspected pixel: (${pixel.x}, ${pixel.y})` })).toBeVisible()

  await button(page, 'Move pixel right').click()
  const right = { x: pixel.x + 1, y: pixel.y }
  await expect(badge(panel, `Pixel (${right.x}, ${right.y}) · picked`)).toBeVisible()
  await expectEdgeTable(page, split, right)
  await expect(grid).toHaveAttribute('aria-label', new RegExp(`inspected pixel \\(${right.x}, ${right.y}\\)`))
  await expectSharedPath(page, `${visibilityRoute}?mode=triangle&px=${right.x}&py=${right.y}`)

  await button(page, 'Restart').click()
  await expect(badge(panel, 'Pixel (0, 0)')).toBeVisible()
  await button(page, 'Play').click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect.poll(async () => Number(await page.getByRole('slider', { name: 'Timeline' }).inputValue())).toBeGreaterThan(8)
  await button(page, 'Pause').click()
  const step = Number(await page.getByRole('slider', { name: 'Timeline' }).inputValue())
  const scanned = scanPixel(16, step)
  await expect(badge(panel, `Step ${step} / 256`)).toBeVisible()
  await expect(badge(panel, `Pixel (${scanned.x}, ${scanned.y})`)).toBeVisible()
  await expectSharedPath(page, `${visibilityRoute}?mode=triangle&step=${step}`)
})

test('restores the Shared Diagonal Split preset and rebuilds the coverage for another grid', async ({ page }) => {
  await page.goto(`${visibilityRoute}?mode=triangle&grid=20&step=42`)
  const panel = readout(page, 'Triangle rasterization readout')
  await expect(badge(panel, 'Shared Diagonal Split')).toBeVisible()
  await expect(badge(panel, 'Step 42 / 400')).toBeVisible()
  await expect(button(page, '20 × 20')).toHaveAttribute('aria-pressed', 'true')
  const split20 = triangleSplit(VISIBILITY_ROTATIONS.triangle, 20)
  const pixel = scanPixel(20, 42)
  await expect(badge(panel, `Pixel (${pixel.x}, ${pixel.y})`)).toBeVisible()
  await expectEdgeTable(page, split20, pixel)
  await expect(panel).toContainText(coverageText(split20))

  await button(page, '24 × 24').click()
  const split24 = triangleSplit(VISIBILITY_ROTATIONS.triangle, 24)
  expect(split24.gaps + split24.overdraw).toBe(0)
  await expect(badge(panel, 'Complete')).toBeVisible()
  await expect(badge(panel, 'Custom')).toBeVisible()
  await expect(panel).toContainText(coverageText(split24))
  await expect(canvas(page, 'Zoomed Pixel Grid')).toHaveAttribute('aria-label', /^Zoomed Pixel Grid 24 × 24/)
  await expectSharedPath(page, `${visibilityRoute}?mode=triangle&grid=24`)
})

test('Depth Buffer: the Z-buffer resolves the intersecting cubes that draw order alone gets wrong', async ({ page }) => {
  await page.goto(`${visibilityRoute}?mode=depth`)
  await expect(button(page, 'Depth Buffer')).toHaveAttribute('aria-pressed', 'true')
  const panel = readout(page, 'Depth buffer readout')
  const rotation = VISIBILITY_ROTATIONS.depth
  const analysis = analyzeDepth(rotation)
  const probe = analysis.probe!
  const on = probeDepth(rotation, probe, true)
  const [zA, zB] = on.cubes.map(fragment => formatNumber(fragment!.z, 4))
  expect(on.winner).toBe(0)
  expect(on.nearest).toBe(0)
  expect(analysis.errors).toBe(analysis.aNearer)
  for (const text of ['Intersecting Cubes', 'Z-Buffer ON', `Probe (${probe.x}, ${probe.y})`, `z_A ${zA} vs z_B ${zB}`, 'Nearest wins']) {
    await expect(badge(panel, text)).toBeVisible()
  }
  await expect(panel.getByRole('listitem')).toHaveText([
    `Cube A: z = ${zA} · Winner (nearest)`,
    `Cube B: z = ${zB} · Rejected (farther)`,
    `Stored Z[${probe.x}, ${probe.y}] = ${zA} · draw order A → B`,
  ])
  await expect(panel).toContainText(`${analysis.overlap} overlap pixels resolved per pixel: A nearer at ${analysis.aNearer}, B nearer at ${analysis.bNearer}.`)

  const color = canvas(page, 'Color Frame')
  const depthMap = canvas(page, 'Depth Map')
  await expect(color).toHaveAttribute('aria-label', new RegExp(`Z-buffer ON: .*probe pixel \\(${probe.x}, ${probe.y}\\) ringed`))
  await expect(page.getByText('Near = bright · Far = dark')).toBeVisible()
  const probeSides = async (target: Locator) => {
    const center = await pixelCss(target, probe, VISIBILITY_FRAME)
    return sampleCss(target, [{ x: center.x - 4, y: center.y }, { x: center.x + 4, y: center.y }])
  }
  await expect.poll(async () => (await probeSides(color)).every(isBlue)).toBe(true)
  const depthOn = await probeSides(depthMap)
  const countsOn = await cubeColorCounts(color)

  await button(page, 'Toggle Z-Buffer OFF').click()
  await expect(page.getByRole('checkbox', { name: 'Depth Buffer (Z-Buffer)' })).not.toBeChecked()
  const off = probeDepth(rotation, probe, false)
  expect(off.winner).toBe(1)
  for (const text of ['Overlap Error (Z-Buffer Off)', 'Z-Buffer OFF', 'Occlusion error']) await expect(badge(panel, text)).toBeVisible()
  await expect(panel.getByRole('listitem')).toHaveText([
    `Cube A: z = ${zA} · Overwritten`,
    `Cube B: z = ${zB} · Painted last`,
    `Stored Z[${probe.x}, ${probe.y}] = ${zB} · draw order A → B`,
  ])
  await expect(panel).toContainText(`${analysis.errors} of ${analysis.overlap} overlap pixels are wrong`)
  await expect(color).toHaveAttribute('aria-label', /Z-buffer OFF/)
  await expect.poll(async () => (await probeSides(color)).every(isAmber)).toBe(true)
  const depthOff = await probeSides(depthMap)
  depthOff.forEach((rgb, index) => expect(channels(rgb)[0]).toBeLessThan(channels(depthOn[index])[0]))
  const countsOff = await cubeColorCounts(color)
  expect(countsOff.amber).toBeGreaterThan(countsOn.amber)
  expect(countsOff.blue).toBeLessThan(countsOn.blue)
  await expectSharedPath(page, `${visibilityRoute}?mode=depth&zbuf=0`)
})

test('probes depth by clicking either view, nudging, and rotating the scene', async ({ page }) => {
  await page.goto(`${visibilityRoute}?mode=depth`)
  const panel = readout(page, 'Depth buffer readout')
  const rotation = VISIBILITY_ROTATIONS.depth
  const color = canvas(page, 'Color Frame')
  const target = { x: 150, y: 140 }
  await color.click({ position: await pixelCss(color, target, VISIBILITY_FRAME) })
  await expect(badge(panel, `Probe (${target.x}, ${target.y})`)).toBeVisible()
  const result = probeDepth(rotation, target, true)
  const cubeA = result.cubes[0] ? `Cube A: z = ${formatNumber(result.cubes[0].z, 4)}` : 'Cube A: not covering this pixel'
  await expect(panel.getByRole('listitem').first()).toContainText(cubeA)

  await button(page, 'Move pixel up').click()
  await expect(badge(panel, `Probe (${target.x}, ${target.y - 1})`)).toBeVisible()
  await expect(page.getByRole('group', { name: `Pixel depth probe: (${target.x}, ${target.y - 1})` })).toBeVisible()
  await expectSharedPath(page, `${visibilityRoute}?mode=depth&px=${target.x}&py=${target.y - 1}`)

  const depthMap = canvas(page, 'Depth Map')
  const second = { x: 260, y: 120 }
  await depthMap.click({ position: await pixelCss(depthMap, second, VISIBILITY_FRAME) })
  await expect(badge(panel, `Probe (${second.x}, ${second.y})`)).toBeVisible()
  await expect(depthMap).toHaveAttribute('aria-label', new RegExp(`probe pixel \\(${second.x}, ${second.y}\\) ringed`))

  const before = await canvasDigest(depthMap)
  const box = (await depthMap.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3 + 70, box.y + box.height * 0.5, { steps: 8 })
  await page.mouse.up()
  await expect(slider(page, 'Scene Yaw (Y)')).not.toHaveValue(String(rotation.ry))
  await expect(badge(panel, `Probe (${second.x}, ${second.y})`)).toBeVisible()
  await expect.poll(() => canvasDigest(depthMap)).not.toBe(before)
})

test('round-trips a shared visibility link, applies presets in place, and falls back on invalid links', async ({ page }) => {
  const shared = `${visibilityRoute}?mode=depth&rx=10&ry=-50&rz=5&px=120&py=80&zbuf=0`
  await page.goto(shared)
  await expect(slider(page, 'Scene Pitch (X)')).toHaveValue('10')
  await expect(slider(page, 'Scene Yaw (Y)')).toHaveValue('-50')
  await expect(slider(page, 'Scene Roll (Z)')).toHaveValue('5')
  await expect(page.getByRole('checkbox', { name: 'Depth Buffer (Z-Buffer)' })).not.toBeChecked()
  const panel = readout(page, 'Depth buffer readout')
  await expect(badge(panel, 'Probe (120, 80)')).toBeVisible()
  await expect(badge(panel, 'Custom')).toBeVisible()
  await expectSharedPath(page, shared)

  await page.locator('details', { has: page.locator('summary', { hasText: 'Presets' }) }).locator('summary').click()
  await page.getByRole('button', { name: /^Shared Diagonal Split/ }).click()
  await expect(button(page, 'Triangle Rasterization')).toHaveAttribute('aria-pressed', 'true')
  await expect(badge(readout(page, 'Triangle rasterization readout'), 'Step 42 / 400')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Shared Diagonal Split/ })).toHaveAttribute('aria-pressed', 'true')
  await expectSharedPath(page, `${visibilityRoute}?mode=triangle&grid=20&step=42`)

  await page.getByRole('navigation', { name: '3D Graphics workbenches' }).getByRole('link', { name: 'Visibility' }).click()
  await expect(page).toHaveURL(visibilityRoute)
  await expect(badge(readout(page, 'Back-face culling readout'), 'Back-face Culling')).toBeVisible()

  for (const invalid of ['?mode=triangle&grid=17', '?mode=triangle&step=256', '?mode=depth&px=3', '?mode=depth&px=400&py=0']) {
    await page.goto(`${visibilityRoute}${invalid}`)
    await expect(page.getByRole('alert')).toContainText('The default preset will be used.')
    await expect(button(page, 'Back-face Culling')).toHaveAttribute('aria-pressed', 'true')
    await expect(badge(readout(page, 'Back-face culling readout'), 'Back-face Culling')).toBeVisible()
  }
})

test('explains each visibility experiment with live formulas in Mathematical Insight', async ({ page }) => {
  await page.goto(visibilityRoute)
  const insight = page.locator('details', { has: page.locator('summary', { hasText: 'Mathematical Insight' }) })
  await insight.locator('summary').click()
  await expect(insight.getByRole('heading', { name: '3D test: normal against the view vector' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: '2D cross-check: signed screen area' })).toBeVisible()
  await expect(insight).toContainText('stays visually counter-clockwise on screen')
  await expect(insight.locator('.katex').first()).toBeVisible()

  await button(page, 'Triangle Rasterization').click()
  await expect(insight.locator('summary')).toContainText('Edge functions E0, E1, E2 and the top-left rule on the shared diagonal')
  await expect(insight.getByRole('heading', { name: 'Edge functions at the pixel center' })).toBeVisible()
  await expect(insight).toContainText('inner side of a screen-CCW (y-down, 2A < 0) triangle')
  await expect(insight.getByRole('heading', { name: 'Top-left rule on the shared diagonal' })).toBeVisible()
  await expect(insight).toContainText('top-left')

  await button(page, 'Depth Buffer').click()
  await expect(badge(readout(page, 'Depth buffer readout'), 'Intersecting Cubes')).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Depth of a fragment' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Per-pixel depth test' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Depth Map shading' })).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)
})

/* ---------------------------------------------------------------- Rendering Pipeline */

const pipelineRoute = '/3d/pipeline'
const LOUPE_FRAME = { width: 11, height: 11 }

type ScreenPixel = { px: number; py: number }

function pipelineScene(overrides: Partial<PipelineState> = {}) {
  const state = { ...DEFAULT_PIPELINE, ...overrides }
  const model = composeSRT(pipelinePose(state))
  const camera = cameraMatrices(pipelineCamera(state.projection), REFERENCE_VIEWPORT.width / REFERENCE_VIEWPORT.height)
  return {
    trace: (vertex: VertexIndex = state.vertex) => traceVertex(vertex, model, camera),
    ownership: (pixel: ScreenPixel | null = null, vertex: VertexIndex = state.vertex) =>
      inspectOwnership(vertex, model, camera, REFERENCE_VIEWPORT, pixel),
  }
}

const triangleTitle = (index: number) => `T${index} (${CUBE_TRIANGLES[index].vertices.map(vertex => `V${vertex}`).join(', ')})`
const triangleFace = (index: number) => CUBE_FACES[CUBE_TRIANGLES[index].face].label
const vertexButton = (page: Page, name: string) => page.getByRole('group', { name: 'Tracked vertex' }).getByRole('button', { name, exact: true })

async function expectStage(page: Page, step: number) {
  const stage = PIPELINE_STAGES[step]
  await expect(badge(readout(page, 'Pipeline readout'), `Step ${step} · ${stage.title}`)).toBeVisible()
  await expect(page.getByRole('group', { name: 'Pipeline stages' }).getByRole('button', { pressed: true })).toHaveText(`${step} ${stage.short}`)
  await expect(page.getByRole('slider', { name: 'Timeline' })).toHaveValue(String(step))
}

/** Badges, edge table, draw-order fragments and verdict of a Step 7 ownership report. */
async function expectOwnership(page: Page, report: OwnershipReport) {
  const panel = readout(page, 'Pipeline readout')
  const { pixel, triangle, sample, probe, face } = report
  expect(pixel && triangle && sample && probe && face).toBeTruthy()
  const { px, py } = pixel!
  const index = triangle!.index
  await expect(badge(panel, `Pixel (${px}, ${py})`)).toBeVisible()
  await expect(badge(panel, `T${index} · ${triangleFace(index)}`)).toBeVisible()
  await expect(badge(panel, sample!.covered ? 'E0, E1, E2 ≥ 0' : 'Outside T')).toBeVisible()
  await expect(badge(panel, report.ownsPixel ? 'z wins' : 'z loses')).toBeVisible()
  await expect(panel).toContainText(`1 · Back-face check: ${face!.face.label} n · v = ${formatNumber(face!.dot, 3)} > 0 → Front`)
  await expect(panel).toContainText(`2 · Edge tests at the pixel center (${px + 0.5}, ${py + 0.5}):`)
  const rows = panel.locator('table.pipeline-edge-table tbody tr')
  await expect(rows).toHaveCount(3)
  for (let edge = 0; edge < 3; edge++) {
    const cells = rows.nth(edge).locator('td')
    await expect(cells.nth(0)).toContainText(`${formatNumber(sample!.edges[edge], 2)} ${sample!.edgePass[edge] ? '✓' : '✗'}`)
    await expect(cells.nth(1)).toHaveText(formatNumber(sample!.barycentric[edge], 3))
  }
  const fragments = panel.locator('ul.three-d-list li')
  await expect(fragments).toHaveCount(Math.max(1, probe!.fragments.length))
  for (const [order, fragment] of probe!.fragments.entries()) {
    await expect(fragments.nth(order)).toContainText(`${triangleTitle(fragment.owner)} on ${triangleFace(fragment.owner)}: z = ${formatNumber(fragment.z, 4)}`)
    if (fragment.index === probe!.winner) await expect(fragments.nth(order)).toContainText('wins (nearest)')
  }
  if (!sample!.covered) {
    await expect(panel).toContainText(`Pixel (${px}, ${py}) lies outside ${triangleTitle(index)}: at least one edge function is negative.`)
  } else {
    expect(report.ownsPixel).toBe(true)
    const beating = report.competitors.map(fragment => `T${fragment.owner} (z = ${formatNumber(fragment.z, 4)})`).join(', ')
    await expect(panel).toContainText(
      `${triangleTitle(index)} owns pixel (${px}, ${py}): its center passes all three edge tests and z_T = ${formatNumber(sample!.z, 4)} `
      + `is the smallest depth stored there${beating ? `, beating ${beating}` : ''}.`,
    )
  }
  await expect(canvas(page, `Pixel Loupe 11 × 11 around pixel (${px}, ${py})`)).toBeVisible()
}

test('steps the default visible V6 from Local Space to pixel ownership with exact coordinates', async ({ page }) => {
  await page.goto(pipelineRoute)
  const panel = readout(page, 'Pipeline readout')
  const scene = pipelineScene()
  const trace = scene.trace()
  expect(trace.inside).toBe(true)
  await expect(badge(panel, 'Visible V6')).toBeVisible()
  await expect(badge(panel, 'V6')).toBeVisible()
  await expect(vertexButton(page, 'V6')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Vertex to Pixel')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status').filter({ hasText: /^(Paused|Playing|Complete)$/ })).toHaveText('Paused')

  const screen = trace.screen!
  const stages: string[][] = [
    [`p_local = V6 = ${formatTuple([...trace.local, 1], 0)}`],
    [`p_world = M · p_local = ${formatTuple([...trace.world, 1])}`, 'M = T · R · S: scale first, then rotate, then translate.'],
    [`p_view = V · p_world = ${formatTuple([...trace.view, 1])}`, `Depth −z_v = ${formatNumber(trace.depth)} in front of the camera`],
    [`p_clip = P · p_view = ${formatTuple(trace.clip)}`, `w_c = ${formatNumber(trace.clip[3])} = −z_v, the depth that /w divides by next`],
    ['All six inequalities −w ≤ x, y, z ≤ w hold, so V6 survives clipping.'],
    [`p_ndc = (x_c, y_c, z_c) / w_c = ${formatTuple(trace.ndc!, 3)} ∈ [−1, 1]³`],
    [
      `x_s = (x_n + 1) / 2 · ${REFERENCE_VIEWPORT.width} = ${formatNumber(screen.x, 3)}`,
      `y_s = (1 − y_n) / 2 · ${REFERENCE_VIEWPORT.height} = ${formatNumber(screen.y, 3)} (y down)`,
      `z_buf = (z_n + 1) / 2 = ${formatNumber(screen.z, 4)} · pixel (${trace.pixel!.px}, ${trace.pixel!.py})`,
    ],
  ]
  for (const [step, lines] of stages.entries()) {
    await expectStage(page, step)
    for (const line of lines) await expect(panel).toContainText(line)
    await expect(canvas(page, `Step ${step} ${PIPELINE_STAGES[step].title}:`)).toBeVisible()
    if (step >= 4) await expect(badge(panel, 'Inside frustum')).toBeVisible()
    if (step === 4) await expect(panel.locator('table.clip-table .three-d-status')).toHaveText(Array(6).fill('Pass'))
    await button(page, 'Next Step').click()
  }

  await expectStage(page, 7)
  await expect(button(page, 'Next Step')).toBeDisabled()
  const report = scene.ownership()
  expect(report.status).toBe('owned')
  expect(report.ownsPixel).toBe(true)
  expect(report.competitors.length).toBeGreaterThan(0)
  await expectOwnership(page, report)
  await expect(panel).toContainText(/screen area 2A = −[\d.]+ < 0, counter-clockwise on a y-down screen/)

  await button(page, 'Previous Step').click()
  await expectStage(page, 6)
  await page.getByRole('group', { name: 'Pipeline stages' }).getByRole('button', { name: '3 Clip', exact: true }).click()
  await expectStage(page, 3)
  await expect(panel).toContainText(`p_clip = P · p_view = ${formatTuple(trace.clip)}`)
  await expectSharedPath(page, `${pipelineRoute}?step=3`)

  const insight = page.locator('details', { has: page.locator('summary', { hasText: 'Mathematical Insight' }) })
  await insight.locator('summary').click()
  await expect(insight.getByRole('heading', { name: 'One vertex, one chain of matrices' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Step 3' })).toBeVisible()
  await expect(insight.locator('.katex').first()).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)
})

test('flags the failing Right clip plane at Step 4 and explains why the clipped vertex never reaches a pixel', async ({ page }) => {
  await page.goto(`${pipelineRoute}?step=4`)
  const panel = readout(page, 'Pipeline readout')
  await expectStage(page, 4)
  await expect(badge(panel, 'Inside frustum')).toBeVisible()

  await page.locator('summary', { hasText: 'Translate & Scale' }).click()
  await slider(page, 'Translate X').fill('4.2')
  await expectStage(page, 4)
  const trace = pipelineScene({ translation: { tx: 4.2, ty: 0, tz: 0 } }).trace()
  expect(trace.failing).toEqual(['Right'])
  await expect(badge(panel, 'Clipped: Right')).toBeVisible()
  await expect(badge(panel, 'Clipped Right')).toBeVisible()
  for (const plane of trace.tests) {
    const row = panel.getByRole('row', { name: new RegExp(`^${plane.plane} `) })
    await expect(row).toContainText(plane.inequality)
    await expect(row).toContainText(formatNumber(plane.margin, 3))
    await expect(row.locator('.three-d-status')).toHaveText(plane.pass ? 'Pass' : 'Fail')
  }
  const right = trace.tests.find(plane => plane.plane === 'Right')!
  expect(right.margin).toBeLessThan(0)
  await expect(panel).toContainText(`V6 violates Right: x ≤ w misses by ${formatNumber(-right.margin, 3)}.`)

  await button(page, 'Next Step').click()
  await expectStage(page, 5)
  await expect(badge(panel, 'Clipped: Right')).toBeVisible()
  await expect(panel).toContainText(`Skipped — clipped by Right: dividing would give ${formatTuple(trace.ndc!, 3)}, outside [−1, 1]³.`)
  await button(page, 'Next Step').click()
  await expectStage(page, 6)
  await expect(panel).toContainText('No screen position: V6 is clipped by Right, so the viewport map is never applied to it.')
  await expectSharedPath(page, `${pipelineRoute}?tx=4.2&step=6`)

  await button(page, 'Next Step').click()
  await expectStage(page, 7)
  await expect(badge(panel, 'Clipped')).toBeVisible()
  await expect(panel).toContainText('V6 is clipped, so Step 7 has no on-screen corner to inspect.')

  // V1 is outside the frustum and all three faces around it are back faces: every step agrees on `Clipped`.
  await page.goto(`${pipelineRoute}?tx=5&v=1&step=7`)
  await expectStage(page, 7)
  await expect(badge(panel, 'Clipped')).toBeVisible()
  await expect(badge(panel, 'Hidden corner')).toHaveCount(0)
  await expect(panel).toContainText('V1 is clipped, so Step 7 has no on-screen corner to inspect.')
  await expect(page.getByRole('button', { name: /^Jump to V/ })).toHaveCount(0)
  await expect(canvas(page, 'Pixel Loupe: no pixel to inspect for this vertex')).toBeVisible()
})

test('picks Step 7 pixels on the Screen Frame and the loupe and explains edge and z-buffer ownership', async ({ page }) => {
  await page.goto(`${pipelineRoute}?step=7`)
  const panel = readout(page, 'Pipeline readout')
  const scene = pipelineScene()
  await expectStage(page, 7)
  await expectOwnership(page, scene.ownership())

  const frame = canvas(page, 'Screen Frame')
  const inside = scene.ownership({ px: 180, py: 160 })
  expect(inside.ownsPixel).toBe(true)
  await frame.click({ position: await pixelCss(frame, { x: 180, y: 160 }, REFERENCE_VIEWPORT) })
  await expectOwnership(page, inside)

  const outsidePixel = { px: 227, py: 150 }
  const outside = scene.ownership(outsidePixel)
  expect(outside.sample!.covered).toBe(false)
  expect(outside.probe!.winnerOwner).not.toBe(outside.triangle!.index)
  await frame.click({ position: await pixelCss(frame, { x: outsidePixel.px, y: outsidePixel.py }, REFERENCE_VIEWPORT) })
  await expectOwnership(page, outside)
  await expect(panel).toContainText('Pick a loupe cell with an orange dot.')

  const cell = Array.from({ length: 121 }, (_, index) => ({ x: index % 11, y: Math.floor(index / 11) }))
    .find(({ x, y }) => scene.ownership({ px: outsidePixel.px - 5 + x, py: outsidePixel.py - 5 + y }).ownsPixel)
  expect(cell).toBeDefined()
  const loupe = canvas(page, 'Pixel Loupe')
  await loupe.click({ position: await pixelCss(loupe, cell!, LOUPE_FRAME) })
  const picked = { px: outsidePixel.px - 5 + cell!.x, py: outsidePixel.py - 5 + cell!.y }
  await expectOwnership(page, scene.ownership(picked))
  await expect(page.getByRole('group', { name: `Inspected pixel: (${picked.px}, ${picked.py})` })).toBeVisible()

  await button(page, 'Move pixel down').click()
  const nudged = { px: picked.px, py: picked.py + 1 }
  await expectOwnership(page, scene.ownership(nudged))
  await expectSharedPath(page, `${pipelineRoute}?px=${nudged.px}&py=${nudged.py}&step=7`)

  await page.goto(`${pipelineRoute}?px=${nudged.px}&py=${nudged.py}&step=7`)
  await expect(badge(panel, 'Visible V6')).toBeVisible()
  await expectOwnership(page, scene.ownership(nudged))

  const hidden = scene.ownership(null, 0)
  expect(hidden.status).toBe('hidden-corner')
  expect(hidden.suggestedVertex).toBe(6)
  await page.goto(`${pipelineRoute}?v=0&step=7`)
  await expect(badge(panel, 'Hidden Corner V0')).toBeVisible()
  await expect(badge(panel, 'Hidden corner')).toBeVisible()
  await expect(panel).toContainText('V0 is the hidden back corner')
  await expect(panel).toContainText('Jump to V6 to inspect a front-facing corner.')
  await button(page, 'Jump to V6').click()
  await expect(vertexButton(page, 'V6')).toHaveAttribute('aria-pressed', 'true')
  await expect(badge(panel, 'Visible V6')).toBeVisible()
  await expectStage(page, 7)
  await expectOwnership(page, scene.ownership())
})

test('keeps the active pipeline stage while the pose, vertex and projection change', async ({ page }) => {
  await page.goto(`${pipelineRoute}?step=3`)
  const panel = readout(page, 'Pipeline readout')
  await expectStage(page, 3)
  await expect(badge(panel, 'Visible V6')).toBeVisible()

  const rotation = { ...DEFAULT_PIPELINE.rotation, rx: -40 }
  await slider(page, 'Rotate X').fill('-40')
  await expectStage(page, 3)
  await expect(badge(panel, 'Custom')).toBeVisible()
  await expect(panel).toContainText(`p_clip = P · p_view = ${formatTuple(pipelineScene({ rotation }).trace().clip)}`)

  await slider(page, 'Rotate Y').focus()
  await page.keyboard.press('ArrowRight')
  rotation.ry += 1
  await expect(slider(page, 'Rotate Y')).toHaveValue(String(rotation.ry))
  await expectStage(page, 3)
  await expect(panel).toContainText(`p_clip = P · p_view = ${formatTuple(pipelineScene({ rotation }).trace().clip)}`)

  await vertexButton(page, 'V2').click()
  await expectStage(page, 3)
  await expect(badge(panel, 'V2')).toBeVisible()
  await expect(panel).toContainText(`p_clip = P · p_view = ${formatTuple(pipelineScene({ rotation }).trace(2).clip)}`)

  await page.getByRole('group', { name: 'Projection' }).getByRole('button', { name: 'Orthographic', exact: true }).click()
  await expectStage(page, 3)
  const ortho = pipelineScene({ rotation, projection: 'orthographic' }).trace(2)
  await expect(panel).toContainText(`p_clip = P · p_view = ${formatTuple(ortho.clip)}`)
  await expect(panel).toContainText(`w_c = ${formatNumber(ortho.clip[3])} = 1 for orthographic: no foreshortening`)

  await page.getByRole('group', { name: 'Pipeline stages' }).getByRole('button', { name: '4 Clip Test', exact: true }).click()
  await expectStage(page, 4)
  await page.locator('summary', { hasText: 'Translate & Scale' }).click()
  await slider(page, 'Translate X').fill('4.5')
  await expectStage(page, 4)
  const shifted = pipelineScene({ rotation, projection: 'orthographic', translation: { tx: 4.5, ty: 0, tz: 0 } }).trace(2)
  expect(shifted.failing.length).toBeGreaterThan(0)
  await expect(badge(panel, `Clipped: ${shifted.failing.join(' + ')}`)).toBeVisible()
  await expectSharedPath(page, `${pipelineRoute}?rx=-40&ry=${rotation.ry}&tx=4.5&proj=orthographic&v=2&step=4`)

  await page.getByRole('group', { name: 'Pipeline stages' }).getByRole('button', { name: '7 Pixel', exact: true }).click()
  await expectStage(page, 7)
  await expect(badge(panel, 'Clipped')).toBeVisible()
  await slider(page, 'Translate X').fill('0')
  await expectStage(page, 7)
  const owned = pipelineScene({ rotation, projection: 'orthographic' }).ownership(null, 2)
  expect(owned.ownsPixel).toBe(true)
  await expectOwnership(page, owned)
})

test('compares Sequential and Parallel Batch vertex work with 8N counts and identical final frames', async ({ page }) => {
  await page.goto(`${pipelineRoute}?mode=parallel`)
  const panel = readout(page, 'Parallel vertices readout')
  await expect(button(page, 'Parallel Vertices')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('group', { name: 'Pipeline stages' })).toHaveCount(0)
  await expect(badge(panel, 'Parallel Vertices')).toBeVisible()
  await expect(badge(panel, 'N = 16 cubes')).toBeVisible()
  await expect(badge(panel, '8N = 128 transforms / frame')).toBeVisible()
  await expect(panel.getByRole('note')).toHaveText(PARALLEL_DISCLAIMER)
  await expect(panel).toContainText('Identical final frame')
  for (const row of ANALYTICAL_SCALE) {
    await expect(panel.getByRole('row', { name: `${formatCount(row.cubes)} ${formatCount(row.vertices)}`, exact: true })).toBeVisible()
  }
  await expect(panel.getByRole('row', { name: '10,000 80,000', exact: true })).toBeVisible()

  await button(page, 'Finish').click()
  await expect(badge(panel, 'Parallel Batch · tick 8 / 8')).toBeVisible()
  await expect(badge(panel, '128 / 128 done')).toBeVisible()
  const frame = canvas(page, 'Parallel Vertices:')
  const frameLabel = (cubes: number, exec: string, done: number) =>
    `Parallel Vertices: ${cubes} cubes in ${exec} mode, ${done} of ${8 * cubes} vertex transforms done.`
  await expect(frame).toHaveAttribute('aria-label', frameLabel(16, 'Parallel Batch', 128))
  await snapshotCanvas(frame, 'batch16')
  await expectSharedPath(page, `${pipelineRoute}?mode=parallel&step=8`)

  // The canvas repaints in the same commit as its label, so each label assertion is followed by a settled frame.
  await button(page, 'Sequential').click()
  await expect(badge(panel, 'Sequential · tick 128 / 128')).toBeVisible()
  await expect(badge(panel, '128 / 128 done')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Batch width (vertices per tick)' })).toHaveCount(0)
  await expect(frame).toHaveAttribute('aria-label', frameLabel(16, 'Sequential', 128))
  expect(await changedPixels(frame, 'batch16')).toBe(0)

  await button(page, '64 cubes').click()
  await expect(badge(panel, 'N = 64 cubes')).toBeVisible()
  await expect(badge(panel, '8N = 512 transforms / frame')).toBeVisible()
  await expect(badge(panel, 'Sequential · tick 512 / 512')).toBeVisible()
  await expect(frame).toHaveAttribute('aria-label', frameLabel(64, 'Sequential', 512))
  expect(await changedPixels(frame, 'batch16')).toBeGreaterThan(1000)
  await snapshotCanvas(frame, 'sequential64')
  await button(page, 'Parallel Batch').click()
  await expect(badge(panel, 'Parallel Batch · tick 32 / 32')).toBeVisible()
  await expect(badge(panel, '512 / 512 done')).toBeVisible()
  await expect(frame).toHaveAttribute('aria-label', frameLabel(64, 'Parallel Batch', 512))
  expect(await changedPixels(frame, 'sequential64')).toBe(0)
  await expectSharedPath(page, `${pipelineRoute}?mode=parallel&step=32&cubes=64`)

  await page.getByRole('slider', { name: 'Timeline' }).fill('16')
  await expect(badge(panel, 'Parallel Batch · tick 16 / 32')).toBeVisible()
  await expect(badge(panel, '256 / 512 done')).toBeVisible()
  await expect(frame).toHaveAttribute('aria-label', frameLabel(64, 'Parallel Batch', 256))
  expect(await changedPixels(frame, 'sequential64')).toBeGreaterThan(1000)
  await button(page, 'Sequential').click()
  await expect(badge(panel, 'Sequential · tick 256 / 512')).toBeVisible()
  await expect(badge(panel, '256 / 512 done')).toBeVisible()
})

test('round-trips pipeline share links and falls back to Visible V6 on invalid parameters', async ({ page }) => {
  await page.goto(pipelineRoute)
  const panel = readout(page, 'Pipeline readout')
  await page.locator('summary', { hasText: 'Presets' }).click()
  await page.getByRole('button', { name: /^Clipped Right/ }).click()
  await expectStage(page, 4)
  await expect(badge(panel, 'Clipped Right')).toBeVisible()
  await expect(badge(panel, 'Clipped: Right')).toBeVisible()
  await expectSharedPath(page, `${pipelineRoute}?tx=4.2&step=4`)

  await page.goto(`${pipelineRoute}?rx=-40&ry=-31&tx=4.5&proj=orthographic&v=2&step=4`)
  await expectStage(page, 4)
  await expect(badge(panel, 'Custom')).toBeVisible()
  await expect(badge(panel, 'V2')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Projection' }).getByRole('button', { name: 'Orthographic', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(slider(page, 'Rotate X')).toHaveValue('-40')
  await expectSharedPath(page, `${pipelineRoute}?rx=-40&ry=-31&tx=4.5&proj=orthographic&v=2&step=4`)

  for (const query of ['step=8', 'v=9', 'proj=ortho', 'px=400&py=10&step=7', 'mode=parallel&cubes=5', 'mode=parallel&step=9', 'zoom=2']) {
    await page.goto(`${pipelineRoute}?${query}`)
    await expect(page.getByRole('alert')).toContainText('The default preset will be used.')
    await expectStage(page, 0)
    await expect(badge(panel, 'Visible V6')).toBeVisible()
    await expect(vertexButton(page, 'V6')).toHaveAttribute('aria-pressed', 'true')
  }
})
