import type { Point } from '../../modules/curves/algorithms/rollingCircle'
import { tracerDistance, type CurveConfig } from '../../modules/curves/config'

export interface SurfaceSize {
  width: number
  height: number
}

export interface ArtworkPlacement {
  scale: number
  x: number
  y: number
}

export interface CurveTransform {
  center: Point
  scale: number
  unit: number
  point: (point: Point) => Point
}

export function artworkBounds(config: CurveConfig) {
  const { R, r } = config.geometry
  const d = tracerDistance(config)
  return R + r + (config.appearance.geometry ? Math.max(r, d) : d)
}

export function createTransform(
  config: CurveConfig,
  size: SurfaceSize,
  placement: ArtworkPlacement = { scale: config.viewport.zoom, x: 0, y: 0 },
): CurveTransform {
  const side = Math.min(size.width, size.height)
  const scale = (side * 0.43 * placement.scale) / artworkBounds(config)
  const center = {
    x: size.width * (0.5 + placement.x),
    y: size.height * (0.5 + placement.y),
  }

  return {
    center,
    scale,
    unit: side / 520,
    point: point => ({ x: center.x + point.x * scale, y: center.y - point.y * scale }),
  }
}
