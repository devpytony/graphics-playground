import type { GridSize, Palette, Point, Segment, StringArtLayout } from '../types'
import { traceBresenham } from './bresenham'

export type RasterSegment = Segment & { pixels: Point[] }

function rasterize(a: Point, b: Point): RasterSegment {
  return { a, b, pixels: traceBresenham(a, b).steps.map(step => step.point) }
}

export function generateStringArt(grid: GridSize, layout: StringArtLayout = 'four-quadrant', linesPerAxis = 12) {
  if (!Number.isInteger(linesPerAxis) || linesPerAxis < 6 || linesPerAxis > 24) {
    throw new RangeError('String Art requires 6 to 24 lines per axis.')
  }

  const corner = layout === 'corner'
  const origin = corner ? Math.round(0.06 * grid) : Math.floor(grid / 2)
  const span = corner ? grid - 1 - 2 * origin : Math.floor(grid * 0.44)
  const quadrants = corner ? [[1, 1]] : [[1, 1], [-1, 1], [-1, -1], [1, -1]]
  const segments: RasterSegment[] = []
  for (const [qx, qy] of quadrants) {
    for (let k = 1; k <= linesPerAxis; k++) {
      const vertical = Math.round(span * k / linesPerAxis)
      const horizontal = Math.round(span * (linesPerAxis - k + 1) / linesPerAxis)
      segments.push(rasterize(
        { x: origin, y: origin + qy * vertical },
        { x: origin + qx * horizontal, y: origin },
      ))
    }
  }
  return segments
}

export function generateRadialLines(grid: GridSize, rays = 16) {
  if (rays < 8 || rays > 32 || rays % 4 !== 0) {
    throw new RangeError('Radial Lines requires a multiple of four from 8 to 32 rays.')
  }

  const c = Math.floor(grid / 2)
  const center = { x: c, y: c }
  const radius = Math.floor(grid * 0.44)
  const half = rays / 2
  return Array.from({ length: rays }, (_, i) => {
    // Mirror rounded offsets, since independently rounding opposite half-cell ties breaks symmetry.
    const angle = 2 * Math.PI * (i % half) / rays
    const direction = i < half ? 1 : -1
    return rasterize(center, {
      x: c + direction * Math.round(radius * Math.cos(angle)),
      y: c + direction * Math.round(radius * Math.sin(angle)),
    })
  })
}

export function segmentColor(palette: Palette, index: number, total: number): string {
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 0 || index >= total) {
    throw new RangeError('Segment index is outside the composition.')
  }
  switch (palette) {
    case 'accent':
      return '#85cefa'
    case 'blue-amber': {
      const progress = index / Math.max(1, total - 1)
      const channel = (from: number, to: number) =>
        Math.round(from + (to - from) * progress).toString(16).padStart(2, '0')
      return `#${channel(0x58, 0xff)}${channel(0xa8, 0xc2)}${channel(0xef, 0x84)}`
    }
    case 'spectrum':
      return `hsl(${360 * index / total} 90% 70%)`
  }
}
