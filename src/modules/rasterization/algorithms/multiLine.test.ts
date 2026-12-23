import { describe, expect, it } from 'vitest'
import { traceBresenham } from './bresenham'
import { generateRadialLines, generateStringArt, segmentColor } from './multiLine'
import type { RasterSegment } from './multiLine'

const grids = [16, 32, 64, 128, 256] as const

function expectRasterSegments(segments: RasterSegment[], grid: number) {
  for (const { a, b, pixels } of segments) {
    expect(pixels).toEqual(traceBresenham(a, b).steps.map(step => step.point))
    expect(pixels.every(({ x, y }) => x >= 0 && x < grid && y >= 0 && y < grid)).toBe(true)
  }
}

describe('String Art', () => {
  it('pairs ascending and descending ticks counterclockwise in the four quadrants', () => {
    const segments = generateStringArt(64)
    expect(segments).toHaveLength(48)
    expect(segments[0]).toMatchObject({ a: { x: 32, y: 34 }, b: { x: 60, y: 32 } })
    expect(segments[1]).toMatchObject({ a: { x: 32, y: 37 }, b: { x: 58, y: 32 } })
    expect(segments[11]).toMatchObject({ a: { x: 32, y: 60 }, b: { x: 34, y: 32 } })
    expect(segments[12]).toMatchObject({ a: { x: 32, y: 34 }, b: { x: 4, y: 32 } })
    expect(segments[24]).toMatchObject({ a: { x: 32, y: 30 }, b: { x: 4, y: 32 } })
    expect(segments[36]).toMatchObject({ a: { x: 32, y: 30 }, b: { x: 60, y: 32 } })
    expectRasterSegments(segments, 64)
  })

  it('uses the full span between equal margins in the corner layout', () => {
    const segments = generateStringArt(32, 'corner', 10)
    expect(segments).toHaveLength(10)
    expect(segments[0]).toMatchObject({ a: { x: 2, y: 5 }, b: { x: 29, y: 2 } })
    expect(segments[4]).toMatchObject({ a: { x: 2, y: 16 }, b: { x: 18, y: 2 } })
    expect(segments[9]).toMatchObject({ a: { x: 2, y: 29 }, b: { x: 5, y: 2 } })
    expectRasterSegments(segments, 32)
  })

  it.each(grids)('keeps all segments on the %i-cell grid even when ticks repeat', grid => {
    for (const lines of [6, 24]) {
      const four = generateStringArt(grid, 'four-quadrant', lines)
      const corner = generateStringArt(grid, 'corner', lines)
      expect(four).toHaveLength(4 * lines)
      expect(corner).toHaveLength(lines)
      expectRasterSegments([...four, ...corner], grid)
    }
  })

  it.each([5, 6.5, 25, NaN])('rejects invalid line counts: %s', lines => {
    expect(() => generateStringArt(16, 'corner', lines)).toThrow(RangeError)
  })
})

describe('Radial Lines', () => {
  it('starts on the positive x-axis and covers all eight octants counterclockwise', () => {
    const segments = generateRadialLines(64)
    expect(segments.map(({ b }) => [b.x, b.y])).toEqual([
      [60, 32], [58, 43], [52, 52], [43, 58],
      [32, 60], [21, 58], [12, 52], [6, 43],
      [4, 32], [6, 21], [12, 12], [21, 6],
      [32, 4], [43, 6], [52, 12], [58, 21],
    ])
  })

  it.each(grids)('mirrors each ray pixel for pixel across the center of the %i-cell grid', grid => {
    const c = grid / 2
    for (let rays = 8; rays <= 32; rays += 4) {
      const segments = generateRadialLines(grid, rays)
      expect(segments).toHaveLength(rays)
      expectRasterSegments(segments, grid)
      for (let i = 0; i < rays / 2; i++) {
        const ray = segments[i]
        const opposite = segments[i + rays / 2]
        expect(ray.a).toEqual({ x: c, y: c })
        expect(opposite.pixels).toEqual(ray.pixels.map(({ x, y }) => ({ x: 2 * c - x, y: 2 * c - y })))
      }
    }
  })

  it.each([4, 10, 12.5, 36, NaN])('rejects invalid ray counts: %s', rays => {
    expect(() => generateRadialLines(64, rays)).toThrow(RangeError)
  })
})

describe('Multi-Line Art palettes', () => {
  it('keeps accent constant and interpolates sRGB channels across the whole composition', () => {
    expect(segmentColor('accent', 0, 48)).toBe('#85cefa')
    expect(segmentColor('accent', 47, 48)).toBe('#85cefa')
    expect(segmentColor('blue-amber', 0, 48)).toBe('#58a8ef')
    expect(segmentColor('blue-amber', 12, 48)).toBe('#83afd4')
    expect(segmentColor('blue-amber', 4, 9)).toBe('#acb5ba')
    expect(segmentColor('blue-amber', 47, 48)).toBe('#ffc284')
  })

  it('spreads the spectrum over one hue wheel without repeating the first hue', () => {
    expect(segmentColor('spectrum', 0, 16)).toBe('hsl(0 90% 70%)')
    expect(segmentColor('spectrum', 8, 16)).toBe('hsl(180 90% 70%)')
    expect(segmentColor('spectrum', 15, 16)).toBe('hsl(337.5 90% 70%)')
  })

  it.each([-1, 0.5, 16])('rejects invalid segment positions: %s', index => {
    expect(() => segmentColor('spectrum', index, 16)).toThrow(RangeError)
  })
})
