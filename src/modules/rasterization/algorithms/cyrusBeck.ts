import { EPS } from '../types'
import type { ClipResult, Point, Quadrilateral } from '../types'
import { isValidQuadrilateral } from './polygon'

export type CyrusBeckStep = { tEnter: number; tLeave: number } & (
  | { kind: 'initial' }
  | {
    kind: 'edge'
    edgeIndex: number
    normal: Point
    num: number
    denom: number
    classification: 'entering' | 'leaving' | 'parallel'
    tHit: number | null
  }
  | { kind: 'result'; status: ClipResult['status'] }
)

export function traceCyrusBeck(a: Point, b: Point, vertices: Quadrilateral) {
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite) || !isValidQuadrilateral(vertices, 64)) {
    throw new RangeError('Clipping requires finite endpoints and a strictly convex CCW quadrilateral.')
  }

  const dx = b.x - a.x
  const dy = b.y - a.y
  const pointAt = (t: number) => ({ x: a.x + t * dx, y: a.y + t * dy })
  let tEnter = 0
  let tLeave = 1
  const steps: CyrusBeckStep[] = [{ kind: 'initial', tEnter, tLeave }]

  function finish(result: ClipResult) {
    steps.push({ kind: 'result', status: result.status, tEnter, tLeave })
    return { ...result, steps }
  }

  for (let edgeIndex = 0; edgeIndex < 4; edgeIndex++) {
    const v = vertices[edgeIndex]
    const next = vertices[(edgeIndex + 1) % 4]
    const normal = { x: v.y - next.y, y: next.x - v.x }
    const num = normal.x * (a.x - v.x) + normal.y * (a.y - v.y)
    const denom = normal.x * dx + normal.y * dy
    const edge = { edgeIndex, normal, num, denom }

    // A zero-length segment is parallel to every edge, so these are also its four containment tests.
    if (Math.abs(denom) <= EPS) {
      steps.push({ kind: 'edge', ...edge, classification: 'parallel', tHit: null, tEnter, tLeave })
      if (num < -EPS) {
        return finish({ status: 'rejected', reason: 'parallel-outside', visible: null, intersections: [] })
      }
      continue
    }

    const tHit = -num / denom
    const classification = denom > 0 ? 'entering' : 'leaving'
    if (classification === 'entering') tEnter = Math.max(tEnter, tHit)
    else tLeave = Math.min(tLeave, tHit)
    steps.push({ kind: 'edge', ...edge, classification, tHit, tEnter, tLeave })
    if (tEnter - tLeave > EPS) {
      return finish({ status: 'rejected', reason: 'entry-past-exit', visible: null, intersections: [] })
    }
  }

  const start = pointAt(tEnter)
  if (Math.abs(tEnter - tLeave) <= EPS) {
    return finish({ status: 'point', visible: { a: start, b: start }, intersections: [start] })
  }
  const end = pointAt(tLeave)
  const intersections = []
  if (tEnter > EPS) intersections.push(start)
  if (1 - tLeave > EPS) intersections.push(end)
  return finish({
    status: intersections.length ? 'clipped' : 'accepted',
    visible: { a: start, b: end },
    intersections,
  })
}
