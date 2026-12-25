import { describe, expect, it } from 'vitest'
import { BARNSLEY_FERN, BOX_SHAPES } from '../constants'
import { THEORETICAL_DIMENSION, boxCount, boxDimension } from './boxCounting'
import { coastlineContours, georgiaCoastline, norwayCoastline } from './coastlineData'
import { CANONICAL_RULERS_KM, contourLengthKm, dividerWalk, resolutionFloorKm, richardson } from './coastlines'
import {
  barnsleyFern, chaosGame, mulberry32, normalizeProbabilities, pascalOdd, polygonVertices, sierpinskiTriangles,
} from './ifs'
import { TRIANGLE_AREA, kochSnowflake, polygonArea, snowflakeArea, snowflakePerimeter, snowflakeSegments } from './koch'

const chord = (points: readonly (readonly [number, number])[]) =>
  Math.hypot(points.at(-1)![0] - points[0][0], points.at(-1)![1] - points[0][1])

describe('Natural Earth coastlines', () => {
  it('bundles both coasts with nearly equal ~240 km chords', () => {
    expect(chord(georgiaCoastline.points)).toBeCloseTo(242.2, 0)
    expect(chord(norwayCoastline.points)).toBeCloseTo(234.6, 0)
    expect(georgiaCoastline.from.lat).toBeCloseTo(41.52, 1)
    expect(georgiaCoastline.to.lat).toBeCloseTo(43.39, 1)
    expect(norwayCoastline.from.lat).toBeCloseTo(60.39, 1)
    expect(norwayCoastline.to.lat).toBeCloseTo(62.47, 1)
  })

  it('places every divider exactly one ruler from the previous one', () => {
    for (const contour of coastlineContours) {
      const walk = dividerWalk(contour.points, 25)
      expect(walk.dividers).toHaveLength(walk.steps + 1)
      for (let index = 1; index < walk.dividers.length; index++) {
        const [ax, ay] = walk.dividers[index - 1]
        const [bx, by] = walk.dividers[index]
        expect(Math.hypot(bx - ax, by - ay)).toBeCloseTo(25, 6)
      }
      expect(walk.remainderKm).toBeLessThan(25)
      expect(walk.totalKm).toBeCloseTo(walk.steps * 25 + walk.remainderKm, 9)
    }
  })

  it('grows across the canonical rulers down to each resolution floor, never past the contour length', () => {
    for (const contour of coastlineContours) {
      const floor = resolutionFloorKm(contour.points)
      const totals = CANONICAL_RULERS_KM.filter(ruler => ruler >= floor).map(ruler => dividerWalk(contour.points, ruler).totalKm)
      expect(totals).toEqual([...totals].sort((a, b) => a - b))
      expect(dividerWalk(contour.points, 0.5).totalKm).toBeLessThanOrEqual(contourLengthKm(contour.points))
    }
  })

  it('measures Norway longer and with a steeper Richardson slope than Georgia', () => {
    const georgia = richardson(georgiaCoastline.points)
    const norway = richardson(norwayCoastline.points)
    expect(georgia.floorKm).toBeCloseTo(5.1, 1)
    expect(norway.floorKm).toBeCloseTo(3.1, 1)
    expect(georgia.dimension).toBeCloseTo(1.033, 2)
    expect(norway.dimension).toBeCloseTo(1.478, 2)
    expect(dividerWalk(norwayCoastline.points, 10).totalKm).toBeGreaterThan(5 * dividerWalk(georgiaCoastline.points, 10).totalKm)
    expect(georgia.samples.filter(sample => !sample.valid).map(sample => sample.rulerKm)).toEqual([4])
  })
})

describe('Koch snowflake', () => {
  it.each([0, 1, 2, 3, 4, 5])('has 3·4ⁿ equal segments, growing perimeter, and bounded area at n = %i', n => {
    const outline = kochSnowflake(n)
    expect(outline).toHaveLength(snowflakeSegments(n) + 1)
    const perimeter = contourLengthKm(outline)
    expect(perimeter).toBeCloseTo(snowflakePerimeter(n), 9)
    expect(polygonArea(outline)).toBeCloseTo(snowflakeArea(n), 9)
    expect(snowflakeArea(n)).toBeLessThan(1.6 * TRIANGLE_AREA)
  })

  it('counts 3, 12, 48, 192, 768 segments', () => {
    expect([0, 1, 2, 3, 4].map(snowflakeSegments)).toEqual([3, 12, 48, 192, 768])
  })
})

describe('box counting', () => {
  it.each(BOX_SHAPES)('estimates the dimension of the %s within 0.01', shape => {
    expect(Math.abs(boxDimension(shape).dimension - THEORETICAL_DIMENSION[shape])).toBeLessThan(0.01)
  })

  it('counts the gasket exactly 3^k boxes on a 2^k grid', () => {
    expect([4, 8, 16, 32].map(gridN => boxCount('sierpinski', gridN))).toEqual([9, 27, 81, 243])
    expect(boxCount('square', 16)).toBe(256)
  })
})

describe('IFS engine', () => {
  it('replays the same points for the same seed', () => {
    const random = mulberry32(42)
    const first = [random(), random()]
    expect([0, 1].map(mulberry32(42))).toEqual(first)
    const options = { vertices: 3, ratio: 0.5, rule: 'any' as const, points: 2000, seed: 7 }
    expect(chaosGame(options)).toEqual(chaosGame(options))
    expect(chaosGame({ ...options, seed: 8 }).xs).not.toEqual(chaosGame(options).xs)
    expect(barnsleyFern(BARNSLEY_FERN, 2000, 42)).toEqual(barnsleyFern(BARNSLEY_FERN, 2000, 42))
  })

  it('keeps Chaos Game points in the gasket and honors vertex rules', () => {
    const run = chaosGame({ vertices: 3, ratio: 0.5, rule: 'any', points: 4000, seed: 3 })
    const [a, b, c] = polygonVertices(3)
    const holes = sierpinskiTriangles([a, b, c], 1)
    const inMiddleHole = (x: number, y: number) => {
      const side = (p: readonly number[], q: readonly number[]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])
      const [ab, bc, ca] = [holes[0][1], holes[1][2], holes[2][0]]
      return side(ab, bc) > 1e-6 && side(bc, ca) > 1e-6 && side(ca, ab) > 1e-6
    }
    expect([...run.xs].some((x, index) => inMiddleHole(x, run.ys[index]))).toBe(false)

    const noRepeat = chaosGame({ vertices: 4, ratio: 0.5, rule: 'no-repeat', points: 500, seed: 1 }).picks
    expect(noRepeat.some((pick, index) => index > 0 && pick === noRepeat[index - 1])).toBe(false)
    const noAdjacent = chaosGame({ vertices: 5, ratio: 0.5, rule: 'no-adjacent', points: 500, seed: 1 }).picks
    expect(noAdjacent.some((pick, index) => index > 0 && [1, 4].includes(Math.abs(pick - noAdjacent[index - 1])))).toBe(false)
  })

  it('grows the canonical Barnsley Fern inside its known bounds', () => {
    const fern = barnsleyFern(BARNSLEY_FERN, 20_000, 42)
    expect(Math.min(...fern.ys)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...fern.ys)).toBeLessThan(10)
    expect(Math.min(...fern.xs)).toBeGreaterThan(-2.2)
    expect(Math.max(...fern.xs)).toBeLessThan(2.7)
    expect(normalizeProbabilities([1, 1, 2, 0])).toEqual([0.25, 0.25, 0.5, 0])
    expect(normalizeProbabilities([0, 0])).toEqual([0.5, 0.5])
  })

  it('matches Pascal parity with Lucas’ theorem and subdivides into 3^depth triangles', () => {
    let row = [1n]
    for (let n = 0; n < 32; n++) {
      row.forEach((value, k) => expect(pascalOdd(n, k)).toBe(value % 2n === 1n))
      row = [1n, ...row.slice(1).map((value, k) => value + row[k]), 1n]
    }
    expect(sierpinskiTriangles([[0, 0], [1, 0], [0.5, 1]], 4)).toHaveLength(81)
  })
})
