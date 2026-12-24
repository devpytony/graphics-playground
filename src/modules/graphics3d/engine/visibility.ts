import { cameraMatrices, composeSRT, multiply, transformPoint } from '../math/mat4'
import type { CameraMatrices, Mat4, Rotation, Size, TriangleGrid, Vec3, VertexIndex } from '../types'
import { cubeRotation } from './camera'
import { CUBE_FACES, CUBE_VERTICES, hexToRgb, mixRgb, scaleRgb } from './geometry'
import { PIPELINE_CAMERA, classifyFaces, projectCube, type FaceVisibility } from './pipeline'
import { REFERENCE_VIEWPORT } from './frame'
import {
  Framebuffer, type PixelProbe, type ScreenTriangle, isTopLeft, packColor, probePixel, rasterizeTriangle, sampleTriangle, snapSubpixel,
} from './rasterizer'

/** Culling and depth views share the pipeline camera and the fixed `400 × 300` reference frame. */
export const VISIBILITY_CAMERA = PIPELINE_CAMERA
export const VISIBILITY_FRAME: Size = REFERENCE_VIEWPORT

export function visibilityMatrices(): CameraMatrices {
  return cameraMatrices(VISIBILITY_CAMERA, VISIBILITY_FRAME.width / VISIBILITY_FRAME.height)
}

function coverageCount(triangles: readonly ScreenTriangle[], size: Size): number {
  const target = new Framebuffer(size.width, size.height)
  let covered = 0
  for (const { a, b, c, owner } of triangles) {
    covered += rasterizeTriangle(target, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 0, owner, false)
  }
  return covered
}

/* ---------------------------------------------------------------- Back-face Culling */

export type CullStatus = 'kept' | 'culled' | 'drawn'

export interface CullingFace extends FaceVisibility {
  /** `kept` front face, `culled` back face, or `drawn` back face (culling OFF, later hidden by the Z-buffer). */
  status: CullStatus
}

export interface CullingReport {
  faces: CullingFace[]
  front: number
  back: number
  /** Triangles handed to the rasterizer. */
  triangles: number
  /** Covered pixel samples of all rasterized triangles (fragments tested against the Z-buffer). */
  fragments: number
  /** The same count with the opposite culling setting, for the savings readout. */
  otherFragments: number
}

export function cullingReport(rotation: Rotation, cull: boolean): CullingReport {
  const model = cubeRotation(rotation)
  const camera = visibilityMatrices()
  const faces = classifyFaces(model, camera, VISIBILITY_FRAME).map(face => ({
    ...face,
    status: (face.front ? 'kept' : cull ? 'culled' : 'drawn') as CullStatus,
  }))
  const front = faces.filter(face => face.front).length
  const fragmentsWith = (mode: boolean) => coverageCount(projectCube(model, camera, VISIBILITY_FRAME, mode ? 'back' : 'none'), VISIBILITY_FRAME)
  return {
    faces,
    front,
    back: 6 - front,
    triangles: cull ? front * 2 : 12,
    fragments: fragmentsWith(cull),
    otherFragments: fragmentsWith(!cull),
  }
}

/* ---------------------------------------------------------------- Triangle Rasterization */

export interface GridCorner {
  x: number
  y: number
  z: number
  vertex: VertexIndex
}

export interface TriangleSplit {
  grid: TriangleGrid
  /** Index into `CUBE_FACES` of the most camera-facing face. */
  face: number
  /** Face corners `a, b, c, d` (quad order) in zoomed grid pixels (`y-down`); `a` and `c` sit on pixel centers. */
  corners: [GridCorner, GridCorner, GridCorner, GridCorner]
  /** `T0 = (a, b, c)` with owner `0` and `T1 = (a, c, d)` with owner `1`, both screen-CCW (front-facing, `area2 < 0`). */
  triangles: [ScreenTriangle, ScreenTriangle]
  /** Triangle whose directed diagonal edge satisfies the top-left rule (`T0: c → a` is `E1`, `T1: a → c` is `E2`). */
  diagonalOwner: 0 | 1
  /** Final owner per pixel (`-1`, `0`, `1`) written by the real `rasterizeTriangle`, row-major from the top-left. */
  owners: Int8Array
  /** Scan indices of pixel centers lying strictly inside the shared diagonal. */
  ties: number[]
  counts: [number, number]
  /** Pixel centers strictly inside the quad that no triangle covers (`0` with the top-left rule). */
  gaps: number
  /** Pixels covered by both triangles (`0` with the top-left rule). */
  overdraw: number
}

/** Grid cells kept free around the fitted face. */
const GRID_MARGIN = 1.25

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y) [x, y] = [y, x % y]
  return x
}

function cross2(o: GridCorner, p: GridCorner, q: GridCorner): number {
  return (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x)
}

/** Strictly convex and visually screen-CCW (every corner turn is negative because `y` points down). */
function convexScreenCCW(quad: readonly GridCorner[]): boolean {
  return quad.every((corner, index) => cross2(corner, quad[(index + 1) % 4], quad[(index + 2) % 4]) < 0)
}

/** Most camera-facing face of the rotated cube. */
export function facingFace(rotation: Rotation): number {
  const faces = classifyFaces(cubeRotation(rotation), visibilityMatrices(), VISIBILITY_FRAME)
  return faces.reduce((best, face) => (face.dot > faces[best].dot ? face.index : best), 0)
}

/**
 * Projects the most camera-facing face, fits it uniformly into the zoomed grid, and snaps the diagonal endpoints
 * `a` and `c` to pixel centers so the shared diagonal provably crosses pixel centers (exact `E = 0` ties). Among the
 * `3 × 3` candidate centers around each endpoint it prefers `gcd(|Δx|, |Δy|) >= 3` (at least two interior ties) with a
 * slanted diagonal and the smallest displacement; `b` and `d` keep their sub-pixel positions (snapped to `1/256`).
 */
export function triangleSplit(rotation: Rotation, grid: TriangleGrid): TriangleSplit {
  const face = facingFace(rotation)
  const camera = visibilityMatrices()
  const model = cubeRotation(rotation)
  const mvp = multiply(camera.viewProjection, model)
  const projected = CUBE_FACES[face].quad.map(vertex => {
    const [x, y, z, w] = transformPoint(mvp, CUBE_VERTICES[vertex])
    return { x: (x / w + 1) * 0.5 * VISIBILITY_FRAME.width, y: (1 - y / w) * 0.5 * VISIBILITY_FRAME.height, z: (z / w + 1) * 0.5, vertex }
  })
  const xs = projected.map(point => point.x)
  const ys = projected.map(point => point.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const width = Math.max(...xs) - minX
  const height = Math.max(...ys) - minY
  const scale = (grid - GRID_MARGIN * 2) / Math.max(width, height, 1e-9)
  const offsetX = (grid - width * scale) / 2
  const offsetY = (grid - height * scale) / 2
  const fitted = projected.map(point => ({
    x: snapSubpixel(offsetX + (point.x - minX) * scale),
    y: snapSubpixel(offsetY + (point.y - minY) * scale),
    z: point.z,
    vertex: point.vertex,
  }))

  const centersNear = (corner: GridCorner) => {
    const baseX = Math.floor(corner.x)
    const baseY = Math.floor(corner.y)
    const candidates: GridCorner[] = []
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = baseX + dx + 0.5
        const y = baseY + dy + 0.5
        if (x < 0.5 || y < 0.5 || x > grid - 0.5 || y > grid - 0.5) continue
        candidates.push({ ...corner, x, y })
      }
    }
    return candidates
  }

  const [a0, b, c0, d] = fitted
  let best: { quad: GridCorner[]; tier: number; cost: number } | null = null
  for (const a of centersNear(a0)) {
    for (const c of centersNear(c0)) {
      const quad = [a, b, c, d]
      if (!convexScreenCCW(quad)) continue
      const dx = c.x - a.x
      const dy = c.y - a.y
      const divisor = gcd(dx, dy)
      const tier = dx !== 0 && dy !== 0 ? (divisor >= 3 ? 0 : divisor === 2 ? 1 : 2) : 3
      const cost = (a.x - a0.x) ** 2 + (a.y - a0.y) ** 2 + (c.x - c0.x) ** 2 + (c.y - c0.y) ** 2
      if (!best || tier < best.tier || (tier === best.tier && cost < best.cost)) best = { quad, tier, cost }
    }
  }
  const corners = (best?.quad ?? fitted) as TriangleSplit['corners']
  const [a, , c] = corners
  const triangles: TriangleSplit['triangles'] = [
    { a: corners[0], b: corners[1], c: corners[2], owner: 0 },
    { a: corners[0], b: corners[2], c: corners[3], owner: 1 },
  ]

  const target = new Framebuffer(grid, grid)
  target.clear(0)
  for (const triangle of triangles) {
    rasterizeTriangle(target, triangle.a.x, triangle.a.y, triangle.a.z, triangle.b.x, triangle.b.y, triangle.b.z,
      triangle.c.x, triangle.c.y, triangle.c.z, packColor(triangle.owner + 1), triangle.owner, false)
  }
  const owners = Int8Array.from(target.owner)
  const counts: [number, number] = [0, 0]
  let gaps = 0
  let overdraw = 0
  for (let py = 0; py < grid; py++) {
    for (let px = 0; px < grid; px++) {
      const owner = owners[py * grid + px]
      if (owner === 0 || owner === 1) counts[owner]++
      const covered = triangles.map(({ a: p, b: q, c: r }) => sampleTriangle(p, q, r, px, py).covered)
      if (covered[0] && covered[1]) overdraw++
      const x = px + 0.5
      const y = py + 0.5
      const inside = corners.every((corner, index) => {
        const next = corners[(index + 1) % 4]
        return (next.x - corner.x) * (y - corner.y) - (next.y - corner.y) * (x - corner.x) < 0
      })
      if (inside && !covered[0] && !covered[1]) gaps++
    }
  }

  const ties: number[] = []
  const divisor = gcd(c.x - a.x, c.y - a.y)
  for (let k = 1; k < divisor; k++) {
    const x = a.x + ((c.x - a.x) * k) / divisor
    const y = a.y + ((c.y - a.y) * k) / divisor
    ties.push(Math.floor(y) * grid + Math.floor(x))
  }
  ties.sort((left, right) => left - right)

  return {
    grid,
    face,
    corners,
    triangles,
    diagonalOwner: isTopLeft(c.x, c.y, a.x, a.y) ? 0 : 1,
    owners,
    ties,
    counts,
    gaps,
    overdraw,
  }
}

export function scanPixel(grid: number, index: number): { x: number; y: number } {
  return { x: index % grid, y: Math.floor(index / grid) }
}

export function scanIndex(grid: number, pixel: { x: number; y: number }): number {
  return pixel.y * grid + pixel.x
}

/** Next shared-diagonal tie after scan index `after` (cycling), or `null` when the diagonal crosses no pixel center. */
export function nextTie(split: TriangleSplit, after: number): number | null {
  if (!split.ties.length) return null
  return split.ties.find(index => index > after) ?? split.ties[0]
}

export type DiagonalRelation = 'tie' | 'vertex' | 'side'

/** Where a pixel center lies relative to the shared diagonal `a → c`. */
export function diagonalRelation(split: TriangleSplit, pixel: { x: number; y: number }): DiagonalRelation {
  const [a, , c] = split.corners
  const x = pixel.x + 0.5
  const y = pixel.y + 0.5
  if ((x === a.x && y === a.y) || (x === c.x && y === c.y)) return 'vertex'
  return split.ties.includes(scanIndex(split.grid, pixel)) ? 'tie' : 'side'
}

/* ---------------------------------------------------------------- Depth Buffer */

export interface DepthCube {
  name: string
  tone: string
  center: Vec3
  rotation: Rotation
  scale: number
  faceRgb: readonly number[]
}

const FACE_TONES = [1, 0.8, 1.2, 0.66, 0.9, 0.55]

function faceTones(hex: string): number[] {
  const base = hexToRgb(hex)
  return FACE_TONES.map(tone => (tone > 1 ? mixRgb(base, 0xffffff, tone - 1) : scaleRgb(base, tone)))
}

/** Two interpenetrating cubes drawn in the order `A → B`: B overwrites A wherever A is nearer when the Z-buffer is off. */
export const DEPTH_CUBES: readonly [DepthCube, DepthCube] = [
  { name: 'Cube A', tone: 'Blue', center: [-0.45, -0.1, 0.3], rotation: { rx: 0, ry: 0, rz: 0 }, scale: 0.9, faceRgb: faceTones('#58a8ef') },
  { name: 'Cube B', tone: 'Amber', center: [0.45, 0.12, -0.3], rotation: { rx: 24, ry: 20, rz: 14 }, scale: 0.9, faceRgb: faceTones('#ffc284') },
]

/** Owners `0..11` belong to Cube A and `12..23` to Cube B. */
export const DEPTH_OWNER_BASE = [0, 12] as const

export function depthCubeModels(rotation: Rotation): [Mat4, Mat4] {
  const scene = cubeRotation(rotation)
  const local = (cube: DepthCube) => composeSRT({
    ...cube.rotation, sx: cube.scale, sy: cube.scale, sz: cube.scale, tx: cube.center[0], ty: cube.center[1], tz: cube.center[2],
  })
  return [multiply(scene, local(DEPTH_CUBES[0])), multiply(scene, local(DEPTH_CUBES[1]))]
}

/** Screen triangles of both cubes in draw order (back faces culled) in the fixed `400 × 300` frame. */
export function depthTriangles(rotation: Rotation): ScreenTriangle[] {
  const camera = visibilityMatrices()
  const [modelA, modelB] = depthCubeModels(rotation)
  return [
    ...projectCube(modelA, camera, VISIBILITY_FRAME, 'back', DEPTH_OWNER_BASE[0]),
    ...projectCube(modelB, camera, VISIBILITY_FRAME, 'back', DEPTH_OWNER_BASE[1]),
  ]
}

export function depthCubeOf(owner: number): 0 | 1 | -1 {
  if (owner < 0) return -1
  return owner < DEPTH_OWNER_BASE[1] ? 0 : 1
}

export interface DepthAnalysis {
  /** Pixels covered by both cubes. */
  overlap: number
  /** Overlap pixels where Cube A is nearer (exactly the pixels corrupted without the Z-buffer). */
  aNearer: number
  bNearer: number
  /** Pixels whose final owner differs between Z-buffer ON and OFF. */
  errors: number
  /** Default probe: the `A`-nearer overlap pixel closest to the centroid of that region. */
  probe: { x: number; y: number } | null
}

function rasterize(triangles: readonly ScreenTriangle[], depthTest: boolean): Framebuffer {
  const target = new Framebuffer(VISIBILITY_FRAME.width, VISIBILITY_FRAME.height)
  target.clear(0)
  for (const { a, b, c, owner } of triangles) rasterizeTriangle(target, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 0, owner, depthTest)
  return target
}

export function analyzeDepth(rotation: Rotation): DepthAnalysis {
  const triangles = depthTriangles(rotation)
  const onlyA = rasterize(triangles.filter(triangle => depthCubeOf(triangle.owner) === 0), true)
  const onlyB = rasterize(triangles.filter(triangle => depthCubeOf(triangle.owner) === 1), true)
  const on = rasterize(triangles, true)
  const off = rasterize(triangles, false)
  const { width } = VISIBILITY_FRAME
  let overlap = 0
  let aNearer = 0
  let errors = 0
  let sumX = 0
  let sumY = 0
  const front: number[] = []
  for (let index = 0; index < on.owner.length; index++) {
    if (on.owner[index] !== off.owner[index]) errors++
    if (onlyA.owner[index] === -1 || onlyB.owner[index] === -1) continue
    overlap++
    if (onlyA.depth[index] < onlyB.depth[index]) {
      aNearer++
      front.push(index)
      sumX += index % width
      sumY += Math.floor(index / width)
    }
  }
  let probe: DepthAnalysis['probe'] = null
  if (front.length) {
    const cx = sumX / front.length
    const cy = sumY / front.length
    let bestDistance = Infinity
    for (const index of front) {
      const x = index % width
      const y = Math.floor(index / width)
      const distance = (x - cx) ** 2 + (y - cy) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        probe = { x, y }
      }
    }
  }
  return { overlap, aNearer, bNearer: overlap - aNearer, errors, probe }
}

export interface DepthProbeFragment {
  cube: 0 | 1
  z: number
  /** Whether the fragment passed the depth test (or simply painted, with the Z-buffer off) when it arrived. */
  painted: boolean
}

export interface DepthProbe {
  pixel: { x: number; y: number }
  /** Nearest covering fragment of each cube, `null` when the cube misses the pixel. */
  cubes: [DepthProbeFragment | null, DepthProbeFragment | null]
  /** Cube that owns the final pixel, or `-1` for the background. */
  winner: 0 | 1 | -1
  /** Cube that is geometrically nearest, or `-1` for the background. */
  nearest: 0 | 1 | -1
  probe: PixelProbe
}

export function probeDepth(rotation: Rotation, pixel: { x: number; y: number }, zbuffer: boolean): DepthProbe {
  const probe = probePixel(depthTriangles(rotation), pixel.x, pixel.y, zbuffer)
  const cubes: DepthProbe['cubes'] = [null, null]
  for (const fragment of probe.fragments) {
    const cube = depthCubeOf(fragment.owner) as 0 | 1
    const current = cubes[cube]
    if (!current || fragment.z < current.z) cubes[cube] = { cube, z: fragment.z, painted: fragment.painted }
  }
  const covered = cubes.filter((fragment): fragment is DepthProbeFragment => fragment !== null)
  const nearest = covered.length ? covered.reduce((left, right) => (right.z < left.z ? right : left)).cube : -1
  return { pixel, cubes, winner: depthCubeOf(probe.winnerOwner), nearest, probe }
}
