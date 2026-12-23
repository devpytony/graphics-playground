import type { Point, Segment } from '../types'
import type { GridViewport } from './gridViewport'

export type RasterCanvas = ReturnType<typeof prepareCanvas>

export function prepareCanvas(context: CanvasRenderingContext2D, view: GridViewport) {
  const { canvas } = context
  if (canvas.width !== view.pixelWidth) canvas.width = view.pixelWidth
  if (canvas.height !== view.pixelHeight) canvas.height = view.pixelHeight
  context.setTransform(canvas.width / view.width, 0, 0, canvas.height / view.height, 0, 0)
  const styles = getComputedStyle(canvas)
  const token = (name: string) => styles.getPropertyValue(`--${name}`).trim()
  const colors = {
    background: token('background'), surface: token('surface'), canvas: token('canvas'),
    border: token('border'), muted: token('muted'), text: token('text'), accent: token('accent'),
    current: token('accent-hover'), pixel: token('brand-blue'), line: token('brand-orange'),
    violet: token('violet'), danger: token('danger'),
  }
  context.fillStyle = colors.canvas
  context.fillRect(0, 0, view.width, view.height)
  context.font = `11px ${token('font-family')}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  return { context, view, colors }
}

export function stroke(context: CanvasRenderingContext2D, a: Point, b: Point, color: string, width = 1, dash: number[] = []) {
  context.beginPath()
  context.moveTo(a.x, a.y)
  context.lineTo(b.x, b.y)
  context.strokeStyle = color
  context.lineWidth = width
  context.setLineDash(dash)
  context.stroke()
  context.setLineDash([])
}

export function paintGrid({ context, view, colors }: RasterCanvas, gridLines: boolean, coords: boolean) {
  const { grid, left, top, side, cell, lineInterval, majorInterval, labelInterval } = view
  if (gridLines) {
    for (let i = 0; i <= grid; i += lineInterval) {
      const x = left + i * cell
      const y = top + i * cell
      context.globalAlpha = i % majorInterval === 0 ? 0.48 : 0.25
      stroke(context, { x, y: top }, { x, y: top + side }, colors.border)
      stroke(context, { x: left, y }, { x: left + side, y }, colors.border)
    }
    context.globalAlpha = 1
  }
  if (coords) {
    context.fillStyle = colors.muted
    for (let i = 0; i < grid; i += labelInterval) {
      const { x, y } = view.project({ x: i, y: i })
      context.fillText(String(i), x, top + side + 13)
      context.fillText(String(i), left - 14, y)
    }
  }
}

export function paintPixel({ context, view }: RasterCanvas, point: Point, color: string) {
  const { x, y } = view.project(point)
  const inset = Math.min(1.5, view.cell * 0.09)
  const size = view.cell - inset * 2
  context.fillStyle = color
  context.fillRect(x - size / 2, y - size / 2, size, size)
}

export function paintEndpoints({ context, view, colors }: RasterCanvas, { a, b }: Segment, current?: Point) {
  const overlap = a.x === b.x && a.y === b.y
  function handle(point: Point, label: string) {
    const { x, y } = view.project(point)
    const radius = overlap ? 11 : 8
    // On small cells the handle can completely cover the current pixel.
    const highlight = current?.x === point.x && current.y === point.y && view.cell < 2 * radius + 6
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    context.fillStyle = highlight ? colors.current : colors.surface
    context.fill()
    context.lineWidth = 2
    context.strokeStyle = highlight ? colors.text : colors.line
    context.stroke()
    context.fillStyle = highlight ? colors.surface : colors.line
    context.fillText(label, x, y)
  }
  handle(a, overlap ? 'AB' : 'A')
  if (!overlap) handle(b, 'B')
}
