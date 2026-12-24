import { lookAt, mat4, multiply, transformPointInto, translation } from '../math/mat4'
import { add, cross, dot, normalize, scale, sub } from '../math/vec'
import type { CameraMatrices, CameraSpec, ClipPlane, Mat4, Pose, Projection, Size, Vec3, Vec4, VertexIndex } from '../types'
import { ALL_PLANES_MASK, HomogeneousClipper, type PlaneTest, clipTests, outcode } from './clipper'
import { CUBE_FACES, CUBE_TRIANGLES, CUBE_VERTICES, type CubeFace, type CubeTriangle, facesOfVertex } from './geometry'
import { type PixelProbe, type ProbeFragment, type ScreenTriangle, type TriangleSample, probePixel, sampleTriangle } from './rasterizer'

/** Logical viewport used for reproducible pipeline pixel coordinates (`px`, `py`) in URLs and readouts. */
export const REFERENCE_VIEWPORT: Size = { width: 400, height: 300 }

export const DEFAULT_POSE: Pose = { rx: 22, ry: -32, rz: 8, sx: 1, sy: 1, sz: 1, tx: 0, ty: 0, tz: 0 }

export const PIPELINE_CAMERA: CameraSpec = {
  eye: [0, 0, 6],
  target: [0, 0, 0],
  up: [0, 1, 0],
  projection: 'perspective',
  fovY: 45,
  orthoHalfHeight: 2.6,
  near: 1,
  far: 20,
}

export interface PipelineStage {
  step: number
  short: string
  title: string
}

export const PIPELINE_STAGES: readonly PipelineStage[] = [
  { step: 0, short: 'Local', title: 'Local Space' },
  { step: 1, short: 'World', title: 'World Space' },
  { step: 2, short: 'View', title: 'View Space' },
  { step: 3, short: 'Clip', title: 'Clip Space' },
  { step: 4, short: 'Clip Test', title: 'Clipping Test' },
  { step: 5, short: '/w NDC', title: 'Divide by w (NDC)' },
  { step: 6, short: 'Screen', title: 'Screen Space' },
  { step: 7, short: 'Pixel', title: 'Triangle & Pixel Ownership' },
]

export const LAST_PIPELINE_STEP = PIPELINE_STAGES.length - 1

/** The traced camera: `PIPELINE_CAMERA` with the selected projection, always rendered into the `400 × 300` frame. */
export function pipelineCamera(projection: Projection): CameraSpec {
  return projection === PIPELINE_CAMERA.projection ? PIPELINE_CAMERA : { ...PIPELINE_CAMERA, projection }
}

/** Step 7 loupe: an `11 × 11` window of real framebuffer pixels centered on the inspected pixel. */
export const LOUPE_RADIUS = 5
export const LOUPE_SIZE = LOUPE_RADIUS * 2 + 1

/**
 * Copies the `LOUPE_SIZE²` pixels around `(cx, cy)` from a packed color buffer into `out` (row-major, `y-down`);
 * cells outside the frame receive `outside`.
 */
export function copyLoupe(color: Uint32Array, width: number, height: number, cx: number, cy: number, out: Uint32Array, outside: number): void {
  for (let row = 0; row < LOUPE_SIZE; row++) {
    const y = cy - LOUPE_RADIUS + row
    for (let col = 0; col < LOUPE_SIZE; col++) {
      const x = cx - LOUPE_RADIUS + col
      out[row * LOUPE_SIZE + col] = x >= 0 && y >= 0 && x < width && y < height ? color[y * width + x] : outside
    }
  }
}

const FACE_COUNT = CUBE_FACES.length
const TRIANGLE_COUNT = CUBE_TRIANGLES.length
/** A clipped triangle fans into at most `MAX_CLIPPED_VERTICES - 2` screen triangles. */
const MAX_SCREEN_TRIANGLES = TRIANGLE_COUNT * 7
const FACE_CORNER_A = Int32Array.from(CUBE_FACES.map(({ quad }) => quad[0]))
const FACE_CORNER_B = Int32Array.from(CUBE_FACES.map(({ quad }) => quad[1]))
const FACE_CORNER_C = Int32Array.from(CUBE_FACES.map(({ quad }) => quad[2]))
const FACE_CORNER_D = Int32Array.from(CUBE_FACES.map(({ quad }) => quad[3]))
const TRIANGLE_VERTICES = Int32Array.from(CUBE_TRIANGLES.flatMap(({ vertices }) => vertices))
const CUBE_COORDINATES = Float64Array.from(CUBE_VERTICES.flat())

export type CullMode = 'none' | 'back'

/**
 * Allocation-free cube setup shared by the software renderer and the diagnostics: `p_view = (V · M) · p`,
 * `p_clip = P · p_view`, per-face back-face classification, six-plane homogeneous clipping, `/w`, and viewport mapping.
 */
export class CubeProjector {
  readonly view = new Float64Array(8 * 4)
  readonly clip = new Float64Array(8 * 4)
  readonly outcodes = new Int32Array(8)
  readonly faceFront = new Uint8Array(FACE_COUNT)
  readonly faceDot = new Float64Array(FACE_COUNT)
  /** Screen triangles as `ax, ay, az, bx, by, bz, cx, cy, cz` (pixels, depth in `[0, 1]`). */
  readonly screen = new Float64Array(MAX_SCREEN_TRIANGLES * 9)
  /** Cube triangle index (`0..11`) for every emitted screen triangle. */
  readonly triangleOf = new Int32Array(MAX_SCREEN_TRIANGLES)
  count = 0
  private readonly clipper = new HomogeneousClipper()

  /** Transforms the eight cube vertices and classifies faces; returns `false` when the whole cube is outside one plane. */
  transform(modelView: Mat4, projection: Mat4, orthographic: boolean): boolean {
    const { view, clip, outcodes } = this
    let common = ALL_PLANES_MASK
    for (let vertex = 0; vertex < 8; vertex++) {
      const offset = vertex * 4
      transformPointInto(modelView, CUBE_COORDINATES[vertex * 3], CUBE_COORDINATES[vertex * 3 + 1], CUBE_COORDINATES[vertex * 3 + 2], view, offset)
      transformPointInto(projection, view[offset], view[offset + 1], view[offset + 2], clip, offset)
      outcodes[vertex] = outcode(clip[offset], clip[offset + 1], clip[offset + 2], clip[offset + 3])
      common &= outcodes[vertex]
    }
    for (let face = 0; face < FACE_COUNT; face++) {
      const a = FACE_CORNER_A[face] * 4
      const b = FACE_CORNER_B[face] * 4
      const c = FACE_CORNER_C[face] * 4
      const d = FACE_CORNER_D[face] * 4
      const ux = view[b] - view[a]; const uy = view[b + 1] - view[a + 1]; const uz = view[b + 2] - view[a + 2]
      const vx = view[c] - view[a]; const vy = view[c + 1] - view[a + 1]; const vz = view[c + 2] - view[a + 2]
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      let value: number
      if (orthographic) {
        value = nz
      } else {
        const cx = (view[a] + view[b] + view[c] + view[d]) * 0.25
        const cy = (view[a + 1] + view[b + 1] + view[c + 1] + view[d + 1]) * 0.25
        const cz = (view[a + 2] + view[b + 2] + view[c + 2] + view[d + 2]) * 0.25
        value = -(nx * cx + ny * cy + nz * cz)
      }
      this.faceDot[face] = value
      this.faceFront[face] = value > 0 ? 1 : 0
    }
    return common === 0
  }

  /** Emits clipped screen triangles for all (or front-facing) cube triangles into `screen`. */
  project(viewport: Size, cull: CullMode): number {
    const { clip, outcodes, screen, triangleOf, clipper } = this
    const width = viewport.width
    const height = viewport.height
    let count = 0
    for (let triangle = 0; triangle < TRIANGLE_COUNT; triangle++) {
      if (cull === 'back' && this.faceFront[triangle >> 1] === 0) continue
      const ia = TRIANGLE_VERTICES[triangle * 3]
      const ib = TRIANGLE_VERTICES[triangle * 3 + 1]
      const ic = TRIANGLE_VERTICES[triangle * 3 + 2]
      const codeA = outcodes[ia]
      const codeB = outcodes[ib]
      const codeC = outcodes[ic]
      if ((codeA & codeB & codeC) !== 0) continue
      let polygon: Float64Array
      let vertices: number
      const input = clipper.input
      for (let corner = 0; corner < 3; corner++) {
        const source = TRIANGLE_VERTICES[triangle * 3 + corner] * 4
        input[corner * 4] = clip[source]
        input[corner * 4 + 1] = clip[source + 1]
        input[corner * 4 + 2] = clip[source + 2]
        input[corner * 4 + 3] = clip[source + 3]
      }
      if ((codeA | codeB | codeC) === 0) {
        polygon = input
        vertices = 3
      } else {
        vertices = clipper.clip(3, codeA | codeB | codeC)
        polygon = clipper.output
        if (vertices < 3) continue
      }
      for (let fan = 1; fan < vertices - 1; fan++) {
        const out = count * 9
        writeScreen(polygon, 0, screen, out, width, height)
        writeScreen(polygon, fan, screen, out + 3, width, height)
        writeScreen(polygon, fan + 1, screen, out + 6, width, height)
        triangleOf[count] = triangle
        count++
      }
    }
    this.count = count
    return count
  }
}

function writeScreen(polygon: Float64Array, vertex: number, out: Float64Array, offset: number, width: number, height: number): void {
  const base = vertex * 4
  const w = polygon[base + 3]
  out[offset] = (polygon[base] / w + 1) * 0.5 * width
  out[offset + 1] = (1 - polygon[base + 1] / w) * 0.5 * height
  out[offset + 2] = (polygon[base + 2] / w + 1) * 0.5
}

export function modelViewMatrix(camera: CameraMatrices, model: Mat4, out: Mat4 = mat4()): Mat4 {
  return multiply(camera.view, model, out)
}

/** Projects one cube into screen triangles; `owner = ownerBase + triangle index`. */
export function projectCube(model: Mat4, camera: CameraMatrices, viewport: Size, cull: CullMode = 'none', ownerBase = 0): ScreenTriangle[] {
  const projector = new CubeProjector()
  projector.transform(modelViewMatrix(camera, model), camera.projection, camera.spec.projection === 'orthographic')
  const count = projector.project(viewport, cull)
  return Array.from({ length: count }, (_, index) => {
    const s = projector.screen
    const o = index * 9
    return {
      a: { x: s[o], y: s[o + 1], z: s[o + 2] },
      b: { x: s[o + 3], y: s[o + 4], z: s[o + 5] },
      c: { x: s[o + 6], y: s[o + 7], z: s[o + 8] },
      owner: ownerBase + projector.triangleOf[index],
    }
  })
}

export interface VertexTrace {
  vertex: VertexIndex
  local: Vec3
  world: Vec3
  view: Vec3
  /** Distance in front of the camera, `-z_view`. */
  depth: number
  clip: Vec4
  tests: PlaneTest[]
  inside: boolean
  failing: ClipPlane[]
  /** `null` when `w <= 0` (the vertex is at or behind the camera plane and cannot be divided). */
  ndc: Vec3 | null
  /** Screen position (`y-down`) when the vertex survives clipping, otherwise `null`. */
  screen: { x: number; y: number; z: number } | null
  pixel: { px: number; py: number } | null
}

export function traceVertex(vertex: VertexIndex, model: Mat4, camera: CameraMatrices, viewport: Size = REFERENCE_VIEWPORT): VertexTrace {
  const local = CUBE_VERTICES[vertex]
  const scratch = new Float64Array(12)
  transformPointInto(model, local[0], local[1], local[2], scratch, 0)
  transformPointInto(modelViewMatrix(camera, model), local[0], local[1], local[2], scratch, 4)
  transformPointInto(camera.projection, scratch[4], scratch[5], scratch[6], scratch, 8)
  const world: Vec3 = [scratch[0], scratch[1], scratch[2]]
  const view: Vec3 = [scratch[4], scratch[5], scratch[6]]
  const clip: Vec4 = [scratch[8], scratch[9], scratch[10], scratch[11]]
  const tests = clipTests(clip)
  const failing = tests.filter(test => !test.pass).map(test => test.plane)
  const inside = failing.length === 0
  const w = clip[3]
  const ndc: Vec3 | null = w > 0 ? [clip[0] / w, clip[1] / w, clip[2] / w] : null
  const screen = inside && ndc
    ? { x: (ndc[0] + 1) * 0.5 * viewport.width, y: (1 - ndc[1]) * 0.5 * viewport.height, z: (ndc[2] + 1) * 0.5 }
    : null
  const pixel = screen
    ? { px: Math.min(viewport.width - 1, Math.floor(screen.x)), py: Math.min(viewport.height - 1, Math.floor(screen.y)) }
    : null
  return { vertex, local, world, view, depth: -view[2], clip, tests, inside, failing, ndc, screen, pixel }
}

export interface CameraBasis {
  eye: Vec3
  right: Vec3
  up: Vec3
  /** Unit vector pointing from the target back toward the eye (`+Z_view`). */
  back: Vec3
}

export function cameraBasis(spec: CameraSpec): CameraBasis {
  const back = normalize(sub(spec.eye, spec.target))
  let right = normalize(cross(spec.up, back))
  if (right[0] === 0 && right[1] === 0 && right[2] === 0) right = normalize(cross([0, 0, -1], back))
  return { eye: spec.eye, right, up: cross(back, right), back }
}

export function viewToWorld(basis: CameraBasis, point: Vec3): Vec3 {
  return add(add(add(basis.eye, scale(basis.right, point[0])), scale(basis.up, point[1])), scale(basis.back, point[2]))
}

/**
 * Intersection `P′` of a vertex projection ray with the projection plane `z_view = -distance`:
 * perspective rays converge through the eye, orthographic rays stay parallel to the view axis.
 */
export function projectOntoPlane(view: Vec3, distance: number, orthographic: boolean): Vec3 {
  if (orthographic) return [view[0], view[1], -distance]
  const factor = distance / Math.max(1e-9, -view[2])
  return [view[0] * factor, view[1] * factor, -distance]
}

export interface FaceVisibility {
  index: number
  face: CubeFace
  normalWorld: Vec3
  centerWorld: Vec3
  /** `eye - center` in perspective; the camera's `+Z_view` axis in orthographic. */
  viewVector: Vec3
  dot: number
  front: boolean
  /** Signed doubled screen area of the face's first triangle (`< 0` front-facing), or `null` if any corner has `w <= 0`. */
  screenArea2: number | null
}

/** Perspective-correct 3D back-face test cross-checked against the 2D signed screen area. */
export function classifyFaces(model: Mat4, camera: CameraMatrices, viewport: Size = REFERENCE_VIEWPORT): FaceVisibility[] {
  const worldPoints = CUBE_VERTICES.map(local => {
    const out = new Float64Array(4)
    transformPointInto(model, local[0], local[1], local[2], out, 0)
    return [out[0], out[1], out[2]] as Vec3
  })
  const traces = CUBE_VERTICES.map((_, index) => traceVertex(index as VertexIndex, model, camera, viewport))
  const basis = cameraBasis(camera.spec)
  const orthographic = camera.spec.projection === 'orthographic'
  return CUBE_FACES.map((face, index) => {
    const [a, b, c, d] = face.quad.map(vertex => worldPoints[vertex])
    const normalWorld = normalize(cross(sub(b, a), sub(c, a)))
    const centerWorld: Vec3 = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4]
    const viewVector = orthographic ? basis.back : sub(camera.spec.eye, centerWorld)
    const value = dot(normalWorld, viewVector)
    const [ta, tb, tc] = face.triangles[0].map(vertex => traces[vertex])
    const projectable = [ta, tb, tc].every(trace => trace.clip[3] > 0)
    const screenOf = (trace: VertexTrace) => ({
      x: (trace.clip[0] / trace.clip[3] + 1) * 0.5 * viewport.width,
      y: (1 - trace.clip[1] / trace.clip[3]) * 0.5 * viewport.height,
    })
    let screenArea2: number | null = null
    if (projectable) {
      const [sa, sb, sc] = [screenOf(ta), screenOf(tb), screenOf(tc)]
      screenArea2 = (sb.x - sa.x) * (sc.y - sa.y) - (sb.y - sa.y) * (sc.x - sa.x)
    }
    return { index, face, normalWorld, centerWorld, viewVector, dot: value, front: value > 0, screenArea2 }
  })
}

export type OwnershipStatus = 'owned' | 'clipped' | 'hidden-corner'

export interface OwnershipReport {
  status: OwnershipStatus
  /** Chosen front-facing triangle `T` containing the vertex. */
  triangle: CubeTriangle | null
  face: FaceVisibility | null
  /** Front-facing vertex suggested when the selected one is a hidden corner. */
  suggestedVertex: VertexIndex | null
  pixel: { px: number; py: number } | null
  triangles: ScreenTriangle[]
  probe: PixelProbe | null
  sample: TriangleSample | null
  /** Whether `T` won the Z-buffer at the selected pixel. */
  ownsPixel: boolean
  competitors: ProbeFragment[]
}

function pickTriangle(vertex: VertexIndex, faces: readonly FaceVisibility[]): { triangle: CubeTriangle; face: FaceVisibility } | null {
  for (const faceIndex of facesOfVertex(vertex)) {
    const face = faces[faceIndex]
    if (!face.front) continue
    const triangle = CUBE_TRIANGLES.find(candidate => candidate.face === faceIndex && candidate.vertices.includes(vertex))
    if (triangle) return { triangle, face }
  }
  return null
}

function screenTrianglesFor(triangles: readonly ScreenTriangle[], triangleIndex: number) {
  return triangles.filter(triangle => triangle.owner === triangleIndex)
}

/**
 * Step 7: chooses a front-facing triangle containing the vertex, a pixel inside it (by default near the vertex where a
 * back face also lies behind it), and replays the edge-function and Z-buffer decisions at that pixel.
 */
export function inspectOwnership(
  vertex: VertexIndex,
  model: Mat4,
  camera: CameraMatrices,
  viewport: Size = REFERENCE_VIEWPORT,
  requestedPixel?: { px: number; py: number } | null,
): OwnershipReport {
  const faces = classifyFaces(model, camera, viewport)
  const trace = traceVertex(vertex, model, camera, viewport)
  const triangles = projectCube(model, camera, viewport, 'none')
  const empty = { triangles, probe: null, sample: null, ownsPixel: false, competitors: [] as ProbeFragment[] }
  const choice = pickTriangle(vertex, faces)
  if (!choice) {
    const suggested = ([6, 7, 5, 2, 4, 3, 1, 0] as VertexIndex[]).find(candidate => pickTriangle(candidate, faces)) ?? null
    return { status: 'hidden-corner', triangle: null, face: null, suggestedVertex: suggested, pixel: null, ...empty }
  }
  if (!trace.inside) {
    return { status: 'clipped', triangle: choice.triangle, face: choice.face, suggestedVertex: null, pixel: null, ...empty }
  }
  const pieces = screenTrianglesFor(triangles, choice.triangle.index)
  const owns = (px: number, py: number) => probePixel(triangles, px, py).winnerOwner === choice.triangle.index
  const inBounds = (px: number, py: number) => px >= 0 && py >= 0 && px < viewport.width && py < viewport.height
  const pixel = requestedPixel && inBounds(requestedPixel.px, requestedPixel.py)
    ? requestedPixel
    : defaultOwnershipPixel(vertex, choice.triangle, pieces, model, camera, viewport, owns)
  const probe = probePixel(triangles, pixel.px, pixel.py)
  const sample = pieces.length > 0
    ? pieces.map(piece => sampleTriangle(piece.a, piece.b, piece.c, pixel.px, pixel.py)).find(candidate => candidate.covered)
      ?? sampleTriangle(pieces[0].a, pieces[0].b, pieces[0].c, pixel.px, pixel.py)
    : null
  return {
    status: 'owned',
    triangle: choice.triangle,
    face: choice.face,
    suggestedVertex: null,
    pixel,
    triangles,
    probe,
    sample,
    ownsPixel: probe.winnerOwner === choice.triangle.index,
    competitors: probe.fragments.filter(fragment => fragment.owner !== choice.triangle.index),
  }
}

/**
 * Default Step 7 pixel: `0.5 · Vk + 0.25 · (other two corners)` (or the clipped piece centroid when a corner is
 * clipped), moved to the nearest pixel that the triangle actually owns.
 */
function defaultOwnershipPixel(
  vertex: VertexIndex,
  triangle: CubeTriangle,
  pieces: readonly ScreenTriangle[],
  model: Mat4,
  camera: CameraMatrices,
  viewport: Size,
  owns: (px: number, py: number) => boolean,
): { px: number; py: number } {
  const corners = triangle.vertices.map(index => traceVertex(index, model, camera, viewport).screen)
  const own = traceVertex(vertex, model, camera, viewport).screen ?? { x: viewport.width / 2, y: viewport.height / 2 }
  let target: { x: number; y: number }
  if (corners.every(Boolean)) {
    const others = triangle.vertices.flatMap((index, corner) => index === vertex ? [] : [corners[corner]!])
    target = { x: 0.5 * own.x + 0.25 * (others[0].x + others[1].x), y: 0.5 * own.y + 0.25 * (others[0].y + others[1].y) }
  } else {
    const points = pieces.flatMap(({ a, b, c }) => [a, b, c])
    const center = points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 })
    target = { x: 0.5 * (own.x + center.x), y: 0.5 * (own.y + center.y) }
  }
  const start = { px: Math.floor(target.x), py: Math.floor(target.y) }
  const inBounds = (px: number, py: number) => px >= 0 && py >= 0 && px < viewport.width && py < viewport.height
  for (let radius = 0; radius <= 24; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue
        if (inBounds(start.px + dx, start.py + dy) && owns(start.px + dx, start.py + dy)) return { px: start.px + dx, py: start.py + dy }
      }
    }
  }
  let best: { px: number; py: number } | null = null
  let bestDistance = Infinity
  for (const { a, b, c } of pieces) {
    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)))
    const maxX = Math.min(viewport.width - 1, Math.ceil(Math.max(a.x, b.x, c.x)))
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)))
    const maxY = Math.min(viewport.height - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const distance = (px - start.px) ** 2 + (py - start.py) ** 2
        if (distance < bestDistance && owns(px, py)) {
          best = { px, py }
          bestDistance = distance
        }
      }
    }
  }
  return best ?? { px: Math.min(viewport.width - 1, Math.max(0, start.px)), py: Math.min(viewport.height - 1, Math.max(0, start.py)) }
}

/** Eye distance on `+Z` for `Object vs Camera`; the camera looks exactly down `-Z` so both paths stay bit-identical. */
export const RELATIVE_EYE_Z = 6

export interface RelativeMotionSetup {
  model: Mat4
  camera: CameraSpec
}

/**
 * `Object vs Camera`: shifting the cube by `+Δz` or the camera by `-Δz` yields the same `V · M`. `Δz` is rounded to
 * `float32` first so both matrix paths perform exactly representable arithmetic.
 */
export function relativeMotion(rotationModel: Mat4, dz: number, base: CameraSpec, action: 'cube' | 'camera'): RelativeMotionSetup {
  const shift = Math.fround(dz)
  if (action === 'cube') {
    return { model: multiply(translation(0, 0, shift), rotationModel), camera: { ...base, eye: [0, 0, RELATIVE_EYE_Z], target: [0, 0, 0] } }
  }
  return { model: rotationModel, camera: { ...base, eye: [0, 0, RELATIVE_EYE_Z - shift], target: [0, 0, -shift] } }
}

export interface FrameDifference {
  /** Largest absolute difference of any color channel. */
  maxDelta: number
  differingPixels: number
}

export function frameDifference(a: Uint32Array, b: Uint32Array): FrameDifference {
  let maxDelta = 0
  let differingPixels = 0
  const length = Math.min(a.length, b.length)
  for (let index = 0; index < length; index++) {
    const x = a[index]
    const y = b[index]
    if (x === y) continue
    differingPixels++
    for (let shift = 0; shift < 32; shift += 8) {
      const delta = Math.abs(((x >>> shift) & 255) - ((y >>> shift) & 255))
      if (delta > maxDelta) maxDelta = delta
    }
  }
  return { maxDelta, differingPixels: differingPixels + Math.abs(a.length - b.length) }
}
