/*
 * Richardson's divider method: walk a ruler of fixed length along a contour, placing each new divider at the first
 * point of the path that lies exactly one ruler length from the previous one.
 */
import { fitLine } from './fit'

export type Point = readonly [number, number]

export const CANONICAL_RULERS_KM = [100, 60, 40, 25, 15, 10, 6, 4] as const
export const RULER_LIMITS = { min: 2, max: 100, default: 25 } as const

export interface DividerWalk {
  rulerKm: number
  steps: number
  /** Straight distance from the last divider to the end of the contour. */
  remainderKm: number
  totalKm: number
  /** Start point followed by the end of every full ruler step. */
  dividers: Point[]
}

export function dividerWalk(points: readonly Point[], rulerKm: number): DividerWalk {
  if (points.length < 2 || !(rulerKm > 0)) throw new RangeError('A divider walk needs a path and a positive ruler.')
  const dividers: Point[] = [points[0]]
  let [dx, dy] = points[0]
  let [ax, ay] = points[0]
  for (let segment = 0; segment < points.length - 1;) {
    const [bx, by] = points[segment + 1]
    if (Math.hypot(bx - dx, by - dy) < rulerKm) {
      // The whole segment stays inside the ruler's circle (a disk is convex).
      ax = bx
      ay = by
      segment++
      continue
    }
    const vx = bx - ax
    const vy = by - ay
    const wx = ax - dx
    const wy = ay - dy
    const a = vx * vx + vy * vy
    const b = 2 * (vx * wx + vy * wy)
    const c = wx * wx + wy * wy - rulerKm * rulerKm
    const t = Math.min(1, (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a))
    dx = ax + t * vx
    dy = ay + t * vy
    ax = dx
    ay = dy
    dividers.push([dx, dy])
  }
  const [endX, endY] = points[points.length - 1]
  const steps = dividers.length - 1
  const remainderKm = Math.hypot(endX - dx, endY - dy)
  return { rulerKm, steps, remainderKm, totalKm: steps * rulerKm + remainderKm, dividers }
}

function segmentLengths(points: readonly Point[]): number[] {
  return points.slice(1).map(([x, y], index) => Math.hypot(x - points[index][0], y - points[index][1]))
}

export function contourLengthKm(points: readonly Point[]): number {
  return segmentLengths(points).reduce((sum, length) => sum + length, 0)
}

/** Below about two vertex spacings the map has no finer detail to measure. */
export function resolutionFloorKm(points: readonly Point[]): number {
  const lengths = segmentLengths(points).sort((a, b) => a - b)
  const middle = lengths.length >> 1
  const median = lengths.length % 2 ? lengths[middle] : (lengths[middle - 1] + lengths[middle]) / 2
  return Math.max(2, 2 * median)
}

export interface Richardson {
  floorKm: number
  /** One walk per canonical ruler; `valid` rulers are at least the resolution floor. */
  samples: { rulerKm: number; totalKm: number; valid: boolean }[]
  /** Fit of `ln L` against `ln(1/s)` over the valid rulers. */
  slope: number
  intercept: number
  /** Richardson dimension `D = 1 + slope`. */
  dimension: number
}

export function richardson(points: readonly Point[], rulers: readonly number[] = CANONICAL_RULERS_KM): Richardson {
  const floorKm = resolutionFloorKm(points)
  const samples = rulers.map(rulerKm => ({ rulerKm, totalKm: dividerWalk(points, rulerKm).totalKm, valid: rulerKm >= floorKm }))
  const valid = samples.filter(sample => sample.valid)
  const fit = fitLine(valid.map(sample => Math.log(1 / sample.rulerKm)), valid.map(sample => Math.log(sample.totalKm)))
  return { floorKm, samples, slope: fit.slope, intercept: fit.intercept, dimension: 1 + fit.slope }
}
