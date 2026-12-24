import type { Point } from './coastlines'

export const KOCH_MAX_ITERATION = 5
export const TRIANGLE_AREA = Math.sqrt(3) / 4

/** Replaces each segment's middle third with two sides of an equilateral bump turned by `angle` from the segment. */
function subdivide(points: readonly Point[], angle: number): Point[] {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const result: Point[] = [points[0]]
  for (let index = 1; index < points.length; index++) {
    const [ax, ay] = points[index - 1]
    const [bx, by] = points[index]
    const tx = (bx - ax) / 3
    const ty = (by - ay) / 3
    result.push(
      [ax + tx, ay + ty],
      [ax + tx + tx * cos - ty * sin, ay + ty + tx * sin + ty * cos],
      [ax + 2 * tx, ay + 2 * ty],
      [bx, by],
    )
  }
  return result
}

/** Open Koch curve from `(0, 0)` to `(1, 0)` bulging upward: `4ⁿ` segments. */
export function kochCurve(iterations: number): Point[] {
  let points: Point[] = [[0, 0], [1, 0]]
  for (let step = 0; step < iterations; step++) points = subdivide(points, Math.PI / 3)
  return points
}

/**
 * Closed Koch snowflake outline (first vertex repeated at the end) from a unit equilateral triangle, listed
 * counter-clockwise with the bumps turned outward: `3 · 4ⁿ` segments.
 */
export function kochSnowflake(iterations: number): Point[] {
  let points: Point[] = [[0, 0], [1, 0], [0.5, Math.sqrt(3) / 2], [0, 0]]
  for (let step = 0; step < iterations; step++) points = subdivide(points, -Math.PI / 3)
  return points
}

export function snowflakeSegments(iterations: number): number {
  return 3 * 4 ** iterations
}

export function snowflakePerimeter(iterations: number): number {
  return 3 * (4 / 3) ** iterations
}

/** `A₀ · (1 + 3/5 · (1 − (4/9)ⁿ))`, approaching `8/5 · A₀` without ever reaching it. */
export function snowflakeArea(iterations: number): number {
  return TRIANGLE_AREA * (1 + 0.6 * (1 - (4 / 9) ** iterations))
}

/** Shoelace area of a closed outline whose first vertex is repeated at the end. */
export function polygonArea(points: readonly Point[]): number {
  let twice = 0
  for (let index = 1; index < points.length; index++) {
    twice += points[index - 1][0] * points[index][1] - points[index][0] * points[index - 1][1]
  }
  return Math.abs(twice) / 2
}
