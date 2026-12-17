import { describe, expect, it } from 'vitest'
import { closureRevolutions, pointAt } from './rollingCircle'

describe('rolling-circle points', () => {
  it('starts on the positive x-axis, with the epicycloid at the fixed radius', () => {
    expect(pointAt(0, 8, 3, 3)).toEqual({ x: 8, y: 0 })
    expect(pointAt(0, 8, 3, 2)).toEqual({ x: 9, y: 0 })
  })

  it('uses the correct rolling phase and mathematical y-up orientation', () => {
    const { x, y } = pointAt(Math.PI / 2, 2, 1, 0.5)
    expect(x).toBeCloseTo(0, 12)
    expect(y).toBeCloseTo(3.5, 12)
    expect(pointAt(-Math.PI / 2, 2, 1, 0.5).y).toBeCloseTo(-y, 12)
  })

  it('follows the center of the rolling circle when d is zero', () => {
    const { x, y } = pointAt(Math.PI / 2, 2, 1, 0)
    expect(x).toBeCloseTo(0, 12)
    expect(y).toBeCloseTo(3, 12)
  })

  it('reaches finite points at the supported geometry extremes', () => {
    const point = pointAt(2 * Math.PI, 1000, 0.1, 0.3)
    expect(point.x).toBeCloseTo(999.8, 10)
    expect(point.y).toBeCloseTo(0, 10)
  })

  it.each([
    [Infinity, 2, 1, 1],
    [0, 0, 1, 1],
    [0, 2, -1, 1],
    [0, 2, 1, -1],
    [0, 2, 1, NaN],
    [0, Number.MAX_VALUE, Number.MAX_VALUE, 1],
  ])('rejects points outside the numeric domain (%s, %s, %s, %s)', (t, R, r, d) => {
    expect(() => pointAt(t, R, r, d)).toThrow(RangeError)
  })
})

describe('bounded exact closure', () => {
  it('uses the reduced denominator of the decimal radius ratio', () => {
    expect(closureRevolutions(2.1, 1.4, 1)).toBe(2)
    expect(closureRevolutions(5.5, 0.5, 0.5)).toBe(1)
    expect(closureRevolutions(0.125, 0.375, 0.375)).toBe(3)
  })

  it('returns to the start after the complete period, and stays open after one orbit', () => {
    const start = pointAt(0, 0.3, 0.2, 0.2)
    const open = pointAt(2 * Math.PI, 0.3, 0.2, 0.2)
    const complete = pointAt(4 * Math.PI, 0.3, 0.2, 0.2)
    expect(open.x).toBeCloseTo(0.7, 12)
    expect(complete.x).toBeCloseTo(start.x, 12)
    expect(complete.y).toBeCloseTo(start.y, 12)
  })

  it('includes the supported period bound and rejects longer periods', () => {
    expect(closureRevolutions(1.001, 0.1, 0.1)).toBe(100)
    expect(closureRevolutions(1.001, 0.101, 0.101)).toBeNull()
  })

  it('reports a one-orbit period when the tracer is at the rolling center', () => {
    expect(closureRevolutions(1.001, 0.101, 0)).toBe(1)
  })

  it('rejects invalid decimal inputs and invalid distances', () => {
    expect(closureRevolutions(0.1001, 1, 1)).toBeNull()
    expect(closureRevolutions(0.01, 1, 0)).toBeNull()
    expect(closureRevolutions(1, Infinity, 1)).toBeNull()
    expect(closureRevolutions(1, 1, -1)).toBeNull()
  })
})
