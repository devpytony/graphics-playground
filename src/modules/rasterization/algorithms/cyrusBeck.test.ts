import { describe, expect, it } from 'vitest'
import type { Point, Quadrilateral } from '../types'
import { traceCohenSutherland } from './cohenSutherland'
import { traceCyrusBeck } from './cyrusBeck'
import { rectangleToPolygon } from './polygon'

const rectangle = { xMin: 8, yMin: 8, xMax: 24, yMax: 24 }
const square = rectangleToPolygon(rectangle)
const trapezoid: Quadrilateral = [{ x: 7, y: 7 }, { x: 25, y: 7 }, { x: 21, y: 25 }, { x: 11, y: 25 }]

function expectPoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 12)
  expect(actual.y).toBeCloseTo(expected.y, 12)
}

describe('Cyrus-Beck inward half-planes', () => {
  it('traces the trapezoid in CCW order with unnormalized inward normals and a narrowing interval', () => {
    const result = traceCyrusBeck({ x: 3, y: 13 }, { x: 29, y: 21 }, trapezoid)
    expect(result.steps).toEqual([
      { kind: 'initial', tEnter: 0, tLeave: 1 },
      {
        kind: 'edge', edgeIndex: 0, normal: { x: 0, y: 18 }, num: 108, denom: 144,
        classification: 'entering', tHit: -0.75, tEnter: 0, tLeave: 1,
      },
      {
        kind: 'edge', edgeIndex: 1, normal: { x: -18, y: -4 }, num: 372, denom: -500,
        classification: 'leaving', tHit: 93 / 125, tEnter: 0, tLeave: 93 / 125,
      },
      {
        kind: 'edge', edgeIndex: 2, normal: { x: 0, y: -10 }, num: 120, denom: -80,
        classification: 'leaving', tHit: 1.5, tEnter: 0, tLeave: 93 / 125,
      },
      {
        kind: 'edge', edgeIndex: 3, normal: { x: 18, y: -4 }, num: -96, denom: 436,
        classification: 'entering', tHit: 24 / 109, tEnter: 24 / 109, tLeave: 93 / 125,
      },
      { kind: 'result', status: 'clipped', tEnter: 24 / 109, tLeave: 93 / 125 },
    ])
    expect(result.status).toBe('clipped')
    expectPoint(result.intersections[0], { x: 951 / 109, y: 1609 / 109 })
    expectPoint(result.intersections[1], { x: 22.344, y: 18.952 })
    expect(result.visible).toEqual({ a: result.intersections[0], b: result.intersections[1] })
  })

  it.each([
    {
      name: 'rectangle', vertices: square,
      a: { x: 3, y: 10 }, b: { x: 29, y: 23 },
      start: { x: 8, y: 12.5 }, end: { x: 24, y: 20.5 },
    },
    {
      name: 'parallelogram', vertices: [{ x: 6, y: 8 }, { x: 21, y: 8 }, { x: 26, y: 24 }, { x: 11, y: 24 }],
      a: { x: 3, y: 20 }, b: { x: 29, y: 12 },
      start: { x: 174 / 19, y: 344 / 19 }, end: { x: 434 / 19, y: 264 / 19 },
    },
    {
      name: 'diamond', vertices: [{ x: 16, y: 5 }, { x: 27, y: 16 }, { x: 16, y: 27 }, { x: 5, y: 16 }],
      a: { x: 4, y: 10 }, b: { x: 28, y: 22 },
      start: { x: 26 / 3, y: 37 / 3 }, end: { x: 70 / 3, y: 59 / 3 },
    },
    {
      name: 'custom quadrilateral', vertices: [{ x: 7, y: 8 }, { x: 25, y: 6 }, { x: 23, y: 23 }, { x: 10, y: 26 }],
      a: { x: 3, y: 18 }, b: { x: 29, y: 14 },
      start: { x: 8.525, y: 17.15 }, end: { x: 743 / 31, y: 458 / 31 },
    },
  ] as const)('preserves fractional intersections and traversal direction for the $name', ({ vertices, a, b, start, end }) => {
    const forward = traceCyrusBeck(a, b, vertices)
    const reverse = traceCyrusBeck(b, a, vertices)
    expect(forward.status).toBe('clipped')
    expect(reverse.status).toBe('clipped')
    expectPoint(forward.intersections[0], start)
    expectPoint(forward.intersections[1], end)
    expectPoint(reverse.intersections[0], end)
    expectPoint(reverse.intersections[1], start)
  })

  it('accepts an inside segment unchanged and clips only the outside endpoint of a partial segment', () => {
    const a = { x: 11, y: 12 }
    const b = { x: 21, y: 20 }
    expect(traceCyrusBeck(a, b, square)).toMatchObject({ status: 'accepted', visible: { a, b }, intersections: [] })
    const inside = { x: 14, y: 15 }
    const hit = { x: 24, y: 21 }
    expect(traceCyrusBeck(inside, { x: 29, y: 24 }, square)).toMatchObject({
      status: 'clipped', visible: { a: inside, b: hit }, intersections: [hit],
    })
  })

  it('rejects early when entry passes exit, including the both-outside miss', () => {
    const outside = traceCyrusBeck({ x: 3, y: 27 }, { x: 27, y: 29 }, square)
    expect(outside).toMatchObject({ status: 'rejected', reason: 'entry-past-exit', visible: null, intersections: [] })
    expect(outside.steps.at(-2)).toMatchObject({ edgeIndex: 2, tLeave: -1.5 })

    const miss = traceCyrusBeck({ x: 3, y: 20 }, { x: 12, y: 29 }, square)
    expect(miss).toMatchObject({ status: 'rejected', reason: 'entry-past-exit', visible: null, intersections: [] })
    expect(miss.steps.at(-2)).toMatchObject({ edgeIndex: 3, tEnter: 5 / 9, tLeave: 4 / 9 })
  })

  it('rejects a parallel outside line at the offending edge without dividing by zero', () => {
    const result = traceCyrusBeck({ x: 3, y: 7 }, { x: 29, y: 7 }, square)
    expect(result).toMatchObject({ status: 'rejected', reason: 'parallel-outside', visible: null, intersections: [] })
    expect(result.steps).toMatchObject([
      { kind: 'initial' },
      { kind: 'edge', edgeIndex: 0, classification: 'parallel', num: -16, denom: 0, tHit: null, tEnter: 0, tLeave: 1 },
      { kind: 'result', status: 'rejected' },
    ])
  })

  it('preserves overlap on a boundary and classifies a diagonal edge as parallel too', () => {
    const result = traceCyrusBeck({ x: 3, y: 8 }, { x: 29, y: 8 }, square)
    expect(result).toMatchObject({ status: 'clipped', visible: { a: { x: 8, y: 8 }, b: { x: 24, y: 8 } } })
    expect(result.steps[1]).toMatchObject({ classification: 'parallel', num: 0, tHit: null, tEnter: 0, tLeave: 1 })
    const edge = traceCyrusBeck(trapezoid[1], trapezoid[2], trapezoid)
    expect(edge.status).toBe('accepted')
    expect(edge.steps[2]).toMatchObject({ classification: 'parallel', num: expect.closeTo(0, 12), tHit: null })
  })

  it('uses 1e-9 on both the parallel test and the signed half-plane value', () => {
    const a = { x: 10, y: 8 }
    expect(traceCyrusBeck(a, { x: 20, y: 8 + 4e-11 }, square).steps[1]).toMatchObject({ classification: 'parallel' })
    expect(traceCyrusBeck(a, { x: 20, y: 8 + 1e-10 }, square).steps[1]).toMatchObject({ classification: 'entering' })
    const near = { x: 10, y: 8 - 4e-11 }
    const far = { x: 10, y: 8 - 1e-10 }
    expect(traceCyrusBeck(near, near, square).status).toBe('accepted')
    expect(traceCyrusBeck(far, far, square).status).toBe('rejected')
  })

  it('distinguishes a single corner touch from a narrow crossing and a near miss', () => {
    const a = { x: 3, y: 13 }
    const corner = { x: 8, y: 8 }
    expect(traceCyrusBeck(a, { x: 13, y: 3 }, square)).toMatchObject({
      status: 'point', visible: { a: corner, b: corner }, intersections: [corner],
    })
    expect(traceCyrusBeck(a, { x: 13, y: 3 - 1e-8 }, square).status).toBe('point')
    expect(traceCyrusBeck(a, { x: 13, y: 3 + 1e-8 }, square).status).toBe('point')
    expect(traceCyrusBeck(a, { x: 13, y: 3 - 4e-8 }, square).status).toBe('rejected')
    expect(traceCyrusBeck(a, { x: 13, y: 3 + 4e-8 }, square).status).toBe('clipped')
  })

  it.each([[16, 16, 'accepted'], [7, 7, 'accepted'], [23, 16, 'accepted'], [24, 16, 'rejected']] as const)(
    'classifies the degenerate point (%i, %i) against the trapezoid as %s',
    (x, y, status) => {
      const point = { x, y }
      const result = traceCyrusBeck(point, point, trapezoid)
      expect(result.status).toBe(status)
      expect(result.visible).toEqual(status === 'accepted' ? { a: point, b: point } : null)
      expect(result.intersections).toEqual([])
    },
  )

  it('rejects invalid polygon winding and non-finite coordinates before tracing', () => {
    const [a, b, c, d] = square
    expect(() => traceCyrusBeck(a, c, [d, c, b, a])).toThrow(RangeError)
    expect(() => traceCyrusBeck({ x: Infinity, y: 0 }, c, square)).toThrow(RangeError)
  })

  it('agrees with rectangle clipping across all regions, boundaries and corners in both directions', () => {
    const coordinates = [3, 8, 16, 24, 29]
    const points = coordinates.flatMap(x => coordinates.map(y => ({ x, y })))
    for (const a of points) {
      for (const b of points) {
        const polygon = traceCyrusBeck(a, b, square)
        const box = traceCohenSutherland(a, b, rectangle)
        expect(polygon.status).toBe(box.status)
        expect(polygon.intersections).toHaveLength(box.intersections.length)
        if (polygon.visible && box.visible) {
          expectPoint(polygon.visible.a, box.visible.a)
          expectPoint(polygon.visible.b, box.visible.b)
        }
      }
    }
  })
})
