import type { GridSize, Point } from '../types'

export interface BresenhamStep {
  point: Point
  decision: 'straight' | 'diagonal' | null
  dBefore: number | null
  dAfter: number
  candidates: Point[]
}

export function rescalePoint(point: Point, oldSize: GridSize, newSize: GridSize): Point {
  function rescale(c: number) {
    const index = Math.round(((c + 0.5) / oldSize) * newSize - 0.5)
    return Math.max(0, Math.min(newSize - 1, index))
  }

  return { x: rescale(point.x), y: rescale(point.y) }
}

export function traceBresenham(a: Point, b: Point) {
  if (![a.x, a.y, b.x, b.y].every(Number.isSafeInteger)) {
    throw new RangeError('Bresenham endpoints must be integer cells.')
  }

  const dx = Math.abs(b.x - a.x)
  const dy = Math.abs(b.y - a.y)
  const sx = Math.sign(b.x - a.x)
  const sy = Math.sign(b.y - a.y)
  const xMajor = dx >= dy
  const dMajor = Math.max(dx, dy)
  const dMinor = Math.min(dx, dy)
  const d0 = 2 * dMinor - dMajor
  const incStraight = 2 * dMinor
  const incDiagonal = 2 * (dMinor - dMajor)

  const steps: BresenhamStep[] = []
  let point = a
  let d = d0
  let dBefore: number | null = null
  let decision: BresenhamStep['decision'] = null
  for (let k = 0; k <= dMajor; k++) {
    const candidates: Point[] = []
    steps.push({ point, decision, dBefore, dAfter: d, candidates })
    if (k === dMajor) break

    const { x, y } = point
    const straight = xMajor ? { x: x + sx, y } : { x, y: y + sy }
    const diagonal = { x: x + sx, y: y + sy }
    // Predictions are mathematical neighbors, independent of viewport bounds.
    candidates.push(straight)
    if (dMinor !== 0) candidates.push(diagonal)

    dBefore = d
    if (d < 0) {
      point = straight
      decision = 'straight'
      d += incStraight
    } else {
      point = diagonal
      decision = 'diagonal'
      d += incDiagonal
    }
  }

  return { dx, dy, xMajor, dMajor, dMinor, d0, incStraight, incDiagonal, steps }
}
