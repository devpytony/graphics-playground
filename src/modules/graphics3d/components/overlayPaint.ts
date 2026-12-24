import { hexToRgb } from '../engine/geometry'
import type { LineStyle, SoftwareRenderer } from '../engine/renderer'

/** Shared Layer 2 helpers for flat CSS-pixel diagrams drawn over the software frame. */

export type CssXY = { x: number; y: number }

export const LABEL_BACKGROUND = 'rgba(12, 18, 26, 0.8)'
export const LABEL_FONT = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace'

/** `#rrggbb` → `rgba(r, g, b, alpha)` for translucent overlay fills. */
export function cssRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex)
  return `rgba(${(rgb >> 16) & 255}, ${(rgb >> 8) & 255}, ${rgb & 255}, ${alpha})`
}

export function applyStroke(context: CanvasRenderingContext2D, style: LineStyle) {
  context.strokeStyle = style.color
  context.lineWidth = style.width ?? 1
  context.globalAlpha = style.alpha ?? 1
  context.setLineDash(style.dash ?? [])
}

export function polygonPath(context: CanvasRenderingContext2D, points: readonly CssXY[]) {
  context.beginPath()
  points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)))
  context.closePath()
}

export function fillPolygon(context: CanvasRenderingContext2D, points: readonly CssXY[], color: string, alpha: number) {
  context.save()
  polygonPath(context, points)
  context.globalAlpha = alpha
  context.fillStyle = color
  context.fill()
  context.restore()
}

export function strokePolygon(context: CanvasRenderingContext2D, points: readonly CssXY[], style: LineStyle, closed = true) {
  context.save()
  applyStroke(context, style)
  if (closed) polygonPath(context, points)
  else {
    context.beginPath()
    points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)))
  }
  context.stroke()
  context.restore()
}

export function centroid(points: readonly CssXY[]): CssXY {
  const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 })
  return { x: sum.x / points.length, y: sum.y / points.length }
}

/** Corner labels pushed away from the polygon centroid so they never sit on the edges. */
export function labelCorners(
  renderer: SoftwareRenderer,
  context: CanvasRenderingContext2D,
  points: readonly CssXY[],
  labels: readonly string[],
  color: string,
  push = 14,
) {
  const center = centroid(points)
  points.forEach((point, index) => {
    const dx = point.x - center.x
    const dy = point.y - center.y
    const length = Math.hypot(dx, dy) || 1
    renderer.fillCssLabel(context, point.x + (dx / length) * push, point.y + (dy / length) * push, labels[index], {
      color, align: 'center', background: LABEL_BACKGROUND, font: LABEL_FONT,
    })
  })
}
