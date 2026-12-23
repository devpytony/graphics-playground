import { describe, expect, it } from 'vitest'
import { outcode, traceCohenSutherland } from './cohenSutherland'

const rectangle = { xMin: 8, yMin: 8, xMax: 24, yMax: 24 }

describe('Cohen-Sutherland TBRL outcodes', () => {
  it('assigns all nine regions in y-up order and includes every boundary', () => {
    const rows = [25, 16, 7].map(y => [7, 16, 25].map(x => outcode({ x, y }, rectangle)))
    expect(rows).toEqual([
      [0b1001, 0b1000, 0b1010],
      [0b0001, 0b0000, 0b0010],
      [0b0101, 0b0100, 0b0110],
    ])
    for (const y of [8, 16, 24]) {
      for (const x of [8, 16, 24]) expect(outcode({ x, y }, rectangle)).toBe(0)
    }
  })

  it('tolerates floating-point boundary noise without absorbing outside points', () => {
    expect(outcode({ x: 8 - 5e-10, y: 24 + 5e-10 }, rectangle)).toBe(0)
    expect(outcode({ x: 8 - 2e-9, y: 24 + 2e-9 }, rectangle)).toBe(0b1001)
  })
})

describe('Cohen-Sutherland clipping', () => {
  it('accepts inside segments and complete boundary edges in one check', () => {
    for (const [a, b] of [
      [{ x: 11, y: 12 }, { x: 21, y: 20 }],
      [{ x: 8, y: 24 }, { x: 24, y: 24 }],
    ]) {
      expect(traceCohenSutherland(a, b, rectangle)).toEqual({
        status: 'accepted', visible: { a, b }, intersections: [],
        steps: [{ kind: 'accepted', a, b, codeA: 0, codeB: 0 }],
      })
    }
  })

  it.each([[3, 27, 27, 29], [3, 7, 28, 7], [25, 0, 25, 31]])(
    'rejects a shared outside half-plane immediately: (%i, %i) to (%i, %i)',
    (x, y, endX, endY) => {
      const result = traceCohenSutherland({ x, y }, { x: endX, y: endY }, rectangle)
      expect(result).toMatchObject({ status: 'rejected', reason: 'shared-outcode', visible: null, intersections: [] })
      expect(result.steps).toHaveLength(1)
      expect(result.steps[0].kind).toBe('rejected')
    },
  )

  it('clips only the outside endpoint and preserves the supplied direction', () => {
    const inside = { x: 14, y: 15 }
    const outside = { x: 29, y: 24 }
    const hit = { x: 24, y: 21 }
    const forward = traceCohenSutherland(inside, outside, rectangle)
    expect(forward).toMatchObject({ status: 'clipped', visible: { a: inside, b: hit }, intersections: [hit] })
    expect(forward.steps[1]).toMatchObject({ kind: 'clip', endpoint: 'b', boundary: 'right', intersection: hit })
    expect(traceCohenSutherland(outside, inside, rectangle).visible).toEqual({ a: hit, b: inside })
  })

  it('traces both outside endpoints through exact fractional cuts before accepting', () => {
    const a = { x: 3, y: 10 }
    const b = { x: 29, y: 23 }
    const left = { x: 8, y: 12.5 }
    const right = { x: 24, y: 20.5 }
    const result = traceCohenSutherland(a, b, rectangle)
    expect(result).toMatchObject({ status: 'clipped', visible: { a: left, b: right }, intersections: [left, right] })
    expect(result.steps).toEqual([
      { kind: 'initial', a, b, codeA: 1, codeB: 2 },
      { kind: 'clip', endpoint: 'a', boundary: 'left', intersection: left, a: left, b, codeA: 0, codeB: 2 },
      { kind: 'clip', endpoint: 'b', boundary: 'right', intersection: right, a: left, b: right, codeA: 0, codeB: 0 },
      { kind: 'accepted', a: left, b: right, codeA: 0, codeB: 0 },
    ])
  })

  it('clips A first and prioritizes vertical outcode bits before horizontal ones on each endpoint', () => {
    const result = traceCohenSutherland({ x: 29, y: 27 }, { x: 3, y: 5 }, rectangle)
    expect(result.steps).toMatchObject([
      { kind: 'initial', codeA: 0b1010, codeB: 0b0101 },
      { kind: 'clip', endpoint: 'a', boundary: 'top', codeA: 0b0010 },
      { kind: 'clip', endpoint: 'a', boundary: 'right', codeA: 0 },
      { kind: 'clip', endpoint: 'b', boundary: 'bottom', codeB: 0b0001 },
      { kind: 'clip', endpoint: 'b', boundary: 'left', codeB: 0 },
      { kind: 'accepted' },
    ])
    expect(result.intersections).toHaveLength(2)
    expect(result.intersections[0].y).toBeCloseTo(296 / 13, 12)
    expect(result.intersections[1].y).toBeCloseTo(120 / 13, 12)
  })

  it('rejects the both-outside miss only after clipping A to the extended left boundary', () => {
    const result = traceCohenSutherland({ x: 3, y: 20 }, { x: 12, y: 29 }, rectangle)
    expect(result).toMatchObject({ status: 'rejected', visible: null, intersections: [] })
    expect(result.steps).toMatchObject([
      { kind: 'initial', codeA: 0b0001, codeB: 0b1000 },
      { kind: 'clip', endpoint: 'a', boundary: 'left', intersection: { x: 8, y: 25 }, codeA: 0b1000 },
      { kind: 'rejected', codeA: 0b1000, codeB: 0b1000 },
    ])
  })

  it('keeps the overlapping portion of a collinear edge and reports a corner touch only once', () => {
    expect(traceCohenSutherland({ x: 8, y: 31 }, { x: 8, y: 0 }, rectangle)).toMatchObject({
      status: 'clipped', visible: { a: { x: 8, y: 24 }, b: { x: 8, y: 8 } },
    })
    const corner = { x: 8, y: 8 }
    expect(traceCohenSutherland({ x: 3, y: 13 }, { x: 13, y: 3 }, rectangle)).toMatchObject({
      status: 'point', visible: { a: corner, b: corner }, intersections: [corner],
    })
  })

  it.each([[16, 16, 'accepted'], [24, 24, 'accepted'], [8, 12, 'accepted'], [25, 24, 'rejected']] as const)(
    'classifies a degenerate segment at (%i, %i) as %s',
    (x, y, status) => {
      const point = { x, y }
      const result = traceCohenSutherland(point, point, rectangle)
      expect(result.status).toBe(status)
      expect(result.visible).toEqual(status === 'accepted' ? { a: point, b: point } : null)
      expect(result.intersections).toEqual([])
    },
  )

  it('rejects malformed geometry instead of accepting a non-finite point as inside', () => {
    const point = { x: 16, y: 16 }
    expect(() => traceCohenSutherland(point, { x: NaN, y: 16 }, rectangle)).toThrow(RangeError)
    expect(() => traceCohenSutherland(point, point, { ...rectangle, xMin: 25 })).toThrow(RangeError)
  })
})
