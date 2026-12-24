import { describe, expect, it } from 'vitest'
import { composeSRT, identity, multiply, translation } from '../math/mat4'
import type { CameraSpec, Vec3 } from '../types'
import { CUBE_EDGES, CUBE_FACES, DEFAULT_FACE_RGB, solidColorFaces } from './geometry'
import { CubeProjector, PIPELINE_CAMERA, traceVertex } from './pipeline'
import { DEFAULT_POSE, REFERENCE_VIEWPORT } from './frame'
import { Framebuffer, packColor, rasterizeTriangle } from './rasterizer'
import { CubeBatch, SoftwareRenderer, internalResolution } from './renderer'
import { THREE_D_RGB } from './colors'

class RecordingContext {
  readonly canvas = { width: 800, height: 600 }
  readonly calls: string[] = []
  readonly moves: [number, number][] = []
  readonly arcs: [number, number][] = []
  readonly texts: string[] = []
  readonly textPositions: [number, number][] = []
  readonly boxes: { color: string; x: number; y: number; width: number; height: number }[] = []
  strokeStyle = ''
  fillStyle = ''
  lineWidth = 1
  globalAlpha = 1
  lineCap = 'butt'
  lineJoin = 'miter'
  font = ''
  textAlign = 'left'
  textBaseline = 'alphabetic'
  imageSmoothingEnabled = true
  imageSmoothingQuality = 'low'
  save() { this.calls.push('save') }
  restore() { this.calls.push('restore') }
  beginPath() { this.calls.push('beginPath') }
  closePath() {}
  moveTo(x: number, y: number) { this.moves.push([x, y]) }
  lineTo(x: number, y: number) {
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
  }
  arc(x: number, y: number) { this.arcs.push([x, y]) }
  rect() {}
  stroke() { this.calls.push('stroke') }
  fill() { this.calls.push('fill') }
  setLineDash() {}
  fillText(text: string, x: number, y: number) {
    this.texts.push(text)
    this.textPositions.push([x, y])
  }
  fillRect(x: number, y: number, width: number, height: number) { this.boxes.push({ color: this.fillStyle, x, y, width, height }) }
  measureText(text: string) { return { width: text.length * 7 } }
  setTransform(...values: number[]) { this.calls.push(`setTransform(${values.join(',')})`) }
}

const asContext = (context: RecordingContext) => context as unknown as CanvasRenderingContext2D

function referenceRenderer(): SoftwareRenderer {
  const renderer = new SoftwareRenderer(PIPELINE_CAMERA)
  renderer.resize({ width: 800, height: 600 }, 2, 1280, REFERENCE_VIEWPORT)
  return renderer
}

describe('internal raster resolution', () => {
  it('caps the longest side at 720 px on desktop and 420 px on mobile', () => {
    expect(internalResolution({ width: 1200, height: 900 }, 2, 1440)).toEqual({ width: 720, height: 540 })
    expect(internalResolution({ width: 350, height: 300 }, 3, 390)).toEqual({ width: 420, height: 360 })
    expect(internalResolution({ width: 300, height: 200 }, 1, 1024)).toEqual({ width: 300, height: 200 })
  })
})

describe('SoftwareRenderer layer 1', () => {
  it('matches the reference P · (V · M) rasterization bit for bit and reuses its buffers', () => {
    const renderer = referenceRenderer()
    const model = composeSRT(DEFAULT_POSE)
    renderer.beginFrame(THREE_D_RGB.canvas)
    renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')

    const expected = new Framebuffer(400, 300)
    expected.clear(packColor(THREE_D_RGB.canvas))
    const projector = new CubeProjector()
    projector.transform(multiply(renderer.camera.view, model), renderer.camera.projection, false)
    const count = projector.project(REFERENCE_VIEWPORT, 'back')
    for (let index = 0; index < count; index++) {
      const s = projector.screen.subarray(index * 9, index * 9 + 9)
      const triangle = projector.triangleOf[index]
      rasterizeTriangle(expected, s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], packColor(DEFAULT_FACE_RGB[triangle >> 1]), triangle, true)
    }
    expect(renderer.framebuffer.color).toEqual(expected.color)
    expect(renderer.framebuffer.owner).toEqual(expected.owner)
    expect(renderer.stats).toMatchObject({ cubes: 1, rejected: 0, triangles: 6, culled: 6 })

    const buffers = [renderer.framebuffer.color, renderer.framebuffer.depth, renderer.framebuffer.owner]
    expect(renderer.resize({ width: 800, height: 600 }, 2, 1280, REFERENCE_VIEWPORT)).toBe(false)
    renderer.beginFrame()
    renderer.fillCube(model, DEFAULT_FACE_RGB)
    expect([renderer.framebuffer.color, renderer.framebuffer.depth, renderer.framebuffer.owner]).toEqual(buffers)
    expect(renderer.framebuffer.color).toBe(buffers[0])
  })

  it('places the traced V6 pixel inside the rendered Front face', () => {
    const renderer = referenceRenderer()
    const model = composeSRT(DEFAULT_POSE)
    renderer.beginFrame()
    renderer.fillCube(model, DEFAULT_FACE_RGB)
    const { pixel } = traceVertex(6, model, renderer.camera)
    const owner = renderer.framebuffer.owner[renderer.framebuffer.index(pixel!.px - 2, pixel!.py + 3)]
    expect(CUBE_FACES[owner >> 1].id).toBe('front')
  })

  it('rejects cubes outside one clip plane and keeps owners unique per batch cube', () => {
    const renderer = referenceRenderer()
    const batch = new CubeBatch(1)
    batch.add(translation(-1.2, 0, 0), solidColorFaces(0x58a8ef), 0xffffff)
    batch.add(translation(1.2, 0, -0.5), solidColorFaces(0xffc284), 0xffffff)
    batch.add(translation(40, 0, 0), solidColorFaces(0xffa4a4), 0xffffff)
    expect(batch.count).toBe(3)
    expect(batch.capacity).toBeGreaterThanOrEqual(3)
    renderer.beginFrame()
    renderer.drawBatch(batch, { mode: 'solid' })
    expect(renderer.stats.cubes).toBe(3)
    expect(renderer.stats.rejected).toBe(1)
    const cubes = new Set(Array.from(renderer.framebuffer.owner).filter(owner => owner >= 0).map(owner => Math.floor(owner / 12)))
    expect([...cubes].sort()).toEqual([0, 1])
  })

  it('removes hidden lines in batch wireframe mode', () => {
    const renderer = referenceRenderer()
    const batch = new CubeBatch()
    batch.add(composeSRT(DEFAULT_POSE), DEFAULT_FACE_RGB, 0xffffff)
    batch.add(multiply(translation(0.3, 0.2, -3), composeSRT(DEFAULT_POSE)), DEFAULT_FACE_RGB, 0xffffff)
    renderer.beginFrame(THREE_D_RGB.background)
    renderer.drawBatch(batch, { mode: 'wireframe', background: THREE_D_RGB.background })
    const colors = new Set(renderer.framebuffer.color)
    expect([...colors].sort()).toEqual([packColor(THREE_D_RGB.background), packColor(0xffffff)].sort())
    const edgePixels = renderer.framebuffer.color.filter(color => color === packColor(0xffffff)).length

    renderer.beginFrame(THREE_D_RGB.background)
    renderer.strokeCubeEdges(composeSRT(DEFAULT_POSE), 0xffffff, false, false)
    renderer.strokeCubeEdges(multiply(translation(0.3, 0.2, -3), composeSRT(DEFAULT_POSE)), 0xffffff, false, false)
    const allEdges = Uint32Array.from(renderer.framebuffer.color)
    expect(allEdges.filter(color => color === packColor(0xffffff)).length).toBeGreaterThan(edgePixels)

    renderer.beginFrame(THREE_D_RGB.background)
    renderer.drawBatch(batch, { mode: 'wireframe', seeThrough: true })
    expect(renderer.framebuffer.color).toEqual(allEdges)
    expect(renderer.stats).toMatchObject({ cubes: 2, rejected: 0, triangles: 0 })
  })

  it('clips software edges that cross the near plane when the camera is inside a cube', () => {
    const renderer = referenceRenderer()
    const tunnel: CameraSpec = { ...PIPELINE_CAMERA, eye: [0, 0, 0], target: [0, 0, -1] }
    renderer.setCamera(tunnel)
    renderer.beginFrame()
    renderer.strokeCubeEdges(composeSRT({ ...DEFAULT_POSE, rx: 0, ry: 0, rz: 15, sx: 3, sy: 2, sz: 8 }), 0xffffff, false, false)
    const lit = renderer.framebuffer.color.filter(color => color === packColor(0xffffff)).length
    expect(lit).toBeGreaterThan(200)
  })

  it('renders a Depth Map where nearer pixels are brighter', () => {
    const renderer = referenceRenderer()
    renderer.beginFrame()
    renderer.fillCube(composeSRT(DEFAULT_POSE), DEFAULT_FACE_RGB)
    const range = renderer.renderDepthMap()
    expect(range.count).toBeGreaterThan(1000)
    const { depth } = renderer.framebuffer
    let near = -1
    let far = -1
    depth.forEach((value, index) => {
      if (value === Infinity) return
      if (near < 0 || value < depth[near]) near = index
      if (far < 0 || value > depth[far]) far = index
    })
    const level = (index: number) => renderer.depthMap[index] & 255
    expect(level(near)).toBeGreaterThan(level(far))
  })
})

describe('SoftwareRenderer translucent polygons', () => {
  it('tints only fragments in front of the Z-buffer and leaves depth and owners untouched', () => {
    const renderer = referenceRenderer()
    const model = composeSRT(DEFAULT_POSE)
    renderer.beginFrame(THREE_D_RGB.canvas)
    renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')
    const color = renderer.framebuffer.color.slice()
    const depth = renderer.framebuffer.depth.slice()
    const owner = renderer.framebuffer.owner.slice()
    const quad = (z: number, h = 1.2): Vec3[] => [[-h, -h, z], [h, -h, z], [h, h, z], [-h, h, z]]

    expect(renderer.blendPolygon(quad(-2.5), 0xffffff, 0.5)).toBe(0)
    expect(renderer.blendPolygon(quad(-2.5, 4), 0xffffff, 0.5)).toBeGreaterThan(0)
    const front = traceVertex(6, model, renderer.camera).pixel!
    const center = renderer.framebuffer.index(200, 150)
    expect(renderer.framebuffer.color[center]).toBe(color[center])
    expect(renderer.framebuffer.owner).toEqual(owner)
    expect(renderer.framebuffer.depth).toEqual(depth)

    expect(renderer.blendPolygon(quad(3), 0xffffff, 0.5)).toBeGreaterThan(0)
    expect(renderer.framebuffer.color[center]).not.toBe(color[center])
    expect(renderer.framebuffer.color[renderer.framebuffer.index(front.px, front.py)]).not.toBe(color[renderer.framebuffer.index(front.px, front.py)])
    expect(renderer.framebuffer.depth).toEqual(depth)
    expect(renderer.blendPolygon(quad(9), 0xffffff, 0.5)).toBe(0)
  })
})

describe('SoftwareRenderer layer 2 overlay', () => {
  const model = composeSRT(DEFAULT_POSE)

  it('maps every cube edge to exactly two faces and splits visible from hidden edges', () => {
    for (const [a, b] of CUBE_EDGES) {
      expect(CUBE_FACES.filter(({ quad }) => quad.includes(a) && quad.includes(b)).length).toBe(2)
    }
    const renderer = referenceRenderer()
    const visible = new RecordingContext()
    renderer.strokeCubeOutline(asContext(visible), model, { color: '#fff' })
    expect(visible.moves).toHaveLength(9)
    const all = new RecordingContext()
    renderer.strokeCubeOutline(asContext(all), model, { color: '#fff' }, { color: '#888', dash: [4, 4] })
    expect(all.moves).toHaveLength(12)
    const diagonals = new RecordingContext()
    renderer.strokeFaceDiagonals(asContext(diagonals), model, { color: '#d7bcff', dash: [5, 4] })
    expect(diagonals.moves).toHaveLength(3)
  })

  it('draws labelled vertices with the hidden corner optional', () => {
    const renderer = referenceRenderer()
    const visibleOnly = new RecordingContext()
    renderer.drawCubeVertices(asContext(visibleOnly), model, { hiddenFill: null })
    expect(visibleOnly.texts.sort()).toEqual(['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7'])
    const all = new RecordingContext()
    renderer.drawCubeVertices(asContext(all), model, { hiddenFill: '#405267', highlight: 0 })
    expect(all.texts).toHaveLength(8)
  })

  it('draws the highlighted vertex label last on a dark backdrop clear of its marker', () => {
    const renderer = referenceRenderer()
    const context = new RecordingContext()
    renderer.drawCubeVertices(asContext(context), model, { hiddenFill: null, highlight: 6, labels: 'highlight' })
    expect(context.texts).toEqual(['V6'])
    expect(context.boxes).toHaveLength(1)
    const [box] = context.boxes
    expect(box.color).toBe('rgba(12, 18, 26, 0.8)')
    const [labelX, labelY] = context.textPositions[0]
    expect(labelX).toBeGreaterThan(box.x)
    expect(labelX + 14).toBeLessThan(box.x + box.width)
    expect(labelY).toBeCloseTo(box.y + box.height / 2, 6)
    const v6 = renderer.cubeScreenVertices(model)[6]!
    const gapX = Math.max(box.x - v6.x, v6.x - (box.x + box.width), 0)
    const gapY = Math.max(box.y - v6.y, v6.y - (box.y + box.height), 0)
    expect(Math.hypot(gapX, gapY)).toBeGreaterThan(8)

    const all = new RecordingContext()
    renderer.drawCubeVertices(asContext(all), model, { hiddenFill: null, highlight: 1, labels: 'all' })
    expect(all.texts.at(-1)).toBe('V1')
    expect(all.boxes).toHaveLength(1)
  })

  it('projects overlays in CSS pixels consistently with the traced screen point', () => {
    const renderer = referenceRenderer()
    const trace = traceVertex(6, model, renderer.camera)
    const [v6] = renderer.cubeScreenVertices(model).slice(6, 7)
    expect(v6!.x).toBeCloseTo(trace.screen!.x * 2, 6)
    expect(v6!.y).toBeCloseTo(trace.screen!.y * 2, 6)
    expect(renderer.pickVertex(model, v6!.x + 3, v6!.y - 2)).toBe(6)
    expect(renderer.pickVertex(model, 4, 4)).toBeNull()
    expect(renderer.cssToPixel(v6!.x, v6!.y)).toEqual(trace.pixel)
  })

  it('keeps label boxes inside the canvas near its edges', () => {
    const renderer = referenceRenderer()
    const context = new RecordingContext()
    renderer.fillCssLabel(asContext(context), -40, -5, 'Camera E', { align: 'right' })
    renderer.fillCssLabel(asContext(context), 790, 598, 'Plane d = 1.4')
    renderer.fillCssLabel(asContext(context), 400, 300, 'V6', { align: 'center' })
    expect(context.textPositions).toEqual([[6, 9], [800 - 13 * 7 - 6, 600 - 9], [400 - 7, 300]])
  })

  it('clips world segments at the near plane and skips segments behind the camera', () => {
    const renderer = referenceRenderer()
    const behind: Vec3 = [0, 0, 9]
    const segment = renderer.projectSegment([0.5, 0.5, 0], behind)
    expect(segment).not.toBeNull()
    expect(segment!.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true)
    expect(renderer.projectSegment([0, 0, 8], behind)).toBeNull()
    expect(renderer.projectPoint(behind)).toBeNull()

    const context = new RecordingContext()
    renderer.strokePolyline(asContext(context), [[-1, 0, 0], [1, 0, 0], [1, 0, 9], [-1, 0, 9]], { color: '#fff' }, true)
    renderer.strokeFrustum(asContext(context), { ...PIPELINE_CAMERA, eye: [3, 2, 2] }, 4 / 3, 1, 4, { color: '#85cefa' })
    renderer.strokeAxes(asContext(context))
    renderer.strokeFaceNormals(asContext(context), identity(), { color: '#ffc284' }, { color: '#405267', dash: [3, 3] })
    expect(context.texts).toEqual(['X', 'Y', 'Z'])
  })
})
