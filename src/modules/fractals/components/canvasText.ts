import type { FrameSize } from '../types'

const PADDING = 4
export const LABEL_HEIGHT = 17
export const LABEL_FONT = '11px ui-monospace, SFMono-Regular, Consolas, monospace'

/** Top-left corner that keeps a `width × height` box inside the canvas. */
export function clampBox(x: number, y: number, width: number, height: number, bounds: FrameSize): { x: number; y: number } {
  return {
    x: Math.max(2, Math.min(x, bounds.width - width - 2)),
    y: Math.max(2, Math.min(y, bounds.height - height - 2)),
  }
}

/** Width of the box `drawLabel` paints behind `text` when it has room, in the font actually rendered. */
export function labelWidth(context: CanvasRenderingContext2D, text: string): number {
  context.save()
  context.font = LABEL_FONT
  const width = context.measureText(text).width + 2 * PADDING
  context.restore()
  return width
}

/**
 * Draws a readable callout near `(x, y)` (bottom-left anchored), moved as needed so it never clips. It stays right
 * of `minX`; text that is wider than the remaining space is compressed to fit.
 */
export function drawLabel(
  context: CanvasRenderingContext2D, text: string, x: number, y: number, bounds: FrameSize, color = '#e9edf2', minX = 0,
): void {
  context.save()
  context.font = LABEL_FONT
  const space = bounds.width - minX
  const textWidth = Math.min(context.measureText(text).width, space - 4 - 2 * PADDING)
  const width = textWidth + 2 * PADDING
  const box = clampBox(x - minX, y - LABEL_HEIGHT, width, LABEL_HEIGHT, { width: space, height: bounds.height })
  const left = minX + box.x
  context.fillStyle = '#0c121ad9'
  context.fillRect(left, box.y, width, LABEL_HEIGHT)
  context.fillStyle = color
  context.textBaseline = 'middle'
  context.fillText(text, left + PADDING, box.y + LABEL_HEIGHT / 2 + 0.5, textWidth)
  context.restore()
}
