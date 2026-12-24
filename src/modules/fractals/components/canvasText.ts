import type { FrameSize } from '../types'

const PADDING = 4
export const LABEL_FONT = '11px ui-monospace, SFMono-Regular, Consolas, monospace'

/** Top-left corner that keeps a `width × height` box inside the canvas. */
export function clampBox(x: number, y: number, width: number, height: number, bounds: FrameSize): { x: number; y: number } {
  return {
    x: Math.max(2, Math.min(x, bounds.width - width - 2)),
    y: Math.max(2, Math.min(y, bounds.height - height - 2)),
  }
}

/**
 * Draws a readable callout near `(x, y)` (bottom-left anchored), moved as needed so it never clips. Text that is
 * wider than the canvas is compressed to fit.
 */
export function drawLabel(
  context: CanvasRenderingContext2D, text: string, x: number, y: number, bounds: FrameSize, color = '#e9edf2',
): void {
  context.save()
  context.font = LABEL_FONT
  const textWidth = Math.min(context.measureText(text).width, bounds.width - 4 - 2 * PADDING)
  const width = textWidth + 2 * PADDING
  const height = 17
  const box = clampBox(x, y - height, width, height, bounds)
  context.fillStyle = '#0c121ad9'
  context.fillRect(box.x, box.y, width, height)
  context.fillStyle = color
  context.textBaseline = 'middle'
  context.fillText(text, box.x + PADDING, box.y + height / 2 + 0.5, textWidth)
  context.restore()
}
