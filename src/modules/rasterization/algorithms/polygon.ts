import type { ClipGridSize, Point, Quadrilateral, Rectangle } from '../types'
import { rescalePoint, traceBresenham } from './bresenham'

export function isValidRectangle({ xMin, yMin, xMax, yMax }: Rectangle, grid: ClipGridSize) {
  return [xMin, yMin, xMax, yMax].every(Number.isSafeInteger) &&
    xMin >= 0 && yMin >= 0 && xMax < grid && yMax < grid && xMax > xMin && yMax > yMin
}

export function defaultWindow(grid: ClipGridSize): Rectangle {
  return { xMin: grid / 4, yMin: grid / 4, xMax: grid * 3 / 4, yMax: grid * 3 / 4 }
}

// Corners follow rectangleToPolygon: 0 = (xMin, yMin), 1 = (xMax, yMin), 2 = (xMax, yMax), 3 = (xMin, yMax).
export function resizeRectangle(rectangle: Rectangle, corner: number, target: Point, grid: ClipGridSize): Rectangle {
  if (!Number.isInteger(corner) || corner < 0 || corner >= 4) throw new RangeError('A rectangle has four corners.')
  const bound = (value: number, low: number, high: number, current: number) =>
    low <= high ? Math.max(low, Math.min(high, value)) : current
  const { xMin, yMin, xMax, yMax } = rectangle
  const left = corner === 0 || corner === 3
  const bottom = corner === 0 || corner === 1
  return {
    xMin: left ? bound(target.x, 0, xMax - 2, xMin) : xMin,
    yMin: bottom ? bound(target.y, 0, yMax - 2, yMin) : yMin,
    xMax: left ? xMax : bound(target.x, xMin + 2, grid - 1, xMax),
    yMax: bottom ? yMax : bound(target.y, yMin + 2, grid - 1, yMax),
  }
}

export function growRectangle(rectangle: Rectangle, grid: ClipGridSize): Rectangle {
  const grow = (low: number, high: number) => {
    if (high - low >= 2) return [low, high]
    const end = Math.min(grid - 1, low + 2)
    return [end - 2, end]
  }
  const [xMin, xMax] = grow(rectangle.xMin, rectangle.xMax)
  const [yMin, yMax] = grow(rectangle.yMin, rectangle.yMax)
  return { xMin, yMin, xMax, yMax }
}

export function rescaleRectangle(rectangle: Rectangle, from: ClipGridSize, to: ClipGridSize): Rectangle {
  const min = rescalePoint({ x: rectangle.xMin, y: rectangle.yMin }, from, to)
  const max = rescalePoint({ x: rectangle.xMax, y: rectangle.yMax }, from, to)
  const next = { xMin: min.x, yMin: min.y, xMax: max.x, yMax: max.y }
  return isValidRectangle(next, to) ? next : defaultWindow(to)
}

export function rescalePolygon(vertices: Quadrilateral, from: ClipGridSize, to: ClipGridSize): Quadrilateral {
  const next = vertices.map(vertex => rescalePoint(vertex, from, to))
  return isValidQuadrilateral(next, to) ? next : rectangleToPolygon(defaultWindow(to))
}

export function isValidQuadrilateral(vertices: readonly Point[], grid: ClipGridSize): vertices is Quadrilateral {
  if (vertices.length !== 4) return false
  for (const { x, y } of vertices) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= grid || y >= grid) return false
  }

  let twiceArea = 0
  for (let i = 0; i < 4; i++) {
    const a = vertices[i]
    const b = vertices[(i + 1) % 4]
    const c = vertices[(i + 2) % 4]
    const dx = b.x - a.x
    const dy = b.y - a.y
    if (dx * dx + dy * dy < 4) return false
    if (dx * (c.y - b.y) - dy * (c.x - b.x) <= 0) return false
    twiceArea += a.x * b.y - a.y * b.x
  }
  return twiceArea >= 8
}

export function rectangleToPolygon({ xMin, yMin, xMax, yMax }: Rectangle): Quadrilateral {
  return [
    { x: xMin, y: yMin },
    { x: xMax, y: yMin },
    { x: xMax, y: yMax },
    { x: xMin, y: yMax },
  ]
}

export function polygonToRectangle(vertices: Quadrilateral): Rectangle {
  const xs = vertices.map(point => point.x)
  const ys = vertices.map(point => point.y)
  return { xMin: Math.min(...xs), yMin: Math.min(...ys), xMax: Math.max(...xs), yMax: Math.max(...ys) }
}

export function translatePolygon(vertices: Quadrilateral, delta: Point, grid: ClipGridSize): Quadrilateral {
  if (!Number.isInteger(delta.x) || !Number.isInteger(delta.y)) {
    throw new RangeError('Window translation requires integer offsets.')
  }
  const { xMin, yMin, xMax, yMax } = polygonToRectangle(vertices)
  const dx = Math.max(-xMin, Math.min(grid - 1 - xMax, delta.x))
  const dy = Math.max(-yMin, Math.min(grid - 1 - yMax, delta.y))
  const move = ({ x, y }: Point) => ({ x: x + dx, y: y + dy })
  return [move(vertices[0]), move(vertices[1]), move(vertices[2]), move(vertices[3])]
}

export function translateRectangle(rectangle: Rectangle, delta: Point, grid: ClipGridSize): Rectangle {
  return polygonToRectangle(translatePolygon(rectangleToPolygon(rectangle), delta, grid))
}

export function clampVertexDrag(vertices: Quadrilateral, index: number, target: Point, grid: ClipGridSize) {
  if (!Number.isInteger(index) || index < 0 || index >= 4 || !isValidQuadrilateral(vertices, grid)) {
    throw new RangeError('A drag must start at a vertex of a valid quadrilateral.')
  }

  const candidate = [...vertices]
  const { steps } = traceBresenham(vertices[index], target)
  // Search the original A-to-B trace backwards; reversing the line would change tie cells.
  for (let k = steps.length - 1; k > 0; k--) {
    candidate[index] = steps[k].point
    if (isValidQuadrilateral(candidate, grid)) {
      return { vertices: candidate, blocked: k !== steps.length - 1 }
    }
  }
  return { vertices, blocked: steps.length > 1 }
}
