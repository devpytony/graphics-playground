import { EPS } from '../types'
import type { ClipResult, Point, Rectangle, Segment } from '../types'

export const TOP = 0b1000
export const BOTTOM = 0b0100
export const RIGHT = 0b0010
export const LEFT = 0b0001

type Boundary = 'top' | 'bottom' | 'right' | 'left'

export type CohenSutherlandStep = Segment & { codeA: number; codeB: number } & (
  | { kind: 'initial' | 'accepted' | 'rejected' }
  | { kind: 'clip'; endpoint: 'a' | 'b'; boundary: Boundary; intersection: Point }
)

export function outcode({ x, y }: Point, { xMin, yMin, xMax, yMax }: Rectangle): number {
  let code = 0
  if (y > yMax + EPS) code |= TOP
  if (y < yMin - EPS) code |= BOTTOM
  if (x > xMax + EPS) code |= RIGHT
  if (x < xMin - EPS) code |= LEFT
  return code
}

function intersect(a: Point, b: Point, code: number, rectangle: Rectangle): { boundary: Boundary; intersection: Point } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const atY = (y: number) => ({ x: a.x + dx * (y - a.y) / dy, y })
  const atX = (x: number) => ({ x, y: a.y + dy * (x - a.x) / dx })

  if (code & TOP) return { boundary: 'top', intersection: atY(rectangle.yMax) }
  if (code & BOTTOM) return { boundary: 'bottom', intersection: atY(rectangle.yMin) }
  if (code & RIGHT) return { boundary: 'right', intersection: atX(rectangle.xMax) }
  return { boundary: 'left', intersection: atX(rectangle.xMin) }
}

export function traceCohenSutherland(a: Point, b: Point, rectangle: Rectangle): ClipResult & { steps: CohenSutherlandStep[] } {
  const { xMin, yMin, xMax, yMax } = rectangle
  if (![a.x, a.y, b.x, b.y, xMin, yMin, xMax, yMax].every(Number.isFinite) || xMin >= xMax || yMin >= yMax) {
    throw new RangeError('Clipping requires finite endpoints and an ordered rectangle.')
  }

  const steps: CohenSutherlandStep[] = []
  const initialA = outcode(a, rectangle)
  const initialB = outcode(b, rectangle)
  let codeA = initialA
  let codeB = initialB
  for (let iteration = 0; iteration < 8; iteration++) {
    if ((codeA | codeB) === 0) {
      steps.push({ kind: 'accepted', a, b, codeA, codeB })
      if (iteration === 0) return { steps, status: 'accepted', visible: { a, b }, intersections: [] }
      if (Math.abs(a.x - b.x) <= EPS && Math.abs(a.y - b.y) <= EPS) {
        return { steps, status: 'point', visible: { a, b: a }, intersections: [a] }
      }
      // An intermediate cut can be on an extended boundary, outside the actual window.
      const intersections = []
      if (initialA) intersections.push(a)
      if (initialB) intersections.push(b)
      return { steps, status: 'clipped', visible: { a, b }, intersections }
    }
    if ((codeA & codeB) !== 0) {
      steps.push({ kind: 'rejected', a, b, codeA, codeB })
      return { steps, status: 'rejected', visible: null, intersections: [], reason: 'shared-outcode' }
    }
    if (iteration === 0) steps.push({ kind: 'initial', a, b, codeA, codeB })

    const endpoint = codeA !== 0 ? 'a' : 'b'
    const { boundary, intersection } = intersect(a, b, codeA || codeB, rectangle)
    if (endpoint === 'a') {
      a = intersection
      codeA = outcode(a, rectangle)
    } else {
      b = intersection
      codeB = outcode(b, rectangle)
    }
    steps.push({ kind: 'clip', endpoint, boundary, intersection, a, b, codeA, codeB })
  }
  throw new Error('Cohen-Sutherland exceeded eight iterations.')
}
