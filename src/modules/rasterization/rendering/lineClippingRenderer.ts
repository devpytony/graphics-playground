import { traceBresenham } from '../algorithms/bresenham'
import { outcode } from '../algorithms/cohenSutherland'
import { rectangleToPolygon } from '../algorithms/polygon'
import type { Point, Rectangle } from '../types'
import { paintEndpoints, paintGrid, paintPixel, stroke, type RasterCanvas } from './canvas'
import { roundedSegment, type ClippingScene } from './scene'

export interface BlockedDrag {
  index: number
  target: Point
}

function path(context: CanvasRenderingContext2D, points: Point[]) {
  context.moveTo(points[0].x, points[0].y)
  for (const point of points.slice(1)) context.lineTo(point.x, point.y)
  context.closePath()
}

function paintRegions({ context, view, colors }: RasterCanvas, rect: Rectangle) {
  const { xMin, xMax, yMin, yMax } = rect
  const { left, top, side, grid, project } = view
  context.globalAlpha = 0.5
  for (const bound of [xMin, xMax]) {
    const { x } = project({ x: bound, y: 0 })
    stroke(context, { x, y: top }, { x, y: top + side }, colors.accent, 1, [5, 4])
  }
  for (const bound of [yMin, yMax]) {
    const { y } = project({ x: 0, y: bound })
    stroke(context, { x: left, y }, { x: left + side, y }, colors.accent, 1, [5, 4])
  }
  context.globalAlpha = 1
  const centers = (low: number, high: number) => [(low - 0.5) / 2, (low + high) / 2, (high + grid - 0.5) / 2]
  for (const x of centers(xMin, xMax)) {
    for (const y of centers(yMin, yMax)) {
      const code = outcode({ x, y }, rect)
      const point = project({ x, y })
      context.fillStyle = code === 0 ? colors.accent : colors.muted
      context.fillText(code.toString(2).padStart(4, '0'), point.x, point.y)
    }
  }
}

function paintHalfPlane({ context, view, colors }: RasterCanvas, a: Point, b: Point, normal: Point) {
  const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const length = Math.hypot(normal.x, normal.y)
  const nx = normal.x / length
  const ny = -normal.y / length
  const alongEdge = (distance: number) => ({ x: center.x + ny * distance, y: center.y - nx * distance })
  context.save()
  context.beginPath()
  context.rect(view.left, view.top, view.side, view.side)
  context.clip()
  stroke(context, alongEdge(-2 * view.side), alongEdge(2 * view.side), colors.violet, 1.5, [5, 4])
  context.restore()
  stroke(context, a, b, colors.violet, 3)
  const tip = { x: center.x + nx * 28, y: center.y + ny * 28 }
  stroke(context, center, tip, colors.violet, 2)
  for (const side of [-4, 4]) {
    stroke(context, tip, { x: tip.x - nx * 7 + ny * side, y: tip.y - ny * 7 - nx * side }, colors.violet, 2)
  }
}

function paintIntersection({ context, view, colors }: RasterCanvas, point: Point) {
  const { x, y } = view.project(point)
  context.beginPath()
  path(context, [{ x, y: y - 6 }, { x: x + 6, y }, { x, y: y + 6 }, { x: x - 6, y }])
  context.fillStyle = colors.text
  context.fill()
  context.strokeStyle = colors.line
  context.lineWidth = 2
  context.stroke()
}

export function paintLineClipping(canvas: RasterCanvas, scene: ClippingScene, step: number, ghost?: BlockedDrag) {
  const { context, view, colors } = canvas
  const { project } = view
  const vertices = scene.mode === 'rectangle' ? rectangleToPolygon(scene.rect) : scene.poly
  const corners = vertices.map(project)
  const final = step === scene.maxStep
  paintGrid(canvas, scene.gridLines, scene.coords)
  context.beginPath()
  context.rect(view.left, view.top, view.side, view.side)
  path(context, corners)
  context.globalAlpha = 0.58
  context.fillStyle = colors.background
  context.fill('evenodd')
  context.globalAlpha = 1
  if (scene.mode === 'rectangle' && scene.codes) paintRegions(canvas, scene.rect)
  context.beginPath()
  path(context, corners)
  context.strokeStyle = colors.accent
  context.lineWidth = 2
  context.stroke()

  const rejected = final && scene.trace.status === 'rejected'
  stroke(context, project(scene.a), project(scene.b), rejected ? colors.danger : colors.muted, 2, [5, 4])
  if (final && scene.trace.visible) {
    const { a, b } = scene.trace.visible
    if (scene.rasterization) {
      const rounded = roundedSegment(scene.trace.visible, scene.grid)
      for (const frame of traceBresenham(rounded.a, rounded.b).steps) paintPixel(canvas, frame.point, colors.pixel)
    }
    stroke(context, project(a), project(b), colors.line, 3)
  } else if (scene.mode === 'rectangle') {
    const frame = scene.trace.steps[step]
    if (frame.kind === 'clip') {
      stroke(context, project(frame.a), project(frame.b), colors.line, 2)
      paintIntersection(canvas, frame.intersection)
    }
  } else {
    const frame = scene.trace.steps[step]
    if (frame.kind === 'edge') {
      const { edgeIndex, normal, tEnter, tLeave } = frame
      paintHalfPlane(canvas, corners[edgeIndex], corners[(edgeIndex + 1) % 4], normal)
      const at = (t: number) => project({
        x: scene.a.x + t * (scene.b.x - scene.a.x),
        y: scene.a.y + t * (scene.b.y - scene.a.y),
      })
      if (tEnter <= tLeave) stroke(context, at(tEnter), at(tLeave), colors.line, 2)
    }
  }

  corners.forEach(({ x, y }, index) => {
    context.beginPath()
    if (scene.mode === 'rectangle') context.rect(x - 4.5, y - 4.5, 9, 9)
    else context.arc(x, y, 6, 0, Math.PI * 2)
    context.fillStyle = colors.surface
    context.fill()
    context.strokeStyle = colors.accent
    context.lineWidth = 2
    context.stroke()
    if (scene.mode === 'freeform') {
      context.fillStyle = colors.accent
      context.fillText(`V${index}`, x, y + (y < view.height / 2 ? -15 : 15))
    }
  })
  if (scene.mode === 'freeform' && ghost) {
    const target = project(ghost.target)
    context.save()
    context.setLineDash([4, 4])
    context.strokeStyle = colors.danger
    context.globalAlpha = 0.75
    context.beginPath()
    path(context, corners.with(ghost.index, target))
    context.stroke()
    context.beginPath()
    context.arc(target.x, target.y, 7, 0, Math.PI * 2)
    context.stroke()
    context.restore()
  }
  paintEndpoints(canvas, scene)
  if (final) {
    for (const point of scene.trace.intersections) paintIntersection(canvas, point)
  }
}
