import type { ClipPlane, Vec4 } from '../types'

export const CLIP_EPS = 1e-6
export const CLIP_PLANES: readonly ClipPlane[] = ['Left', 'Right', 'Bottom', 'Top', 'Near', 'Far']
export const NEAR_PLANE_MASK = 1 << 4
export const ALL_PLANES_MASK = 0b111111
/** A triangle clipped by six planes gains at most one vertex per plane. */
export const MAX_CLIPPED_VERTICES = 9

const INEQUALITIES: Record<ClipPlane, string> = {
  Left: '-w ≤ x',
  Right: 'x ≤ w',
  Bottom: '-w ≤ y',
  Top: 'y ≤ w',
  Near: '-w ≤ z',
  Far: 'z ≤ w',
}

/** Signed distance to plane `index` in homogeneous clip space; inside when `>= 0`. */
export function planeDistance(index: number, x: number, y: number, z: number, w: number): number {
  switch (index) {
    case 0: return w + x
    case 1: return w - x
    case 2: return w + y
    case 3: return w - y
    case 4: return w + z
    default: return w - z
  }
}

export interface PlaneTest {
  plane: ClipPlane
  inequality: string
  /** Signed margin (`w + x`, `w - x`, ...); negative values fail. */
  margin: number
  pass: boolean
}

export function clipTests(clip: Vec4): PlaneTest[] {
  const [x, y, z, w] = clip
  return CLIP_PLANES.map((plane, index) => {
    const margin = planeDistance(index, x, y, z, w)
    return { plane, inequality: INEQUALITIES[plane], margin, pass: margin >= 0 }
  })
}

/** Bit `i` is set when the point is outside plane `CLIP_PLANES[i]`. */
export function outcode(x: number, y: number, z: number, w: number): number {
  let code = 0
  for (let index = 0; index < 6; index++) {
    if (planeDistance(index, x, y, z, w) < 0) code |= 1 << index
  }
  return code
}

export function failingPlanes(clip: Vec4): ClipPlane[] {
  return clipTests(clip).filter(test => !test.pass).map(test => test.plane)
}

export function isInsideFrustum(clip: Vec4): boolean {
  return outcode(clip[0], clip[1], clip[2], clip[3]) === 0
}

function clipAgainstPlane(source: Float64Array, count: number, target: Float64Array, plane: number): number {
  let written = 0
  for (let index = 0; index < count; index++) {
    const a = index * 4
    const b = ((index + 1) % count) * 4
    const da = planeDistance(plane, source[a], source[a + 1], source[a + 2], source[a + 3])
    const db = planeDistance(plane, source[b], source[b + 1], source[b + 2], source[b + 3])
    const aInside = da >= -CLIP_EPS
    const bInside = db >= -CLIP_EPS
    if (aInside) {
      target[written * 4] = source[a]
      target[written * 4 + 1] = source[a + 1]
      target[written * 4 + 2] = source[a + 2]
      target[written * 4 + 3] = source[a + 3]
      written++
    }
    if (aInside !== bInside) {
      const t = da / (da - db)
      for (let component = 0; component < 4; component++) {
        target[written * 4 + component] = source[a + component] + (source[b + component] - source[a + component]) * t
      }
      written++
    }
  }
  return written
}

/**
 * Allocation-free homogeneous Sutherland–Hodgman clipper. Write `(x, y, z, w)` vertices into `input`,
 * call `clip`, then read the surviving polygon from `output`.
 */
export class HomogeneousClipper {
  readonly input: Float64Array
  output: Float64Array
  private readonly spare: Float64Array

  constructor(capacity = MAX_CLIPPED_VERTICES + 3) {
    this.input = new Float64Array(capacity * 4)
    this.spare = new Float64Array(capacity * 4)
    this.output = this.input
  }

  clip(count: number, planeMask = ALL_PLANES_MASK): number {
    let source = this.input
    let target = this.spare
    let remaining = count
    for (let plane = 0; plane < 6 && remaining > 0; plane++) {
      if ((planeMask & (1 << plane)) === 0) continue
      remaining = clipAgainstPlane(source, remaining, target, plane)
      const previous = source
      source = target
      target = previous
    }
    this.output = source
    return remaining
  }
}

export function clipPolygon(vertices: readonly Vec4[], planeMask = ALL_PLANES_MASK): Vec4[] {
  const clipper = new HomogeneousClipper(vertices.length + 6)
  vertices.forEach((vertex, index) => clipper.input.set(vertex, index * 4))
  const count = clipper.clip(vertices.length, planeMask)
  return Array.from({ length: count }, (_, index) => {
    const offset = index * 4
    const out = clipper.output
    return [out[offset], out[offset + 1], out[offset + 2], out[offset + 3]] as const
  })
}

/** Homogeneous Liang–Barsky segment clipping; returns the parametric range or `null` when rejected. */
export function clipSegmentRange(a: Vec4, b: Vec4, planeMask = ALL_PLANES_MASK): [number, number] | null {
  let enter = 0
  let exit = 1
  for (let plane = 0; plane < 6; plane++) {
    if ((planeMask & (1 << plane)) === 0) continue
    const da = planeDistance(plane, a[0], a[1], a[2], a[3])
    const db = planeDistance(plane, b[0], b[1], b[2], b[3])
    if (da < 0 && db < 0) return null
    if (da < 0) enter = Math.max(enter, da / (da - db))
    else if (db < 0) exit = Math.min(exit, da / (da - db))
    if (enter > exit) return null
  }
  return [enter, exit]
}

export function clipSegment(a: Vec4, b: Vec4, planeMask = ALL_PLANES_MASK): [Vec4, Vec4] | null {
  const range = clipSegmentRange(a, b, planeMask)
  if (!range) return null
  const at = (t: number): Vec4 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]
  return [at(range[0]), at(range[1])]
}
