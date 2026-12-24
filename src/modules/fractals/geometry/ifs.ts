/*
 * Deterministic IFS random iteration shared by the Chaos Game and the Barnsley Fern, plus the two exact
 * constructions of the Sierpinski Triangle it is compared with.
 */
import type { Point } from './coastlines'

/** Small, fast 32-bit PRNG; the same seed always yields the same sequence in every engine. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** `x' = a·x + b·y + e`, `y' = c·x + d·y + f`. */
export interface AffineMap {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

export interface IfsRun {
  xs: Float32Array
  ys: Float32Array
  /** Index of the map that produced each point. */
  picks: Uint8Array
}

const BURN_IN = 20

export function runIfs(
  maps: readonly AffineMap[],
  choose: (previous: number) => number,
  count: number,
  start: Point,
): IfsRun {
  const xs = new Float32Array(count)
  const ys = new Float32Array(count)
  const picks = new Uint8Array(count)
  let [x, y] = start
  let previous = -1
  for (let index = -BURN_IN; index < count; index++) {
    previous = choose(previous)
    const { a, b, c, d, e, f } = maps[previous]
    const nextX = a * x + b * y + e
    y = c * x + d * y + f
    x = nextX
    if (index >= 0) {
      xs[index] = x
      ys[index] = y
      picks[index] = previous
    }
  }
  return { xs, ys, picks }
}

export type VertexRule = 'any' | 'no-repeat' | 'no-adjacent'

export const CHAOS_LIMITS = {
  vertices: { min: 3, max: 6 },
  ratio: { min: 0.25, max: 0.75 },
  points: { min: 500, max: 60_000 },
  seed: { min: 1, max: 999_999 },
} as const

/** Regular polygon on the unit circle; odd polygons point up, even ones rest on a flat side. */
export function polygonVertices(count: number): Point[] {
  const offset = Math.PI / 2 + (count % 2 === 0 ? Math.PI / count : 0)
  return Array.from({ length: count }, (_, index) => {
    const angle = offset + index * 2 * Math.PI / count
    return [Math.cos(angle), Math.sin(angle)]
  })
}

function allowedVertices(count: number, rule: VertexRule, previous: number): number[] {
  const all = Array.from({ length: count }, (_, index) => index)
  if (previous < 0 || rule === 'any') return all
  if (rule === 'no-repeat') return all.filter(index => index !== previous)
  return all.filter(index => index !== (previous + 1) % count && index !== (previous + count - 1) % count)
}

export interface ChaosOptions {
  vertices: number
  /** Fraction of the way moved toward the chosen vertex. */
  ratio: number
  rule: VertexRule
  points: number
  seed: number
}

export function chaosGame({ vertices, ratio, rule, points, seed }: ChaosOptions): IfsRun {
  const corners = polygonVertices(vertices)
  const maps = corners.map(([x, y]) => ({ a: 1 - ratio, b: 0, c: 0, d: 1 - ratio, e: ratio * x, f: ratio * y }))
  const random = mulberry32(seed)
  const allowed = [-1, ...corners.keys()].map(previous => allowedVertices(vertices, rule, previous))
  return runIfs(maps, previous => {
    const choices = allowed[previous + 1]
    return choices[Math.floor(random() * choices.length)]
  }, points, [0, 0])
}

export interface FernMap extends AffineMap {
  p: number
}

export const FERN_LABELS = ['Stem', 'Main fronds', 'Left leaflet', 'Right leaflet'] as const

export const BARNSLEY_FERN: readonly FernMap[] = [
  { a: 0, b: 0, c: 0, d: 0.16, e: 0, f: 0, p: 0.01 },
  { a: 0.85, b: 0.04, c: -0.04, d: 0.85, e: 0, f: 1.6, p: 0.85 },
  { a: 0.2, b: -0.26, c: 0.23, d: 0.22, e: 0, f: 1.6, p: 0.07 },
  { a: -0.15, b: 0.28, c: 0.26, d: 0.24, e: 0, f: 0.44, p: 0.07 },
]

/** Probabilities scaled to sum to `1`; if all weights are zero every map is equally likely. */
export function normalizeProbabilities(weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return weights.map(weight => total > 0 ? weight / total : 1 / weights.length)
}

export function barnsleyFern(maps: readonly FernMap[], points: number, seed: number): IfsRun {
  const random = mulberry32(seed)
  const cumulative: number[] = []
  normalizeProbabilities(maps.map(map => map.p)).reduce((sum, p) => {
    cumulative.push(sum + p)
    return sum + p
  }, 0)
  return runIfs(maps, () => {
    const value = random()
    const index = cumulative.findIndex(limit => value < limit)
    return index < 0 ? maps.length - 1 : index
  }, points, [0, 0])
}

/** The `3^depth` solid triangles left after removing middle triangles `depth` times. */
export function sierpinskiTriangles(corners: readonly [Point, Point, Point], depth: number): [Point, Point, Point][] {
  const middle = ([ax, ay]: Point, [bx, by]: Point): Point => [(ax + bx) / 2, (ay + by) / 2]
  let triangles: [Point, Point, Point][] = [[...corners]]
  for (let level = 0; level < depth; level++) {
    triangles = triangles.flatMap(([a, b, c]) => {
      const ab = middle(a, b)
      const bc = middle(b, c)
      const ca = middle(c, a)
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c]] as [Point, Point, Point][]
    })
  }
  return triangles
}

/** Whether the binomial coefficient `C(row, k)` is odd (Lucas' theorem for `p = 2`). */
export function pascalOdd(row: number, k: number): boolean {
  return (row & k) === k
}
