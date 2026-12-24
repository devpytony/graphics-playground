/*
 * Exact box counting of four reference shapes in the unit square. A box is occupied when a segment crosses its
 * interior with positive length, or a solid triangle overlaps it with positive area, so grid-line touches never count.
 */
import type { Point } from './coastlines'
import { fitLine } from './fit'
import { sierpinskiTriangles } from './ifs'
import { kochCurve } from './koch'

export type BoxShape = 'line' | 'koch' | 'sierpinski' | 'square'

export const BOX_SHAPES: readonly BoxShape[] = ['line', 'koch', 'sierpinski', 'square']
export const GRID_SIZES = [4, 8, 16, 32, 64] as const

export const BOX_SHAPE_LABELS: Record<BoxShape, string> = {
  line: 'Line',
  koch: 'Koch Curve',
  sierpinski: 'Sierpiński Triangle',
  square: 'Filled Square',
}

export const THEORETICAL_DIMENSION: Record<BoxShape, number> = {
  line: 1,
  koch: Math.log(4) / Math.log(3),
  sierpinski: Math.log(3) / Math.log(2),
  square: 2,
}

export type ShapeGeometry =
  | { kind: 'segments'; points: Point[] }
  | { kind: 'triangles'; triangles: [Point, Point, Point][] }
  | { kind: 'square'; min: number; max: number }

const SIERPINSKI_DEPTH = 6

export function shapeGeometry(shape: BoxShape): ShapeGeometry {
  switch (shape) {
    case 'line':
      return { kind: 'segments', points: [[0.03, 0.11], [0.97, 0.87]] }
    case 'koch':
      return { kind: 'segments', points: kochCurve(5).map(([x, y]) => [0.01 + 0.98 * x, 0.3 + 0.98 * y]) }
    case 'sierpinski':
      // A right isosceles gasket (the Pascal mod 2 shape) aligns with the dyadic grid.
      return { kind: 'triangles', triangles: sierpinskiTriangles([[0, 0], [1, 0], [0, 1]], SIERPINSKI_DEPTH) }
    case 'square':
      return { kind: 'square', min: 0, max: 1 }
  }
}

/** Length parameter range of segment `a→b` inside the box, by Liang–Barsky clipping. */
function segmentOverlap([ax, ay]: Point, [bx, by]: Point, x0: number, y0: number, size: number): number {
  let t0 = 0
  let t1 = 1
  const dx = bx - ax
  const dy = by - ay
  for (const [p, q] of [[-dx, ax - x0], [dx, x0 + size - ax], [-dy, ay - y0], [dy, y0 + size - ay]]) {
    if (p === 0) {
      if (q <= 0) return 0
      continue
    }
    const t = q / p
    if (p < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 >= t1) return 0
  }
  return (t1 - t0) * Math.hypot(dx, dy)
}

/** Separating-axis test for a triangle and a box with positive-area overlap. */
function triangleOverlaps(triangle: readonly Point[], x0: number, y0: number, size: number): boolean {
  const box: Point[] = [[x0, y0], [x0 + size, y0], [x0 + size, y0 + size], [x0, y0 + size]]
  const axes: Point[] = [[1, 0], [0, 1]]
  for (let index = 0; index < 3; index++) {
    const [ax, ay] = triangle[index]
    const [bx, by] = triangle[(index + 1) % 3]
    axes.push([ay - by, bx - ax])
  }
  return axes.every(([nx, ny]) => {
    const project = (points: readonly Point[]) => points.map(([x, y]) => x * nx + y * ny)
    const a = project(triangle)
    const b = project(box)
    const epsilon = 1e-12
    return Math.max(...a) > Math.min(...b) + epsilon && Math.max(...b) > Math.min(...a) + epsilon
  })
}

/** Occupancy flags in row-major order with row `0` at the bottom. */
export function occupiedBoxes(shape: BoxShape, gridN: number): Uint8Array {
  const geometry = shapeGeometry(shape)
  const size = 1 / gridN
  const occupied = new Uint8Array(gridN * gridN)
  if (geometry.kind === 'square') {
    for (let row = 0; row < gridN; row++) {
      for (let column = 0; column < gridN; column++) {
        const overlapX = Math.min(geometry.max, (column + 1) * size) - Math.max(geometry.min, column * size)
        const overlapY = Math.min(geometry.max, (row + 1) * size) - Math.max(geometry.min, row * size)
        if (overlapX > 0 && overlapY > 0) occupied[row * gridN + column] = 1
      }
    }
    return occupied
  }
  const parts = geometry.kind === 'triangles'
    ? geometry.triangles
    : geometry.points.slice(1).map((point, index) => [geometry.points[index], point])
  const cell = (value: number) => Math.min(gridN - 1, Math.max(0, Math.floor(value * gridN)))
  for (const part of parts) {
    const xs = part.map(point => point[0])
    const ys = part.map(point => point[1])
    for (let row = cell(Math.min(...ys)); row <= cell(Math.max(...ys)); row++) {
      for (let column = cell(Math.min(...xs)); column <= cell(Math.max(...xs)); column++) {
        const index = row * gridN + column
        if (occupied[index]) continue
        const hit = geometry.kind === 'triangles'
          ? triangleOverlaps(part, column * size, row * size, size)
          : segmentOverlap(part[0], part[1], column * size, row * size, size) > 1e-12
        if (hit) occupied[index] = 1
      }
    }
  }
  return occupied
}

export function boxCount(shape: BoxShape, gridN: number): number {
  return occupiedBoxes(shape, gridN).reduce((sum, flag) => sum + flag, 0)
}

export interface BoxDimension {
  samples: { gridN: number; count: number }[]
  /** Slope of `ln N_boxes` against `ln gridN`. */
  dimension: number
  intercept: number
}

const dimensions = new Map<BoxShape, BoxDimension>()

export function boxDimension(shape: BoxShape): BoxDimension {
  const cached = dimensions.get(shape)
  if (cached) return cached
  const samples = GRID_SIZES.map(gridN => ({ gridN, count: boxCount(shape, gridN) }))
  const fit = fitLine(samples.map(sample => Math.log(sample.gridN)), samples.map(sample => Math.log(sample.count)))
  const result = { samples, dimension: fit.slope, intercept: fit.intercept }
  dimensions.set(shape, result)
  return result
}
