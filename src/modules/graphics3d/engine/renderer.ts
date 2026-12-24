import { lookAt, mat4, multiply, projectionMatrix, transformPoint, transformPointInto } from '../math/mat4'
import type { CameraMatrices, CameraSpec, Mat4, Size, Vec3, VertexIndex } from '../types'
import { clipPolygon, planeDistance } from './clipper'
import { AXIS_COLORS, THREE_D_COLORS, THREE_D_RGB } from './colors'
import { CUBE_EDGES, CUBE_FACES, CUBE_VERTICES, vertexLabel } from './geometry'
import { CubeProjector, PIPELINE_CAMERA, type CullMode } from './pipeline'
import { Framebuffer, blendTriangle, packColor, rasterizeLine, rasterizeTriangle, writeDepthMap, type DepthRange } from './rasterizer'

export const DESKTOP_RASTER_CAP = 720
export const MOBILE_RASTER_CAP = 420
/** Viewports narrower than this use the mobile raster cap (and the mobile Cube Wave density). */
export const MOBILE_BREAKPOINT = 768

export function rasterCap(viewportWidth: number): number {
  return viewportWidth >= MOBILE_BREAKPOINT ? DESKTOP_RASTER_CAP : MOBILE_RASTER_CAP
}

/** Internal framebuffer size: `CSS × DPR`, with the longest side capped at `720 px` desktop / `420 px` mobile. */
export function internalResolution(css: Size, dpr: number, viewportWidth: number): Size {
  const width = Math.max(1, css.width)
  const height = Math.max(1, css.height)
  const density = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const scale = Math.min(density, rasterCap(viewportWidth) / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export interface SurfaceLayout {
  /** Display size in CSS pixels; all overlay coordinates use this space. */
  css: Size
  dpr: number
  /** Backing store of the visible canvas (`CSS × DPR`). */
  device: Size
  /** Software framebuffer size. */
  internal: Size
  /** `true` when the internal size is pinned (e.g. the `400 × 300` pipeline reference frame). */
  fixed: boolean
}

export interface FrameStats {
  cubes: number
  /** Cubes trivially rejected because all eight corners are outside one clip plane. */
  rejected: number
  triangles: number
  culled: number
  pixels: number
}

export interface LineStyle {
  color: string
  width?: number
  dash?: readonly number[]
  alpha?: number
}

export interface VertexStyle {
  radius?: number
  fill?: string
  stroke?: string
  hiddenFill?: string | null
  highlight?: VertexIndex | null
  highlightFill?: string
  labels?: 'all' | 'highlight' | 'none'
  labelColor?: string
}

export interface LabelStyle {
  color?: string
  dx?: number
  dy?: number
  align?: CanvasTextAlign
  font?: string
  background?: string | null
}

export interface MarkerStyle {
  radius?: number
  fill?: string | null
  stroke?: string | null
  width?: number
  shape?: 'circle' | 'square' | 'diamond'
}

export type BatchMode = 'solid' | 'solid-wireframe' | 'wireframe'

export interface BatchStyle {
  mode: BatchMode
  cull?: CullMode
  depthTest?: boolean
  /** Fill used by `wireframe` hidden-line removal and clear color reference. */
  background?: number
  /** Overrides the per-cube edge colors. */
  edgeRgb?: number
  /** `wireframe` only: skips hidden-line removal and draws all 12 edges of every cube without depth testing. */
  seeThrough?: boolean
}

export interface CssPoint {
  x: number
  y: number
  /** Depth-buffer value in `[0, 1]`. */
  z: number
}

const EDGE_FACE_MASK = Int32Array.from(CUBE_EDGES.map(([a, b]) => CUBE_FACES.reduce((mask, { quad }, face) => {
  const ia = quad.indexOf(a)
  const ib = quad.indexOf(b)
  return ia >= 0 && ib >= 0 && (Math.abs(ia - ib) === 1 || Math.abs(ia - ib) === 3) ? mask | (1 << face) : mask
}, 0)))
const VERTEX_FACE_MASK = Int32Array.from(CUBE_VERTICES.map((_, vertex) =>
  CUBE_FACES.reduce((mask, { quad }, face) => quad.includes(vertex as VertexIndex) ? mask | (1 << face) : mask, 0)))
const EDGE_ENDPOINTS = Int32Array.from(CUBE_EDGES.flat())
const DIAGONAL_ENDPOINTS = Int32Array.from(CUBE_FACES.flatMap(({ diagonal }) => diagonal))
const FACE_QUADS = Int32Array.from(CUBE_FACES.flatMap(({ quad }) => quad))
/** Window-depth tolerance so overlay lines lying on a rasterized face still count as visible. */
const OCCLUSION_BIAS = 0.003
/** Depth-test slack of batch edges, in internal-pixel footprints (see `footprintBias`). */
const BATCH_EDGE_FOOTPRINT = 1.5
/** Screen-space sampling step (CSS px) of the occlusion-aware overlay lines. */
const OCCLUSION_SAMPLE_PX = 3
/** Minimum gap (CSS px) between a label's text and the canvas side edges. */
const HIGHLIGHT_LABEL_BACKGROUND = 'rgba(12, 18, 26, 0.8)'
const LABEL_INSET = 6
/** Half of the 18 px label box: the minimum distance of the text baseline from the top and bottom edges. */
const LABEL_HALF_HEIGHT = 9

/** `out = a · b[offset .. offset + 15]` with the same arithmetic order as `multiply`. */
function multiplyAt(a: Mat4, b: Float32Array, offset: number, out: Mat4): void {
  const a00 = a[0], a10 = a[1], a20 = a[2], a30 = a[3]
  const a01 = a[4], a11 = a[5], a21 = a[6], a31 = a[7]
  const a02 = a[8], a12 = a[9], a22 = a[10], a32 = a[11]
  const a03 = a[12], a13 = a[13], a23 = a[14], a33 = a[15]
  for (let col = 0; col < 4; col++) {
    const base = offset + col * 4
    const b0 = b[base], b1 = b[base + 1], b2 = b[base + 2], b3 = b[base + 3]
    out[col * 4] = a00 * b0 + a01 * b1 + a02 * b2 + a03 * b3
    out[col * 4 + 1] = a10 * b0 + a11 * b1 + a12 * b2 + a13 * b3
    out[col * 4 + 2] = a20 * b0 + a21 * b1 + a22 * b2 + a23 * b3
    out[col * 4 + 3] = a30 * b0 + a31 * b1 + a32 * b2 + a33 * b3
  }
}

/** Reusable struct-of-arrays cube list: `16` model floats, `6` face RGB values, and `1` edge RGB per cube. */
export class CubeBatch {
  count = 0
  models: Float32Array
  faceColors: Uint32Array
  edgeColors: Uint32Array

  constructor(capacity = 16) {
    const size = Math.max(1, Math.ceil(capacity))
    this.models = new Float32Array(size * 16)
    this.faceColors = new Uint32Array(size * 6)
    this.edgeColors = new Uint32Array(size)
  }

  get capacity(): number {
    return this.edgeColors.length
  }

  clear(): void {
    this.count = 0
  }

  reserve(capacity: number): void {
    if (capacity <= this.capacity) return
    const size = Math.max(capacity, this.capacity * 2)
    const models = new Float32Array(size * 16)
    const faceColors = new Uint32Array(size * 6)
    const edgeColors = new Uint32Array(size)
    models.set(this.models)
    faceColors.set(this.faceColors)
    edgeColors.set(this.edgeColors)
    this.models = models
    this.faceColors = faceColors
    this.edgeColors = edgeColors
  }

  /** Copies one cube into the batch and returns its index. */
  add(model: Mat4, faceRgb: ArrayLike<number>, edgeRgb: number = THREE_D_RGB.edge): number {
    const index = this.count
    this.reserve(index + 1)
    this.models.set(model, index * 16)
    for (let face = 0; face < 6; face++) this.faceColors[index * 6 + face] = faceRgb[face]
    this.edgeColors[index] = edgeRgb
    this.count = index + 1
    return index
  }
}

function sameSpec(a: CameraSpec | null, b: CameraSpec): boolean {
  return a !== null && a.projection === b.projection && a.fovY === b.fovY && a.orthoHalfHeight === b.orthoHalfHeight
    && a.near === b.near && a.far === b.far
    && a.eye[0] === b.eye[0] && a.eye[1] === b.eye[1] && a.eye[2] === b.eye[2]
    && a.target[0] === b.target[0] && a.target[1] === b.target[1] && a.target[2] === b.target[2]
    && a.up[0] === b.up[0] && a.up[1] === b.up[1] && a.up[2] === b.up[2]
}

type Surface = { canvas: HTMLCanvasElement | OffscreenCanvas; context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D }

function createSurface(width: number, height: number): Surface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (context) return { canvas, context }
  }
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  return context ? { canvas, context } : null
}

/**
 * Two-layer software renderer.
 *
 * Layer 1 rasterizes cubes into a capped, reusable `Framebuffer` (no per-frame typed-array allocations) and blits it
 * through `ImageData`. Layer 2 draws crisp DPR-aware Canvas 2D overlays (edges, diagonals, vertices, normals, axes,
 * frustum, rays, trails, labels) in CSS pixels on top of the scaled image.
 */
export class SoftwareRenderer {
  readonly framebuffer = new Framebuffer(1, 1)
  readonly projector = new CubeProjector()
  readonly layout: SurfaceLayout = {
    css: { width: 400, height: 300 },
    dpr: 1,
    device: { width: 400, height: 300 },
    internal: { width: 400, height: 300 },
    fixed: false,
  }
  readonly camera: CameraMatrices = { spec: PIPELINE_CAMERA, aspect: 4 / 3, view: mat4(), projection: mat4(), viewProjection: mat4() }
  readonly stats: FrameStats = { cubes: 0, rejected: 0, triangles: 0, culled: 0, pixels: 0 }
  private readonly modelView = mat4()
  private readonly segment = new Float64Array(8)
  private readonly point = new Float64Array(4)
  private readonly css = new Float64Array(8 * 3)
  private readonly backgroundFaces = new Uint32Array(6)
  private readonly clipA = new Float64Array(4)
  private readonly clipB = new Float64Array(4)
  private cameraSpec: CameraSpec | null = null
  private cameraAspect = 0
  private orthographic = false
  private surface: Surface | null = null
  private colorImage: ImageData | null = null
  private depthImage: ImageData | null = null
  private depthColors = new Uint32Array(0)
  private imageSource: Uint32Array | null = null

  constructor(camera: CameraSpec = PIPELINE_CAMERA) {
    this.framebuffer.resize(400, 300)
    this.setCamera(camera)
  }

  /** Updates the display and internal sizes; returns `true` when the framebuffer was reallocated. */
  resize(css: Size, dpr: number, viewportWidth: number, fixed?: Size): boolean {
    const { layout } = this
    layout.css = { width: Math.max(1, css.width), height: Math.max(1, css.height) }
    layout.dpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
    layout.device = { width: Math.max(1, Math.round(layout.css.width * layout.dpr)), height: Math.max(1, Math.round(layout.css.height * layout.dpr)) }
    layout.internal = fixed ? { width: Math.max(1, Math.round(fixed.width)), height: Math.max(1, Math.round(fixed.height)) } : internalResolution(layout.css, layout.dpr, viewportWidth)
    layout.fixed = Boolean(fixed)
    const changed = this.framebuffer.resize(layout.internal.width, layout.internal.height)
    if (this.cameraSpec) this.setCamera(this.cameraSpec)
    return changed
  }

  get aspect(): number {
    const size = this.layout.fixed ? this.layout.internal : this.layout.css
    return size.width / size.height
  }

  /** Recomputes `V` and `P` only when the camera or aspect actually changed. */
  setCamera(spec: CameraSpec): CameraMatrices {
    const aspect = this.aspect
    if (sameSpec(this.cameraSpec, spec) && aspect === this.cameraAspect) {
      this.camera.spec = spec
      return this.camera
    }
    this.cameraSpec = spec
    this.cameraAspect = aspect
    this.orthographic = spec.projection === 'orthographic'
    lookAt(spec.eye, spec.target, spec.up, this.camera.view)
    projectionMatrix(spec, aspect, this.camera.projection)
    multiply(this.camera.projection, this.camera.view, this.camera.viewProjection)
    this.camera.spec = spec
    this.camera.aspect = aspect
    return this.camera
  }

  beginFrame(backgroundRgb: number = THREE_D_RGB.canvas): void {
    this.framebuffer.clear(packColor(backgroundRgb))
    this.stats.cubes = 0
    this.stats.rejected = 0
    this.stats.triangles = 0
    this.stats.culled = 0
    this.stats.pixels = 0
  }

  /** Transforms one cube with `p_clip = P · (V · M) · p`; returns `false` when it lies entirely outside one plane. */
  prepare(model: Mat4): boolean {
    multiply(this.camera.view, model, this.modelView)
    return this.projector.transform(this.modelView, this.camera.projection, this.orthographic)
  }

  private prepareAt(models: Float32Array, offset: number): boolean {
    multiplyAt(this.camera.view, models, offset, this.modelView)
    return this.projector.transform(this.modelView, this.camera.projection, this.orthographic)
  }

  /** Rasterizes one cube; owners are `ownerBase + triangle index`. */
  fillCube(model: Mat4, faceRgb: ArrayLike<number>, cull: CullMode = 'back', depthTest = true, ownerBase = 0, faceOffset = 0): number {
    this.stats.cubes++
    if (!this.prepare(model)) {
      this.stats.rejected++
      return 0
    }
    return this.fillPrepared(faceRgb, faceOffset, cull, depthTest, ownerBase)
  }

  private fillPrepared(faceRgb: ArrayLike<number>, faceOffset: number, cull: CullMode, depthTest: boolean, ownerBase: number): number {
    const { projector, framebuffer, layout } = this
    const count = projector.project(layout.internal, cull)
    if (cull === 'back') {
      let front = 0
      for (let face = 0; face < 6; face++) front += projector.faceFront[face]
      this.stats.culled += (6 - front) * 2
    }
    const s = projector.screen
    let pixels = 0
    for (let index = 0; index < count; index++) {
      const o = index * 9
      const triangle = projector.triangleOf[index]
      pixels += rasterizeTriangle(framebuffer, s[o], s[o + 1], s[o + 2], s[o + 3], s[o + 4], s[o + 5], s[o + 6], s[o + 7], s[o + 8],
        packColor(faceRgb[faceOffset + (triangle >> 1)]), ownerBase + triangle, depthTest)
    }
    this.stats.triangles += count
    this.stats.pixels += pixels
    return count
  }

  /**
   * Alpha-blends a convex world-space polygon (e.g. a translucent projection plane) into Layer 1: six-plane clipped, depth
   * tested against the Z-buffer, but without writing depth so geometry behind it stays visible through the tint.
   */
  blendPolygon(points: readonly Vec3[], rgb: number, alpha: number): number {
    const polygon = clipPolygon(points.map(point => transformPoint(this.camera.viewProjection, point)))
    if (polygon.length < 3) return 0
    const { width, height } = this.framebuffer
    const screen = polygon.map(([x, y, z, w]) => [(x / w + 1) * 0.5 * width, (1 - y / w) * 0.5 * height, (z / w + 1) * 0.5])
    const color = packColor(rgb)
    let painted = 0
    for (let fan = 1; fan + 1 < screen.length; fan++) {
      const [a, b, c] = [screen[0], screen[fan], screen[fan + 1]]
      painted += blendTriangle(this.framebuffer, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], color, alpha)
    }
    return painted
  }

  /** Draws the cube edges as depth-tested 1-pixel software lines (homogeneously clipped before `/w`). */
  strokeCubeEdges(model: Mat4, rgb: number, depthTest = true, visibleOnly = true, bias = 0.002): void {
    if (this.prepare(model)) this.strokePreparedEdges(rgb, depthTest, visibleOnly, bias)
  }

  /**
   * Window-depth bias worth `pixels` internal-pixel footprints of view distance at clip `w`: perspective
   * `-P₁₄ · k / (w · P₅ · H)`, orthographic `-P₁₀ · k / (P₅ · H)`. Edges then survive their own faces at grazing angles
   * without showing through surfaces a fraction of a cube in front, whatever the camera distance.
   */
  private footprintBias(w: number, pixels: number): number {
    const projection = this.camera.projection
    const height = this.layout.internal.height
    if (projection[11] !== 0) return (-projection[14] * pixels) / (Math.max(w, 1e-6) * projection[5] * height)
    return (-projection[10] * pixels) / (projection[5] * height)
  }

  /** `bias` is a constant window-depth offset; a positive `footprintPixels` replaces it with `footprintBias`. */
  private strokePreparedEdges(rgb: number, depthTest: boolean, visibleOnly: boolean, bias: number, footprintPixels = 0): void {
    const { projector, framebuffer, segment, layout } = this
    const color = packColor(rgb)
    let frontMask = 0
    for (let face = 0; face < 6; face++) if (projector.faceFront[face]) frontMask |= 1 << face
    const { width, height } = layout.internal
    for (let edge = 0; edge < 12; edge++) {
      if (visibleOnly && (EDGE_FACE_MASK[edge] & frontMask) === 0) continue
      if (!this.clipPreparedSegment(EDGE_ENDPOINTS[edge * 2], EDGE_ENDPOINTS[edge * 2 + 1])) continue
      rasterizeLine(framebuffer,
        (segment[0] / segment[3] + 1) * 0.5 * width, (1 - segment[1] / segment[3]) * 0.5 * height, (segment[2] / segment[3] + 1) * 0.5,
        (segment[4] / segment[7] + 1) * 0.5 * width, (1 - segment[5] / segment[7]) * 0.5 * height, (segment[6] / segment[7] + 1) * 0.5,
        color, depthTest, footprintPixels > 0 ? this.footprintBias(Math.min(segment[3], segment[7]), footprintPixels) : bias)
    }
  }

  /** Clips the prepared cube segment `a → b` against the six planes into `segment`. */
  private clipPreparedSegment(a: number, b: number): boolean {
    const { clip, outcodes } = this.projector
    const codeA = outcodes[a]
    const codeB = outcodes[b]
    if ((codeA & codeB) !== 0) return false
    return clipRange(clip, a * 4, clip, b * 4, codeA | codeB, this.segment)
  }

  /**
   * Draws a batch of cubes. `wireframe` performs hidden-line removal: faces fill the depth buffer with the
   * background color, then depth-tested edges are drawn in a second pass (unless `seeThrough` is set).
   */
  drawBatch(batch: CubeBatch, style: BatchStyle): void {
    const cull = style.cull ?? 'back'
    const seeThrough = style.mode === 'wireframe' && style.seeThrough === true
    const depthTest = !seeThrough && (style.depthTest ?? true)
    const background = style.background ?? THREE_D_RGB.canvas
    const fill = style.mode === 'wireframe' ? this.backgroundFaces.fill(background) : null
    if (!seeThrough) {
      for (let index = 0; index < batch.count; index++) {
        this.stats.cubes++
        if (!this.prepareAt(batch.models, index * 16)) {
          this.stats.rejected++
          continue
        }
        if (fill) this.fillPrepared(fill, 0, cull, depthTest, index * 12)
        else this.fillPrepared(batch.faceColors, index * 6, cull, depthTest, index * 12)
      }
    }
    if (style.mode === 'solid') return
    for (let index = 0; index < batch.count; index++) {
      if (seeThrough) this.stats.cubes++
      if (!this.prepareAt(batch.models, index * 16)) {
        if (seeThrough) this.stats.rejected++
        continue
      }
      this.strokePreparedEdges(style.edgeRgb ?? batch.edgeColors[index], depthTest, !seeThrough, 0, BATCH_EDGE_FOOTPRINT)
    }
  }

  /** Writes the normalized grayscale Depth Map of the current frame (`near = bright`, `far = dark`). */
  renderDepthMap(backgroundRgb: number = THREE_D_RGB.background): DepthRange {
    if (this.depthColors.length !== this.framebuffer.depth.length) this.depthColors = new Uint32Array(this.framebuffer.depth.length)
    return writeDepthMap(this.framebuffer.depth, this.depthColors, packColor(backgroundRgb))
  }

  get depthMap(): Uint32Array {
    return this.depthColors
  }

  /**
   * Layer 1 blit: copies the framebuffer (or Depth Map) into the reusable `ImageData`, scales it over the whole canvas,
   * and leaves the context in CSS-pixel space (`setTransform(dpr, …)`) for Layer 2.
   */
  present(context: CanvasRenderingContext2D, source: 'color' | 'depth' = 'color', smoothing = true): void {
    const { width, height } = this.framebuffer
    if (!this.surface || this.surface.canvas.width !== width || this.surface.canvas.height !== height) {
      if (this.surface) {
        this.surface.canvas.width = width
        this.surface.canvas.height = height
      } else {
        this.surface = createSurface(width, height)
      }
      this.colorImage = null
      this.depthImage = null
    }
    const surface = this.surface
    if (!surface) return
    let image: ImageData
    if (source === 'depth') {
      if (this.depthColors.length !== width * height) this.renderDepthMap()
      if (!this.depthImage || this.depthImage.data.buffer !== this.depthColors.buffer) {
        this.depthImage = new ImageData(new Uint8ClampedArray(this.depthColors.buffer, 0, width * height * 4), width, height)
      }
      image = this.depthImage
    } else {
      if (!this.colorImage || this.imageSource !== this.framebuffer.color) {
        this.imageSource = this.framebuffer.color
        this.colorImage = new ImageData(new Uint8ClampedArray(this.framebuffer.color.buffer, 0, width * height * 4), width, height)
      }
      image = this.colorImage
    }
    surface.context.putImageData(image, 0, 0)
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.imageSmoothingEnabled = smoothing
    if (smoothing) context.imageSmoothingQuality = 'high'
    context.drawImage(surface.canvas, 0, 0, context.canvas.width, context.canvas.height)
    this.beginOverlay(context)
  }

  /** Switches the context to CSS pixels for Layer 2 drawing. */
  beginOverlay(context: CanvasRenderingContext2D): void {
    const ratio = context.canvas.width / this.layout.css.width
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.imageSmoothingEnabled = true
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Layer 2 geometry helpers (CSS pixels)

  /** Projects a world point through `P · V`; returns `null` when it is behind the near plane. */
  projectPoint(p: Vec3): CssPoint | null {
    const { point } = this
    transformPointInto(this.camera.viewProjection, p[0], p[1], p[2], point, 0)
    if (planeDistance(4, point[0], point[1], point[2], point[3]) < 0 || point[3] <= 0) return null
    return this.toCss(point, 0)
  }

  private toCss(clip: Float64Array, offset: number): CssPoint {
    const w = clip[offset + 3]
    return {
      x: (clip[offset] / w + 1) * 0.5 * this.layout.css.width,
      y: (1 - clip[offset + 1] / w) * 0.5 * this.layout.css.height,
      z: (clip[offset + 2] / w + 1) * 0.5,
    }
  }

  /** CSS point → framebuffer pixel. */
  cssToPixel(x: number, y: number): { px: number; py: number } {
    const { css, internal } = this.layout
    return {
      px: Math.min(internal.width - 1, Math.max(0, Math.floor((x / css.width) * internal.width))),
      py: Math.min(internal.height - 1, Math.max(0, Math.floor((y / css.height) * internal.height))),
    }
  }

  /** Framebuffer pixel center → CSS point. */
  pixelToCss(px: number, py: number): { x: number; y: number } {
    const { css, internal } = this.layout
    return { x: ((px + 0.5) / internal.width) * css.width, y: ((py + 0.5) / internal.height) * css.height }
  }

  /** Near-plane clipped CSS segment of a world segment, or `null` when entirely behind the camera. */
  projectSegment(a: Vec3, b: Vec3): [CssPoint, CssPoint] | null {
    const { segment, clipA, clipB } = this
    transformPointInto(this.camera.viewProjection, a[0], a[1], a[2], clipA, 0)
    transformPointInto(this.camera.viewProjection, b[0], b[1], b[2], clipB, 0)
    if (!clipRange(clipA, 0, clipB, 0, 1 << 4, segment)) return null
    return [this.toCss(segment, 0), this.toCss(segment, 4)]
  }

  /** CSS positions of the eight transformed cube vertices (after `prepare`). */
  private cubeCss(model: Mat4): boolean {
    if (!this.prepare(model)) return false
    const { clip } = this.projector
    const { css } = this
    for (let vertex = 0; vertex < 8; vertex++) {
      const w = clip[vertex * 4 + 3]
      if (w <= 1e-9) {
        css[vertex * 3] = NaN
        continue
      }
      css[vertex * 3] = (clip[vertex * 4] / w + 1) * 0.5 * this.layout.css.width
      css[vertex * 3 + 1] = (1 - clip[vertex * 4 + 1] / w) * 0.5 * this.layout.css.height
      css[vertex * 3 + 2] = (clip[vertex * 4 + 2] / w + 1) * 0.5
    }
    return true
  }

  /** Front-facing face mask of the last prepared cube (bit `i` = `CUBE_FACES[i]`). */
  private frontMask(): number {
    let mask = 0
    for (let face = 0; face < 6; face++) if (this.projector.faceFront[face]) mask |= 1 << face
    return mask
  }

  /** CSS screen positions of the eight cube vertices, or `null` entries behind the camera. */
  cubeScreenVertices(model: Mat4): (CssPoint | null)[] {
    if (!this.cubeCss(model)) return Array.from({ length: 8 }, () => null)
    const { css } = this
    return Array.from({ length: 8 }, (_, vertex) =>
      Number.isNaN(css[vertex * 3]) || this.projector.outcodes[vertex] & (1 << 4) ? null : { x: css[vertex * 3], y: css[vertex * 3 + 1], z: css[vertex * 3 + 2] })
  }

  /** Front-facing flags of the six faces for `model` under the current camera. */
  frontFaces(model: Mat4): boolean[] {
    this.prepare(model)
    return Array.from(this.projector.faceFront, value => value === 1)
  }

  /** Nearest visible vertex within `radius` CSS pixels (front-most on ties). */
  pickVertex(model: Mat4, x: number, y: number, radius = 22): VertexIndex | null {
    if (!this.cubeCss(model)) return null
    const front = this.frontMask()
    let best: VertexIndex | null = null
    let bestScore = Infinity
    for (let vertex = 0; vertex < 8; vertex++) {
      const vx = this.css[vertex * 3]
      if (Number.isNaN(vx)) continue
      const distance = Math.hypot(vx - x, this.css[vertex * 3 + 1] - y)
      if (distance > radius) continue
      const score = distance + ((VERTEX_FACE_MASK[vertex] & front) === 0 ? radius : 0)
      if (score < bestScore) {
        bestScore = score
        best = vertex as VertexIndex
      }
    }
    return best
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Layer 2 drawing (CSS pixels, context prepared by `present` or `beginOverlay`)

  strokeSegment(context: CanvasRenderingContext2D, a: Vec3, b: Vec3, style: LineStyle): void {
    const segment = this.projectSegment(a, b)
    if (!segment) return
    applyLine(context, style)
    context.beginPath()
    context.moveTo(segment[0].x, segment[0].y)
    context.lineTo(segment[1].x, segment[1].y)
    context.stroke()
    context.restore()
  }

  /** Strokes a world-space polyline (trails, trajectories) with per-segment near-plane clipping. */
  strokePolyline(context: CanvasRenderingContext2D, points: readonly Vec3[], style: LineStyle, closed = false): void {
    if (points.length < 2) return
    applyLine(context, style)
    context.beginPath()
    let penX = NaN
    let penY = NaN
    const total = closed ? points.length : points.length - 1
    for (let index = 0; index < total; index++) {
      const segment = this.projectSegment(points[index], points[(index + 1) % points.length])
      if (!segment) {
        penX = NaN
        continue
      }
      const [start, end] = segment
      if (Math.abs(start.x - penX) > 1e-6 || Math.abs(start.y - penY) > 1e-6) context.moveTo(start.x, start.y)
      context.lineTo(end.x, end.y)
      penX = end.x
      penY = end.y
    }
    context.stroke()
    context.restore()
  }

  /** `true` when a projected point lies behind the Layer 1 Z-buffer surface at its pixel. */
  occluded(point: CssPoint, bias = OCCLUSION_BIAS): boolean {
    const { px, py } = this.cssToPixel(point.x, point.y)
    return point.z > this.framebuffer.depth[py * this.framebuffer.width + px] + bias
  }

  /**
   * Strokes a world polyline split against the Layer 1 Z-buffer: visible runs use `style`, runs behind rasterized
   * faces use `hiddenStyle` (skipped when `null`). Projected depth is affine along a screen segment, so sampling
   * every few CSS pixels finds the occlusion boundaries.
   */
  strokeOccludedPolyline(
    context: CanvasRenderingContext2D,
    points: readonly Vec3[],
    style: LineStyle,
    hiddenStyle: LineStyle | null = null,
    closed = false,
    bias = OCCLUSION_BIAS,
  ): void {
    if (points.length < 2) return
    const visible = new Path2D()
    const hidden = new Path2D()
    const total = closed ? points.length : points.length - 1
    for (let index = 0; index < total; index++) {
      const segment = this.projectSegment(points[index], points[(index + 1) % points.length])
      if (!segment) continue
      const [a, b] = segment
      const pieces = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / OCCLUSION_SAMPLE_PX))
      let runHidden: boolean | null = null
      for (let piece = 0; piece < pieces; piece++) {
        const s0 = piece / pieces
        const s1 = (piece + 1) / pieces
        const mid = (s0 + s1) / 2
        const isHidden = this.occluded({ x: a.x + (b.x - a.x) * mid, y: a.y + (b.y - a.y) * mid, z: a.z + (b.z - a.z) * mid }, bias)
        const path = isHidden ? hidden : visible
        if (isHidden !== runHidden) path.moveTo(a.x + (b.x - a.x) * s0, a.y + (b.y - a.y) * s0)
        path.lineTo(a.x + (b.x - a.x) * s1, a.y + (b.y - a.y) * s1)
        runHidden = isHidden
      }
    }
    if (hiddenStyle) {
      applyLine(context, hiddenStyle)
      context.stroke(hidden)
      context.restore()
    }
    applyLine(context, style)
    context.stroke(visible)
    context.restore()
  }

  /** Cube edges of `model` depth-tested against the Layer 1 Z-buffer (e.g. a ghost silhouette inside a solid cube). */
  strokeOccludedCube(context: CanvasRenderingContext2D, model: Mat4, style: LineStyle, hiddenStyle: LineStyle | null = null): void {
    const corners = CUBE_VERTICES.map(([x, y, z]) => transformLocal(model, x, y, z))
    for (const [a, b] of CUBE_EDGES) this.strokeOccludedPolyline(context, [corners[a], corners[b]], style, hiddenStyle)
  }

  /** World axes like `strokeAxes`, with the parts hidden inside rasterized faces drawn in a faint dashed style. */
  strokeOccludedAxes(context: CanvasRenderingContext2D, length = 2.2, labels = true): void {
    const axes: [Vec3, string, string][] = [[[length, 0, 0], AXIS_COLORS.x, 'X'], [[0, length, 0], AXIS_COLORS.y, 'Y'], [[0, 0, length], AXIS_COLORS.z, 'Z']]
    for (const [tip, color, name] of axes) {
      this.strokeOccludedPolyline(context, [[0, 0, 0], tip], { color, width: 2 }, { color, width: 1.2, dash: [3, 4], alpha: 0.55 })
      const end = this.projectPoint(tip)
      const base = this.projectSegment([tip[0] * 0.86, tip[1] * 0.86, tip[2] * 0.86], tip)
      if (end && base && !this.occluded(end)) {
        const [start] = base
        const angle = Math.atan2(end.y - start.y, end.x - start.x)
        context.save()
        context.strokeStyle = color
        context.lineWidth = 2
        context.lineCap = 'round'
        context.beginPath()
        context.moveTo(end.x - 8 * Math.cos(angle - 0.45), end.y - 8 * Math.sin(angle - 0.45))
        context.lineTo(end.x, end.y)
        context.lineTo(end.x - 8 * Math.cos(angle + 0.45), end.y - 8 * Math.sin(angle + 0.45))
        context.stroke()
        context.restore()
      }
      if (labels) this.fillLabel(context, tip, name, { color, dx: 6, dy: -6 })
    }
  }

  /** Crisp cube edges: edges of front-facing faces use `style`, the rest use `hiddenStyle` (skipped when `null`). */
  strokeCubeOutline(context: CanvasRenderingContext2D, model: Mat4, style: LineStyle, hiddenStyle: LineStyle | null = null): void {
    if (!this.prepare(model)) return
    const front = this.frontMask()
    if (hiddenStyle) this.strokePreparedPairs(context, EDGE_ENDPOINTS, 12, edge => (EDGE_FACE_MASK[edge] & front) === 0, hiddenStyle)
    this.strokePreparedPairs(context, EDGE_ENDPOINTS, 12, edge => (EDGE_FACE_MASK[edge] & front) !== 0, style)
  }

  /** Dashed face diagonals shared by each face's two triangles. */
  strokeFaceDiagonals(context: CanvasRenderingContext2D, model: Mat4, style: LineStyle, hiddenStyle: LineStyle | null = null): void {
    if (!this.prepare(model)) return
    const front = this.projector.faceFront
    if (hiddenStyle) this.strokePreparedPairs(context, DIAGONAL_ENDPOINTS, 6, face => front[face] === 0, hiddenStyle)
    this.strokePreparedPairs(context, DIAGONAL_ENDPOINTS, 6, face => front[face] === 1, style)
  }

  private strokePreparedPairs(
    context: CanvasRenderingContext2D,
    endpoints: Int32Array,
    count: number,
    include: (index: number) => boolean,
    style: LineStyle,
  ): void {
    applyLine(context, style)
    context.beginPath()
    for (let index = 0; index < count; index++) {
      if (!include(index) || !this.clipPreparedSegment(endpoints[index * 2], endpoints[index * 2 + 1])) continue
      const { segment } = this
      const { width, height } = this.layout.css
      context.moveTo((segment[0] / segment[3] + 1) * 0.5 * width, (1 - segment[1] / segment[3]) * 0.5 * height)
      context.lineTo((segment[4] / segment[7] + 1) * 0.5 * width, (1 - segment[5] / segment[7]) * 0.5 * height)
    }
    context.stroke()
    context.restore()
  }

  /** Outlines selected faces (e.g. culled faces) as closed polygons. */
  strokeFaces(context: CanvasRenderingContext2D, model: Mat4, include: (face: number, front: boolean) => boolean, style: LineStyle, fill?: string): void {
    if (!this.cubeCss(model)) return
    const { css } = this
    const front = this.projector.faceFront
    applyLine(context, style)
    for (let face = 0; face < 6; face++) {
      if (!include(face, front[face] === 1)) continue
      context.beginPath()
      let valid = true
      for (let corner = 0; corner < 4; corner++) {
        const vertex = FACE_QUADS[face * 4 + corner]
        const x = css[vertex * 3]
        if (Number.isNaN(x) || this.projector.outcodes[vertex] & (1 << 4)) valid = false
        if (corner === 0) context.moveTo(x, css[vertex * 3 + 1])
        else context.lineTo(x, css[vertex * 3 + 1])
      }
      if (!valid) continue
      context.closePath()
      if (fill) {
        context.fillStyle = fill
        context.fill()
      }
      context.stroke()
    }
    context.restore()
  }

  /** Vertex markers `V0–V7`; hidden corners use `hiddenFill` (skipped when `null`). */
  drawCubeVertices(context: CanvasRenderingContext2D, model: Mat4, style: VertexStyle = {}): void {
    if (!this.cubeCss(model)) return
    const radius = style.radius ?? 4.5
    const front = this.frontMask()
    const labels = style.labels ?? 'all'
    let highlightLabel: { x: number; y: number; right: boolean; text: string } | null = null
    context.save()
    context.font = '600 12px ui-monospace, SFMono-Regular, Consolas, monospace'
    context.textBaseline = 'middle'
    for (let pass = 0; pass < 2; pass++) {
      for (let vertex = 0; vertex < 8; vertex++) {
        const x = this.css[vertex * 3]
        const y = this.css[vertex * 3 + 1]
        if (Number.isNaN(x) || this.projector.outcodes[vertex] & (1 << 4)) continue
        const visible = (VERTEX_FACE_MASK[vertex] & front) !== 0
        const highlighted = style.highlight === vertex
        if ((pass === 0) !== (!visible && !highlighted)) continue
        const fill = highlighted ? style.highlightFill ?? THREE_D_COLORS.orange : visible ? style.fill ?? THREE_D_COLORS.text : style.hiddenFill
        if (!fill) continue
        context.beginPath()
        context.arc(x, y, highlighted ? radius + 2 : radius, 0, Math.PI * 2)
        context.fillStyle = fill
        context.fill()
        context.lineWidth = 1.5
        context.strokeStyle = style.stroke ?? THREE_D_COLORS.background
        context.stroke()
        if (labels === 'all' || (labels === 'highlight' && highlighted)) {
          const dx = x - this.centerX()
          const dy = y - this.centerY()
          if (highlighted) {
            const right = dx >= 0
            highlightLabel = { x: x + (right ? 12 : -12), y: y + (dy > 0 ? 14 : -14), right, text: vertexLabel(vertex) }
            continue
          }
          const length = Math.hypot(dx, dy) || 1
          context.textAlign = dx >= 0 ? 'left' : 'right'
          context.fillStyle = style.labelColor ?? (visible ? THREE_D_COLORS.text : THREE_D_COLORS.muted)
          context.fillText(vertexLabel(vertex), x + (dx / length) * (radius + 6) + (dx >= 0 ? 2 : -2), y + (dy / length) * (radius + 8))
        }
      }
    }
    context.restore()
    // Drawn last on its own backdrop, so the label stays readable over bright faces and neighboring markers.
    if (highlightLabel) {
      this.fillCssLabel(context, highlightLabel.x, highlightLabel.y, highlightLabel.text, {
        color: style.highlightFill ?? THREE_D_COLORS.orange,
        align: highlightLabel.right ? 'left' : 'right',
        background: HIGHLIGHT_LABEL_BACKGROUND,
      })
    }
  }

  private centerX(): number {
    let sum = 0
    let count = 0
    for (let vertex = 0; vertex < 8; vertex++) if (!Number.isNaN(this.css[vertex * 3])) {
      sum += this.css[vertex * 3]
      count++
    }
    return count ? sum / count : this.layout.css.width / 2
  }

  private centerY(): number {
    let sum = 0
    let count = 0
    for (let vertex = 0; vertex < 8; vertex++) if (!Number.isNaN(this.css[vertex * 3])) {
      sum += this.css[vertex * 3 + 1]
      count++
    }
    return count ? sum / count : this.layout.css.height / 2
  }

  /** Outward face normals as arrows from each face center (`length` in model units). */
  strokeFaceNormals(context: CanvasRenderingContext2D, model: Mat4, frontStyle: LineStyle, backStyle: LineStyle | null = null, length = 0.7): void {
    if (!this.prepare(model)) return
    const front = Array.from(this.projector.faceFront)
    CUBE_FACES.forEach((face, index) => {
      const style = front[index] ? frontStyle : backStyle
      if (!style) return
      const center = transformLocal(model, face.normal[0], face.normal[1], face.normal[2])
      const tip = transformLocal(model, face.normal[0] * (1 + length), face.normal[1] * (1 + length), face.normal[2] * (1 + length))
      this.strokeArrow(context, center, tip, style)
    })
  }

  /** Straight arrow with a screen-space head. */
  strokeArrow(context: CanvasRenderingContext2D, from: Vec3, to: Vec3, style: LineStyle, head = 8): void {
    const segment = this.projectSegment(from, to)
    if (!segment) return
    const [start, end] = segment
    applyLine(context, style)
    context.beginPath()
    context.moveTo(start.x, start.y)
    context.lineTo(end.x, end.y)
    const angle = Math.atan2(end.y - start.y, end.x - start.x)
    if (Math.hypot(end.x - start.x, end.y - start.y) > head) {
      context.moveTo(end.x - head * Math.cos(angle - 0.45), end.y - head * Math.sin(angle - 0.45))
      context.lineTo(end.x, end.y)
      context.lineTo(end.x - head * Math.cos(angle + 0.45), end.y - head * Math.sin(angle + 0.45))
    }
    context.stroke()
    context.restore()
  }

  /** World axes `X` (red), `Y` (green), and `Z` (blue) from the origin. */
  strokeAxes(context: CanvasRenderingContext2D, length = 2.2, labels = true, origin: Vec3 = [0, 0, 0]): void {
    const axes: [Vec3, string, string][] = [[[length, 0, 0], AXIS_COLORS.x, 'X'], [[0, length, 0], AXIS_COLORS.y, 'Y'], [[0, 0, length], AXIS_COLORS.z, 'Z']]
    for (const [direction, color, name] of axes) {
      const tip: Vec3 = [origin[0] + direction[0], origin[1] + direction[1], origin[2] + direction[2]]
      this.strokeArrow(context, origin, tip, { color, width: 2 })
      if (labels) this.fillLabel(context, tip, name, { color, dx: 6, dy: -6 })
    }
  }

  fillLabel(context: CanvasRenderingContext2D, p: Vec3, text: string, style: LabelStyle = {}): void {
    const point = this.projectPoint(p)
    if (!point) return
    this.fillCssLabel(context, point.x + (style.dx ?? 0), point.y + (style.dy ?? 0), text, style)
  }

  /** Draws a text label in CSS pixels, shifted when needed so the label box stays inside the canvas. */
  fillCssLabel(context: CanvasRenderingContext2D, x: number, y: number, text: string, style: LabelStyle = {}): void {
    context.save()
    context.font = style.font ?? '600 12px ui-monospace, SFMono-Regular, Consolas, monospace'
    context.textAlign = 'left'
    context.textBaseline = 'middle'
    const width = context.measureText(text).width
    const { css } = this.layout
    const anchor = style.align === 'center' ? x - width / 2 : style.align === 'right' ? x - width : x
    const left = Math.max(LABEL_INSET, Math.min(anchor, css.width - width - LABEL_INSET))
    const top = Math.max(LABEL_HALF_HEIGHT, Math.min(y, css.height - LABEL_HALF_HEIGHT))
    if (style.background) {
      context.fillStyle = style.background
      context.fillRect(left - 4, top - 9, width + 8, 18)
    }
    context.fillStyle = style.color ?? THREE_D_COLORS.text
    context.fillText(text, left, top)
    context.restore()
  }

  drawMarker(context: CanvasRenderingContext2D, p: Vec3, style: MarkerStyle = {}): CssPoint | null {
    const point = this.projectPoint(p)
    if (point) drawCssMarker(context, point.x, point.y, style)
    return point
  }

  /** Corners (`bottom-left, bottom-right, top-right, top-left`) of a camera frustum slice at view depth `depth`. */
  static frustumSlice(spec: CameraSpec, aspect: number, depth: number): Vec3[] {
    const view = lookAt(spec.eye, spec.target, spec.up)
    const right: Vec3 = [view[0], view[4], view[8]]
    const up: Vec3 = [view[1], view[5], view[9]]
    const back: Vec3 = [view[2], view[6], view[10]]
    const halfHeight = spec.projection === 'perspective' ? depth * Math.tan((spec.fovY * Math.PI) / 360) : spec.orthoHalfHeight
    const halfWidth = halfHeight * aspect
    const center: Vec3 = [spec.eye[0] - back[0] * depth, spec.eye[1] - back[1] * depth, spec.eye[2] - back[2] * depth]
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [
      center[0] + right[0] * sx * halfWidth + up[0] * sy * halfHeight,
      center[1] + right[1] * sx * halfWidth + up[1] * sy * halfHeight,
      center[2] + right[2] * sx * halfWidth + up[2] * sy * halfHeight,
    ] as Vec3)
  }

  /** Frustum schematic of another camera between view depths `near` and `far`. */
  strokeFrustum(context: CanvasRenderingContext2D, spec: CameraSpec, aspect: number, near: number, far: number, style: LineStyle): void {
    const front = SoftwareRenderer.frustumSlice(spec, aspect, near)
    const back = SoftwareRenderer.frustumSlice(spec, aspect, far)
    this.strokePolyline(context, front, style, true)
    this.strokePolyline(context, back, style, true)
    for (let corner = 0; corner < 4; corner++) this.strokeSegment(context, front[corner], back[corner], style)
  }
}

/** Homogeneous Liang–Barsky clip of `a → b` against `mask`, writing both endpoints into `out[0..7]`. */
function clipRange(a: Float64Array, ao: number, b: Float64Array, bo: number, mask: number, out: Float64Array): boolean {
  let enter = 0
  let exit = 1
  for (let plane = 0; plane < 6; plane++) {
    if ((mask & (1 << plane)) === 0) continue
    const da = planeDistance(plane, a[ao], a[ao + 1], a[ao + 2], a[ao + 3])
    const db = planeDistance(plane, b[bo], b[bo + 1], b[bo + 2], b[bo + 3])
    if (da < 0 && db < 0) return false
    if (da < 0) enter = Math.max(enter, da / (da - db))
    else if (db < 0) exit = Math.min(exit, da / (da - db))
    if (enter > exit) return false
  }
  for (let k = 0; k < 4; k++) {
    const delta = b[bo + k] - a[ao + k]
    out[k] = a[ao + k] + delta * enter
    out[4 + k] = a[ao + k] + delta * exit
  }
  return out[3] > 0 && out[7] > 0
}

function transformLocal(model: Mat4, x: number, y: number, z: number): Vec3 {
  return [
    model[0] * x + model[4] * y + model[8] * z + model[12],
    model[1] * x + model[5] * y + model[9] * z + model[13],
    model[2] * x + model[6] * y + model[10] * z + model[14],
  ]
}

function applyLine(context: CanvasRenderingContext2D, style: LineStyle): void {
  context.save()
  context.strokeStyle = style.color
  context.lineWidth = style.width ?? 1.5
  context.globalAlpha = style.alpha ?? 1
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.setLineDash(style.dash ? [...style.dash] : [])
}

export function drawCssMarker(context: CanvasRenderingContext2D, x: number, y: number, style: MarkerStyle = {}): void {
  const radius = style.radius ?? 5
  context.save()
  context.beginPath()
  if (style.shape === 'square') context.rect(x - radius, y - radius, radius * 2, radius * 2)
  else if (style.shape === 'diamond') {
    context.moveTo(x, y - radius)
    context.lineTo(x + radius, y)
    context.lineTo(x, y + radius)
    context.lineTo(x - radius, y)
    context.closePath()
  } else context.arc(x, y, radius, 0, Math.PI * 2)
  if (style.fill !== null) {
    context.fillStyle = style.fill ?? THREE_D_COLORS.orange
    context.fill()
  }
  if (style.stroke !== null) {
    context.lineWidth = style.width ?? 1.5
    context.strokeStyle = style.stroke ?? THREE_D_COLORS.background
    context.stroke()
  }
  context.restore()
}
