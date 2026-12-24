import { expect, test, type Locator, type Page } from '@playwright/test'
import { THREE_D_COLORS } from '../../src/modules/graphics3d/engine/renderer'
import { sampleTriangle } from '../../src/modules/graphics3d/engine/rasterizer'
import {
  VISIBILITY_FRAME, analyzeDepth, cullingReport, nextTie, probeDepth, scanIndex, scanPixel, triangleSplit, type TriangleSplit,
} from '../../src/modules/graphics3d/engine/visibility'
import { formatNumber } from '../../src/modules/graphics3d/format'
import { DEFAULT_VISIBILITY, VISIBILITY_ROTATIONS } from '../../src/modules/graphics3d/presets'
import type { Rotation } from '../../src/modules/graphics3d/types'

const visibilityRoute = '/3d/visibility'
const TRIANGLE_RGB = [THREE_D_COLORS.brandBlue, THREE_D_COLORS.success].map(color => parseInt(color.slice(1), 16))

type Pixel = { x: number; y: number }

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })
const readout = (page: Page, name: string) => page.getByRole('region', { name })
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const badge = (region: Locator, text: string) => region.locator('.three-d-badge', { hasText: new RegExp(`^${escapeRegExp(text)}$`) })
const canvas = (page: Page, name: string) => page.getByRole('img', { name: new RegExp(`^${name}`) })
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
  await expect(insight.locator('.katex').first()).toBeVisible()

  await button(page, 'Triangle Rasterization').click()
  await expect(insight.locator('summary')).toContainText('Edge functions E0, E1, E2 and the top-left rule on the shared diagonal')
  await expect(insight.getByRole('heading', { name: 'Edge functions at the pixel center' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Top-left rule on the shared diagonal' })).toBeVisible()
  await expect(insight).toContainText('top-left')

  await button(page, 'Depth Buffer').click()
  await expect(badge(readout(page, 'Depth buffer readout'), 'Intersecting Cubes')).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Depth of a fragment' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Per-pixel depth test' })).toBeVisible()
  await expect(insight.getByRole('heading', { name: 'Depth Map shading' })).toBeVisible()
  await expect(insight.locator('.katex-error')).toHaveCount(0)
})
