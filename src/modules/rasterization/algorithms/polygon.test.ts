import { describe, expect, it } from 'vitest'
import type { Quadrilateral } from '../types'
import {
  clampVertexDrag, isValidQuadrilateral, polygonToRectangle, rectangleToPolygon, translatePolygon, translateRectangle,
} from './polygon'

const rectangle = { xMin: 8, yMin: 8, xMax: 24, yMax: 24 }
const square: Quadrilateral = [{ x: 8, y: 8 }, { x: 24, y: 8 }, { x: 24, y: 24 }, { x: 8, y: 24 }]
const trapezoid: Quadrilateral = [{ x: 7, y: 7 }, { x: 25, y: 7 }, { x: 21, y: 25 }, { x: 11, y: 25 }]
const minimum: Quadrilateral = [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]
const narrow: Quadrilateral = [{ x: 0, y: 0 }, { x: 1, y: 3 }, { x: 1, y: 7 }, { x: 0, y: 4 }]

describe('strict CCW quadrilateral guard', () => {
  it('accepts strictly convex windows including the exact length and area thresholds', () => {
    expect(isValidQuadrilateral(square, 32)).toBe(true)
    expect(isValidQuadrilateral(trapezoid, 32)).toBe(true)
    expect(isValidQuadrilateral(minimum, 16)).toBe(true)
    expect(isValidQuadrilateral(narrow, 16)).toBe(true)
    expect(isValidQuadrilateral([square[3], square[0], square[1], square[2]], 32)).toBe(true)
  })

  it('rejects insufficient area even with long edges, and short edges even with ample area', () => {
    expect(isValidQuadrilateral([{ x: 0, y: 0 }, { x: 1, y: 2 }, { x: 1, y: 5 }, { x: 0, y: 3 }], 16)).toBe(false)
    expect(isValidQuadrilateral([square[0], { x: 9, y: 7 }, square[2], square[3]], 32)).toBe(false)
    expect(isValidQuadrilateral([square[0], { x: 9, y: 8 }, square[2], square[3]], 32)).toBe(false)
  })

  it('rejects concavity, bow ties, collinearity, repeated vertices and clockwise winding', () => {
    const [a, b, c, d] = square
    expect(isValidQuadrilateral([a, b, { x: 15, y: 15 }, d], 32)).toBe(false)
    expect(isValidQuadrilateral([a, c, b, d], 32)).toBe(false)
    expect(isValidQuadrilateral([a, b, { x: 16, y: 16 }, d], 32)).toBe(false)
    expect(isValidQuadrilateral([a, b, c, c], 32)).toBe(false)
    expect(isValidQuadrilateral([a, d, c, b], 32)).toBe(false)
    expect(isValidQuadrilateral([a, b, c], 32)).toBe(false)
    expect(isValidQuadrilateral([...square, a], 32)).toBe(false)
  })

  it('requires integer vertices inside the selected grid, including the last cell', () => {
    const [a, b, c, d] = square
    expect(isValidQuadrilateral(square, 16)).toBe(false)
    expect(isValidQuadrilateral([a, b, { x: 31, y: 31 }, d], 32)).toBe(true)
    for (const x of [-1, 7.5, NaN]) {
      expect(isValidQuadrilateral([{ x, y: 8 }, b, c, d], 32)).toBe(false)
    }
    for (const y of [32, 24.5, Infinity]) {
      expect(isValidQuadrilateral([a, b, { x: 24, y }, d], 32)).toBe(false)
    }
  })
})

describe('bounded window translation and conversion', () => {
  it('starts Freeform at the bottom left in CCW order and round-trips a rectangle', () => {
    expect(rectangleToPolygon(rectangle)).toEqual(square)
    expect(polygonToRectangle(square)).toEqual(rectangle)
    expect(polygonToRectangle(trapezoid)).toEqual({ xMin: 7, yMin: 7, xMax: 25, yMax: 25 })
    expect(polygonToRectangle(narrow)).toEqual({ xMin: 0, yMin: 0, xMax: 1, yMax: 7 })
  })

  it('moves all vertices by one bounded displacement without distorting a trapezoid', () => {
    const moved = translatePolygon(trapezoid, { x: -20, y: 12 }, 32)
    expect(moved).toEqual([{ x: 0, y: 13 }, { x: 18, y: 13 }, { x: 14, y: 31 }, { x: 4, y: 31 }])
    expect(isValidQuadrilateral(moved, 32)).toBe(true)
    expect(translatePolygon(moved, { x: 7, y: -6 }, 32)).toEqual(trapezoid)
    expect(trapezoid[0]).toEqual({ x: 7, y: 7 })
  })

  it('limits the two axes independently while preserving rectangle dimensions', () => {
    expect(translateRectangle(rectangle, { x: 12, y: -25 }, 32)).toEqual({ xMin: 15, yMin: 0, xMax: 31, yMax: 16 })
    expect(translateRectangle(rectangle, { x: -9, y: 5 }, 32)).toEqual({ xMin: 0, yMin: 13, xMax: 16, yMax: 29 })
    expect(translateRectangle(rectangle, { x: 12, y: 6 }, 64)).toEqual({ xMin: 20, yMin: 14, xMax: 36, yMax: 30 })
    expect(() => translatePolygon(square, { x: 1.5, y: 0 }, 32)).toThrow(RangeError)
  })
})

describe('non-destructive vertex drag', () => {
  it('allows a rectangle to become a trapezoid without mutating either previous window', () => {
    const first = clampVertexDrag(square, 2, { x: 21, y: 24 }, 32)
    const second = clampVertexDrag(first.vertices, 3, { x: 11, y: 24 }, 32)
    expect(first.blocked).toBe(false)
    expect(second.blocked).toBe(false)
    expect(second.vertices).toEqual([square[0], square[1], { x: 21, y: 24 }, { x: 11, y: 24 }])
    expect(first.vertices[3]).toEqual({ x: 8, y: 24 })
    expect(square[2]).toEqual({ x: 24, y: 24 })
  })

  it('stops at the farthest valid cell before collinearity, a short edge or the grid boundary', () => {
    const [a, b, c, d] = square
    expect(clampVertexDrag(square, 2, { x: 0, y: 0 }, 32)).toEqual({
      vertices: [a, b, { x: 17, y: 17 }, d], blocked: true,
    })
    expect(clampVertexDrag(square, 0, b, 32)).toEqual({
      vertices: [{ x: 22, y: 8 }, b, c, d], blocked: true,
    })
    expect(clampVertexDrag(square, 0, { x: -8, y: 7 }, 32)).toEqual({
      vertices: [{ x: 0, y: 7 }, b, c, d], blocked: true,
    })
  })

  it('retains the last valid geometry if movement is impossible and distinguishes a stationary pointer', () => {
    expect(clampVertexDrag(minimum, 2, { x: 1, y: 1 }, 16)).toEqual({ vertices: minimum, blocked: true })
    expect(clampVertexDrag(minimum, 2, minimum[2], 16)).toEqual({ vertices: minimum, blocked: false })
    expect(() => clampVertexDrag(minimum, 4, minimum[2], 16)).toThrow(RangeError)
    expect(() => clampVertexDrag(square, 1, minimum[2], 16)).toThrow(RangeError)
  })
})
