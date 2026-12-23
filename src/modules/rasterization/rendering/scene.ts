import { traceBresenham } from '../algorithms/bresenham'
import { traceCohenSutherland } from '../algorithms/cohenSutherland'
import { traceCyrusBeck } from '../algorithms/cyrusBeck'
import { generateRadialLines, generateStringArt } from '../algorithms/multiLine'
import type { RasterizationShareConfig } from '../sharing'
import type { Point, Segment } from '../types'

export type RasterScene = ReturnType<typeof createRasterScene>
export type DrawingScene = Extract<RasterScene, { mode: 'line' | 'string-art' | 'radial' }>
export type ClippingScene = Extract<RasterScene, { mode: 'rectangle' | 'freeform' }>

export function createRasterScene(config: RasterizationShareConfig) {
  switch (config.mode) {
    case 'line': {
      const trace = traceBresenham(config.a, config.b)
      return { ...config, trace, maxStep: trace.dMajor }
    }
    case 'string-art': {
      const segments = generateStringArt(config.grid, config.layout, config.lines)
      return { ...config, segments, maxStep: segments.length }
    }
    case 'radial': {
      const segments = generateRadialLines(config.grid, config.rays)
      return { ...config, segments, maxStep: segments.length }
    }
    case 'rectangle': {
      const trace = traceCohenSutherland(config.a, config.b, config.rect)
      return { ...config, trace, maxStep: trace.steps.length - 1 }
    }
    case 'freeform': {
      const trace = traceCyrusBeck(config.a, config.b, config.poly)
      return { ...config, trace, maxStep: trace.steps.length - 1 }
    }
  }
}

export function direction(from: Point, to: Point) {
  const vertical = to.y === from.y ? '' : to.y > from.y ? 'N' : 'S'
  const horizontal = to.x === from.x ? '' : to.x > from.x ? 'E' : 'W'
  return vertical + horizontal
}

export function roundedSegment({ a, b }: Segment, grid: number): Segment {
  const index = (value: number) => Math.max(0, Math.min(grid - 1, Math.round(value)))
  const round = ({ x, y }: Point) => ({ x: index(x), y: index(y) })
  return { a: round(a), b: round(b) }
}
