import type { ClipGridSize, Point, Quadrilateral, Rectangle } from '../types'
import { traceBresenham } from './bresenham'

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
