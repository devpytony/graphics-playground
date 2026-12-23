import { segmentColor } from '../algorithms/multiLine'
import { paintEndpoints, paintGrid, paintPixel, stroke, type RasterCanvas } from './canvas'
import { direction, type DrawingScene } from './scene'

export function paintLineDrawing(canvas: RasterCanvas, scene: DrawingScene, step: number) {
  const { context, view, colors } = canvas
  paintGrid(canvas, scene.gridLines, scene.coords)

  if (scene.mode !== 'line') {
    if (scene.mode === 'string-art') {
      const origin = scene.segments[0].a.x
      const start = scene.layout === 'corner' ? origin : -0.5
      const end = scene.layout === 'corner' ? scene.grid - 1 - origin : scene.grid - 0.5
      context.globalAlpha = 0.32
      stroke(context, view.project({ x: origin, y: start }), view.project({ x: origin, y: end }), colors.muted)
      stroke(context, view.project({ x: start, y: origin }), view.project({ x: end, y: origin }), colors.muted)
      context.globalAlpha = 1
    }
    for (let index = 0; index < step; index++) {
      const color = segmentColor(scene.palette, index, scene.segments.length)
      for (const pixel of scene.segments[index].pixels) paintPixel(canvas, pixel, color)
    }
    return
  }

  const current = scene.trace.steps[step]
  if (scene.pixels) {
    for (let i = 0; i < step; i++) paintPixel(canvas, scene.trace.steps[i].point, colors.pixel)
    paintPixel(canvas, current.point, colors.current)
    const { x, y } = view.project(current.point)
    const size = view.cell * 0.82
    context.lineWidth = Math.min(1.5, size / 4)
    context.strokeStyle = colors.text
    context.strokeRect(x - size / 2, y - size / 2, size, size)
  }
  if (scene.ideal) stroke(context, view.project(scene.a), view.project(scene.b), colors.line, 2)
  if (scene.pixels) {
    context.save()
    context.setLineDash([3, 2])
    context.strokeStyle = colors.violet
    context.fillStyle = colors.violet
    context.lineWidth = Math.min(1.6, view.cell / 3)
    for (const point of current.candidates) {
      if (point.x < 0 || point.y < 0 || point.x >= scene.grid || point.y >= scene.grid) continue
      const { x, y } = view.project(point)
      const size = view.cell * 0.82
      context.strokeRect(x - size / 2, y - size / 2, size, size)
      if (view.cell >= 20) context.fillText(direction(current.point, point), x, y)
    }
    context.restore()
  }
  paintEndpoints(canvas, scene, scene.pixels ? current.point : undefined)
}
