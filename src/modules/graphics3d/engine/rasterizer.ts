import type { ScreenPoint } from '../types'

/** Vertices snap to a 1/256 sub-pixel grid so edge functions are exact in double precision. */
export const SUBPIXEL_STEPS = 256

export function snapSubpixel(value: number): number {
  return Math.round(value * SUBPIXEL_STEPS) / SUBPIXEL_STEPS
}

export const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44

/** Packs `0xRRGGBB` into the platform byte order expected by `ImageData` (`RGBA` in memory). */
export function packColor(rgb: number, alpha = 255): number {
  const r = (rgb >> 16) & 255
  const g = (rgb >> 8) & 255
  const b = rgb & 255
  return LITTLE_ENDIAN
    ? ((alpha << 24) | (b << 16) | (g << 8) | r) >>> 0
    : ((r << 24) | (g << 16) | (b << 8) | alpha) >>> 0
}

export function unpackColor(packed: number): number {
  return LITTLE_ENDIAN
    ? ((packed & 255) << 16) | (packed & 0xff00) | ((packed >>> 16) & 255)
    : (packed >>> 8) & 0xffffff
}

/** Reusable software framebuffer: packed colors, `[0, 1]` depth (`Infinity` = empty), and fragment owners (`-1` = none). */
export class Framebuffer {
  width = 0
  height = 0
  color = new Uint32Array(0)
  depth = new Float32Array(0)
  owner = new Int32Array(0)

  constructor(width: number, height: number) {
    this.resize(width, height)
  }

  /** Reallocates only when the pixel size actually changes. */
  resize(width: number, height: number): boolean {
    const nextWidth = Math.max(1, Math.floor(width))
    const nextHeight = Math.max(1, Math.floor(height))
    if (nextWidth === this.width && nextHeight === this.height) return false
    this.width = nextWidth
    this.height = nextHeight
    const length = nextWidth * nextHeight
    this.color = new Uint32Array(length)
    this.depth = new Float32Array(length)
    this.owner = new Int32Array(length)
    return true
  }

  clear(background: number): void {
    this.color.fill(background)
    this.depth.fill(Infinity)
    this.owner.fill(-1)
  }

  index(px: number, py: number): number {
    return py * this.width + px
  }
}

/** Top-left predicate for a directed edge `P → Q` of a visually screen-CCW (`y-down`, `area2 < 0`) triangle. */
export function isTopLeft(px: number, py: number, qx: number, qy: number): boolean {
  return qy > py || (qy === py && qx < px)
}

/** Inward edge function `E(P, Q, X)`; positive inside a screen-CCW (`area2 < 0`) triangle. */
export function edgeFunction(px: number, py: number, qx: number, qy: number, x: number, y: number): number {
  return (px - qx) * (y - py) - (py - qy) * (x - px)
}

export function signedArea2(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

/**
 * Rasterizes one triangle with the top-left fill rule. Screen-CW (`area2 > 0`) triangles are swapped so both
 * orientations share one path; culling decisions belong to the caller. Returns the number of painted pixels.
 */
export function rasterizeTriangle(
  target: Framebuffer,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  color: number,
  owner: number,
  depthTest: boolean,
): number {
  ax = snapSubpixel(ax); ay = snapSubpixel(ay)
  bx = snapSubpixel(bx); by = snapSubpixel(by)
  cx = snapSubpixel(cx); cy = snapSubpixel(cy)
  let area2 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  if (area2 === 0 || !Number.isFinite(area2)) return 0
  if (area2 > 0) {
    let swap = bx; bx = cx; cx = swap
    swap = by; by = cy; cy = swap
    swap = bz; bz = cz; cz = swap
    area2 = -area2
  }
  const area = -area2
  const { width, height, color: colors, depth, owner: owners } = target
  const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5))
  const maxX = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
  const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5))
  const maxY = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
  if (minX > maxX || minY > maxY) return 0

  const tl0 = isTopLeft(bx, by, cx, cy)
  const tl1 = isTopLeft(cx, cy, ax, ay)
  const tl2 = isTopLeft(ax, ay, bx, by)
  const dx0 = cy - by
  const dx1 = ay - cy
  const dx2 = by - ay
  const startX = minX + 0.5
  let painted = 0

  for (let py = minY; py <= maxY; py++) {
    const sampleY = py + 0.5
    let e0 = (bx - cx) * (sampleY - by) - (by - cy) * (startX - bx)
    let e1 = (cx - ax) * (sampleY - cy) - (cy - ay) * (startX - cx)
    let e2 = (ax - bx) * (sampleY - ay) - (ay - by) * (startX - ax)
    const row = py * width
    for (let px = minX; px <= maxX; px++) {
      if ((e0 > 0 || (e0 === 0 && tl0)) && (e1 > 0 || (e1 === 0 && tl1)) && (e2 > 0 || (e2 === 0 && tl2))) {
        const z = (e0 * az + e1 * bz + e2 * cz) / area
        const index = row + px
        if (!depthTest || z < depth[index]) {
          colors[index] = color
          depth[index] = z
          owners[index] = owner
          painted++
        }
      }
      e0 += dx0
      e1 += dx1
      e2 += dx2
    }
  }
  return painted
}

/** Mixes every byte of two packed colors: `dst + (src - dst) · alpha` (byte-order independent). */
export function blendPacked(dst: number, src: number, alpha: number): number {
  let out = 0
  for (let shift = 0; shift < 32; shift += 8) {
    const d = (dst >>> shift) & 255
    const s = (src >>> shift) & 255
    out |= Math.round(d + (s - d) * alpha) << shift
  }
  return out >>> 0
}

/**
 * Translucent variant of {@link rasterizeTriangle} with the same top-left coverage: fragments that pass the depth test
 * are alpha-blended over the color buffer while depth and owners stay untouched, so overlays never hide later geometry.
 */
export function blendTriangle(
  target: Framebuffer,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  color: number,
  alpha: number,
): number {
  ax = snapSubpixel(ax); ay = snapSubpixel(ay)
  bx = snapSubpixel(bx); by = snapSubpixel(by)
  cx = snapSubpixel(cx); cy = snapSubpixel(cy)
  let area2 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  if (area2 === 0 || !Number.isFinite(area2)) return 0
  if (area2 > 0) {
    let swap = bx; bx = cx; cx = swap
    swap = by; by = cy; cy = swap
    swap = bz; bz = cz; cz = swap
    area2 = -area2
  }
  const area = -area2
  const { width, height, color: colors, depth } = target
  const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5))
  const maxX = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))
  const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5))
  const maxY = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
  if (minX > maxX || minY > maxY) return 0
  const tl0 = isTopLeft(bx, by, cx, cy)
  const tl1 = isTopLeft(cx, cy, ax, ay)
  const tl2 = isTopLeft(ax, ay, bx, by)
  let painted = 0
  for (let py = minY; py <= maxY; py++) {
    const sampleY = py + 0.5
    for (let px = minX; px <= maxX; px++) {
      const sampleX = px + 0.5
      const e0 = (bx - cx) * (sampleY - by) - (by - cy) * (sampleX - bx)
      const e1 = (cx - ax) * (sampleY - cy) - (cy - ay) * (sampleX - cx)
      const e2 = (ax - bx) * (sampleY - ay) - (ay - by) * (sampleX - ax)
      if (!((e0 > 0 || (e0 === 0 && tl0)) && (e1 > 0 || (e1 === 0 && tl1)) && (e2 > 0 || (e2 === 0 && tl2)))) continue
      const index = py * width + px
      if ((e0 * az + e1 * bz + e2 * cz) / area >= depth[index]) continue
      colors[index] = blendPacked(colors[index], color, alpha)
      painted++
    }
  }
  return painted
}

/** Paints a 1-pixel DDA line; with `depthTest` it is hidden behind surfaces nearer than `z - bias`. */
export function rasterizeLine(
  target: Framebuffer,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  color: number,
  depthTest: boolean,
  bias = 0.002,
): void {
  const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))
  if (!Number.isFinite(steps) || steps > 16384) return
  const { width, height, color: colors, depth } = target
  const count = Math.max(1, steps)
  for (let step = 0; step <= count; step++) {
    const t = step / count
    const px = Math.floor(x0 + (x1 - x0) * t)
    const py = Math.floor(y0 + (y1 - y0) * t)
    if (px < 0 || py < 0 || px >= width || py >= height) continue
    const index = py * width + px
    if (depthTest && z0 + (z1 - z0) * t - bias > depth[index]) continue
    colors[index] = color
  }
}

export interface DepthRange {
  min: number
  max: number
  /** Number of covered (finite-depth) pixels. */
  count: number
}

export function depthRange(depth: Float32Array): DepthRange {
  let min = Infinity
  let max = -Infinity
  let count = 0
  for (let index = 0; index < depth.length; index++) {
    const value = depth[index]
    if (value === Infinity) continue
    if (value < min) min = value
    if (value > max) max = value
    count++
  }
  return count === 0 ? { min: 0, max: 1, count } : { min, max, count }
}

export const DEPTH_NEAR_LEVEL = 244
export const DEPTH_FAR_LEVEL = 52

/** Grey level for a depth value normalized over the visible range: near is bright, far is dark. */
export function depthLevel(z: number, range: DepthRange): number {
  const span = range.max - range.min
  const t = span > 0 ? Math.min(1, Math.max(0, (z - range.min) / span)) : 0
  return Math.round(DEPTH_NEAR_LEVEL + (DEPTH_FAR_LEVEL - DEPTH_NEAR_LEVEL) * t)
}

/** Writes a normalized grayscale Depth Map of `depth` into `out`; empty pixels receive `background`. */
export function writeDepthMap(depth: Float32Array, out: Uint32Array, background: number): DepthRange {
  const range = depthRange(depth)
  const span = range.max - range.min
  const scale = span > 0 ? (DEPTH_FAR_LEVEL - DEPTH_NEAR_LEVEL) / span : 0
  for (let index = 0; index < depth.length; index++) {
    const value = depth[index]
    if (value === Infinity) {
      out[index] = background
      continue
    }
    const level = Math.round(DEPTH_NEAR_LEVEL + (value - range.min) * scale)
    out[index] = packColor((level << 16) | (level << 8) | level)
  }
  return range
}

export interface ScreenTriangle {
  a: ScreenPoint
  b: ScreenPoint
  c: ScreenPoint
  owner: number
}

export interface TriangleSample {
  px: number
  py: number
  /** Signed doubled screen area of `(A, B, C)` before any orientation swap; `< 0` means front-facing. */
  area2: number
  frontFacing: boolean
  degenerate: boolean
  /** `E0 = E(B→C)`, `E1 = E(C→A)`, `E2 = E(A→B)` at the pixel center. */
  edges: [number, number, number]
  topLeft: [boolean, boolean, boolean]
  edgePass: [boolean, boolean, boolean]
  covered: boolean
  /** Barycentric weights for the original `A`, `B`, `C`. */
  barycentric: [number, number, number]
  z: number
}

/** Evaluates exactly the same coverage and depth expression as `rasterizeTriangle` at one pixel center. */
export function sampleTriangle(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint, px: number, py: number): TriangleSample {
  const ax = snapSubpixel(a.x); const ay = snapSubpixel(a.y)
  let bx = snapSubpixel(b.x); let by = snapSubpixel(b.y); let bz = b.z
  let cx = snapSubpixel(c.x); let cy = snapSubpixel(c.y); let cz = c.z
  const area2 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const swapped = area2 > 0
  if (swapped) {
    [bx, cx] = [cx, bx];
    [by, cy] = [cy, by];
    [bz, cz] = [cz, bz]
  }
  const x = px + 0.5
  const y = py + 0.5
  const edges: [number, number, number] = [
    edgeFunction(bx, by, cx, cy, x, y),
    edgeFunction(cx, cy, ax, ay, x, y),
    edgeFunction(ax, ay, bx, by, x, y),
  ]
  const topLeft: [boolean, boolean, boolean] = [isTopLeft(bx, by, cx, cy), isTopLeft(cx, cy, ax, ay), isTopLeft(ax, ay, bx, by)]
  const edgePass = edges.map((value, index) => value > 0 || (value === 0 && topLeft[index])) as [boolean, boolean, boolean]
  const degenerate = area2 === 0
  const area = Math.abs(area2)
  const weights = degenerate ? [0, 0, 0] : edges.map(value => value / area)
  const barycentric: [number, number, number] = swapped ? [weights[0], weights[2], weights[1]] : [weights[0], weights[1], weights[2]]
  const z = degenerate ? Infinity : (edges[0] * a.z + edges[1] * bz + edges[2] * cz) / area
  return {
    px, py, area2, frontFacing: area2 < 0, degenerate, edges, topLeft, edgePass,
    covered: !degenerate && edgePass.every(Boolean), barycentric, z,
  }
}

export interface ProbeFragment {
  /** Draw-order index into the probed triangle list. */
  index: number
  owner: number
  z: number
  sample: TriangleSample
  /** Whether this fragment passed the depth test (or painted, when depth testing is disabled) when it arrived. */
  painted: boolean
}

export interface PixelProbe {
  px: number
  py: number
  fragments: ProbeFragment[]
  /** Draw-order index of the fragment that owns the final pixel, or `-1`. */
  winner: number
  winnerOwner: number
}

/** Replays the Z-buffer decisions for one pixel without touching any framebuffer. */
export function probePixel(triangles: readonly ScreenTriangle[], px: number, py: number, depthTest = true): PixelProbe {
  const stored = new Float32Array([Infinity])
  const fragments: ProbeFragment[] = []
  let winner = -1
  triangles.forEach((triangle, index) => {
    const sample = sampleTriangle(triangle.a, triangle.b, triangle.c, px, py)
    if (!sample.covered) return
    const painted = !depthTest || sample.z < stored[0]
    if (painted) {
      stored[0] = sample.z
      winner = index
    }
    fragments.push({ index, owner: triangle.owner, z: sample.z, sample, painted })
  })
  return { px, py, fragments, winner, winnerOwner: winner === -1 ? -1 : triangles[winner].owner }
}

export interface RasterTrace {
  width: number
  height: number
  /** Visited pixel indices (`py * width + px`) in row-major order across the union bounding box. */
  pixels: Int32Array
  /** Triangle list index owning each visited pixel, or `-1` when no triangle covers it. */
  owners: Int16Array
  /** How many triangles cover each visited pixel (always `0` or `1` for well-formed shared edges). */
  coverage: Uint8Array
}

/** Precomputes the pixel-by-pixel scan used by the zoomed step-by-step triangle rasterization view. */
export function createRasterTrace(triangles: readonly ScreenTriangle[], width: number, height: number): RasterTrace {
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity
  for (const { a, b, c } of triangles) {
    for (const point of [a, b, c]) {
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
      minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y)
    }
  }
  const x0 = Math.max(0, Math.ceil(minX - 0.5))
  const x1 = Math.min(width - 1, Math.floor(maxX - 0.5))
  const y0 = Math.max(0, Math.ceil(minY - 0.5))
  const y1 = Math.min(height - 1, Math.floor(maxY - 0.5))
  const count = x1 >= x0 && y1 >= y0 ? (x1 - x0 + 1) * (y1 - y0 + 1) : 0
  const pixels = new Int32Array(count)
  const owners = new Int16Array(count).fill(-1)
  const coverage = new Uint8Array(count)
  let step = 0
  for (let py = y0; py <= y1 && count > 0; py++) {
    for (let px = x0; px <= x1; px++) {
      pixels[step] = py * width + px
      triangles.forEach((triangle, index) => {
        if (!sampleTriangle(triangle.a, triangle.b, triangle.c, px, py).covered) return
        coverage[step]++
        if (owners[step] === -1) owners[step] = index
      })
      step++
    }
  }
  return { width, height, pixels, owners, coverage }
}
