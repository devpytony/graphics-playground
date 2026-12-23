import { describe, expect, it } from 'vitest'
import { rescalePoint, traceBresenham } from './bresenham'

describe('cell-center resolution scaling', () => {
  it('scales from bottom left without flipping y or scaling from cell corners', () => {
    expect(rescalePoint({ x: 0, y: 15 }, 16, 32)).toEqual({ x: 1, y: 31 })
    expect(rescalePoint({ x: 2, y: 7 }, 16, 64)).toEqual({ x: 10, y: 30 })
    expect(rescalePoint({ x: 2, y: 7 }, 16, 32)).toEqual({ x: 5, y: 15 })
    expect(rescalePoint({ x: 5, y: 15 }, 32, 64)).toEqual({ x: 11, y: 31 })
  })

  it('rounds to the nearest target center and clamps at both edges', () => {
    expect(rescalePoint({ x: 0, y: 255 }, 256, 16)).toEqual({ x: 0, y: 15 })
    expect(rescalePoint({ x: 7, y: 8 }, 128, 16)).toEqual({ x: 0, y: 1 })
    expect(rescalePoint({ x: -1, y: 16 }, 16, 256)).toEqual({ x: 0, y: 255 })
  })

  it('preserves every cell when upscaling and returning to the original grid', () => {
    for (const size of [16, 32, 64, 128, 256] as const) {
      for (let x = 0; x < size; x++) {
        const point = { x, y: size - 1 - x }
        expect(rescalePoint(rescalePoint(point, size, 256), 256, size)).toEqual(point)
      }
    }
  })
})

describe('integer Bresenham steps', () => {
  it('predicts the next pair and explains the previous decision on the staircase', () => {
    const trace = traceBresenham({ x: 2, y: 2 }, { x: 15, y: 7 })
    expect(trace).toMatchObject({
      dx: 13, dy: 5, d0: -3, xMajor: true, dMajor: 13, dMinor: 5, incStraight: 10, incDiagonal: -16,
    })
    expect(trace.steps.slice(0, 4)).toEqual([
      {
        point: { x: 2, y: 2 }, decision: null, dBefore: null, dAfter: -3,
        candidates: [{ x: 3, y: 2 }, { x: 3, y: 3 }],
      },
      {
        point: { x: 3, y: 2 }, decision: 'straight', dBefore: -3, dAfter: 7,
        candidates: [{ x: 4, y: 2 }, { x: 4, y: 3 }],
      },
      {
        point: { x: 4, y: 3 }, decision: 'diagonal', dBefore: 7, dAfter: -9,
        candidates: [{ x: 5, y: 3 }, { x: 5, y: 4 }],
      },
      {
        point: { x: 5, y: 3 }, decision: 'straight', dBefore: -9, dAfter: 1,
        candidates: [{ x: 6, y: 3 }, { x: 6, y: 4 }],
      },
    ])
    expect(trace.steps.map(step => step.point.y)).toEqual([2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 7])
    expect(trace.steps.at(-1)).toMatchObject({ point: { x: 15, y: 7 }, candidates: [] })
  })

  it('changes exactly the last seven of fourteen pixels after a one-cell endpoint shift', () => {
    const a = { x: 2, y: 4 }
    const flat = traceBresenham(a, { x: 15, y: 4 }).steps
    const shifted = traceBresenham(a, { x: 15, y: 5 }).steps
    expect(flat).toHaveLength(14)
    expect(shifted).toHaveLength(14)
    for (let k = 0; k < 14; k++) {
      expect(flat[k].point).toEqual({ x: k + 2, y: 4 })
      expect(shifted[k].point).toEqual({ x: k + 2, y: k < 7 ? 4 : 5 })
    }
    expect(shifted.filter((step, k) => step.point.y !== flat[k].point.y)).toHaveLength(7)
  })

  it('takes the diagonal at zero in the traversal direction, including reversed ties', () => {
    const a = { x: 0, y: 0 }
    const b = { x: 2, y: 1 }
    expect(traceBresenham(a, b).steps[1]).toMatchObject({
      point: { x: 1, y: 1 }, decision: 'diagonal', dBefore: 0, dAfter: -2,
    })
    expect(traceBresenham(b, a).steps[1]).toMatchObject({
      point: { x: 1, y: 0 }, decision: 'diagonal', dBefore: 0, dAfter: -2,
    })
  })

  it.each([
    [5, 1, 10, 14], [2, 13, 14, 4], [14, 11, 2, 4], [2, 2, 15, 7],
    [5, 14, 10, 1], [10, 1, 5, 14], [10, 14, 5, 1], [14, 4, 2, 13],
    [0, 255, 255, 1],
  ])('stays 8-connected from (%i, %i) to (%i, %i) in every octant', (x, y, endX, endY) => {
    const a = { x, y }
    const b = { x: endX, y: endY }
    const { steps, xMajor } = traceBresenham(a, b)
    const length = Math.max(Math.abs(endX - x), Math.abs(endY - y))
    expect(steps).toHaveLength(length + 1)
    expect(steps[0].point).toEqual(a)
    expect(steps[length]).toMatchObject({ point: b, candidates: [] })
    for (const [k, step] of steps.entries()) {
      const offsetX = Math.round(k * Math.abs(endX - x) / length)
      const offsetY = Math.round(k * Math.abs(endY - y) / length)
      expect(step.point).toEqual({ x: x + Math.sign(endX - x) * offsetX, y: y + Math.sign(endY - y) * offsetY })
      if (k === 0) continue
      const previous = steps[k - 1]
      expect(previous.candidates).toHaveLength(2)
      expect(previous.candidates).toContainEqual(step.point)
      expect(step.dBefore).toBe(previous.dAfter)
      expect(Number.isInteger(step.dAfter)).toBe(true)
      const dx = Math.abs(step.point.x - previous.point.x)
      const dy = Math.abs(step.point.y - previous.point.y)
      expect(xMajor ? dx : dy).toBe(1)
      expect(Math.max(dx, dy)).toBe(1)
    }
  })

  it('keeps both theoretical candidates near a grid edge but never plots beyond B', () => {
    const { steps } = traceBresenham({ x: 2, y: 14 }, { x: 15, y: 15 })
    expect(steps[7].candidates).toEqual([{ x: 10, y: 15 }, { x: 10, y: 16 }])
    expect(steps[8].point).toEqual({ x: 10, y: 15 })
  })

  it.each([[0, 4], [4, 0], [8, 4], [4, 8]])('offers only one next target on an axis toward (%i, %i)', (x, y) => {
    const { steps } = traceBresenham({ x: 4, y: 4 }, { x, y })
    expect(steps).toHaveLength(5)
    for (let k = 1; k < steps.length; k++) {
      expect(steps[k - 1].candidates).toEqual([steps[k].point])
      expect(steps[k].decision).toBe('straight')
      expect(steps[k].dAfter).toBe(-4)
    }
    expect(steps.at(-1)).toMatchObject({ point: { x, y }, candidates: [] })
  })

  it('uses x as major axis and stays diagonal at 45 degrees', () => {
    const { steps, xMajor } = traceBresenham({ x: 2, y: 2 }, { x: 13, y: 13 })
    expect(xMajor).toBe(true)
    expect(steps).toHaveLength(12)
    for (const [k, step] of steps.entries()) {
      expect(step.point).toEqual({ x: k + 2, y: k + 2 })
      expect(step.dAfter).toBe(11)
      if (k > 0) expect(step.decision).toBe('diagonal')
    }
  })

  it('plots a single point with no decision or prediction', () => {
    const point = { x: 8, y: 8 }
    expect(traceBresenham(point, point).steps).toEqual([
      { point, decision: null, dBefore: null, dAfter: 0, candidates: [] },
    ])
  })

  it.each([0.5, Infinity, NaN])('rejects a non-integer endpoint: %s', x => {
    expect(() => traceBresenham({ x, y: 0 }, { x: 1, y: 1 })).toThrow(RangeError)
  })
})
