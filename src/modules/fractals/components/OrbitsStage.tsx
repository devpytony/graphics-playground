import { useRef, type PointerEvent } from 'react'
import { addI, magnitude, square, squarePlus, timesI, type Orbit, type PatienceResult } from '../engine/orbits'
import { COORDINATE_LIMIT } from '../presets'
import type { Complex, FrameSize } from '../types'
import { drawLabel } from './canvasText'
import { PaintCanvas } from './PaintCanvas'

/** Half-width of the square view of the complex plane. */
const PLANE_EXTENT = 2.4

const COLORS = {
  axis: '#405267', grid: '#24364a', unit: '#5e7084', horizon: '#ffc284', text: '#e9edf2', muted: '#a4b5c8',
  accent: '#85cefa', success: '#6ee7b7', violet: '#d7bcff', danger: '#ffa4a4',
}

export function complexLabel({ re, im }: Complex, digits = 3): string {
  const sign = im < 0 ? '−' : '+'
  return `${re.toFixed(digits).replace('-', '−')} ${sign} ${Math.abs(im).toFixed(digits)}i`
}

const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉'
export const subscript = (value: number) => String(value).replace(/\d/g, digit => SUBSCRIPTS[Number(digit)])

function toCanvas({ re, im }: Complex, { width, height }: FrameSize) {
  return { x: (re / PLANE_EXTENT + 1) * width / 2, y: (1 - im / PLANE_EXTENT) * height / 2 }
}

/** Pulls an off-view point back to the view edge along the ray from the origin. */
function clip(point: { x: number; y: number }, { width, height }: FrameSize) {
  const dx = point.x - width / 2
  const dy = point.y - height / 2
  const scale = Math.min(1, (width / 2 - 10) / Math.abs(dx || 1), (height / 2 - 10) / Math.abs(dy || 1))
  return { x: width / 2 + dx * scale, y: height / 2 + dy * scale, clipped: scale < 1 }
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, dash: number[] = []) {
  context.save()
  context.strokeStyle = color
  context.setLineDash(dash)
  context.beginPath()
  context.arc(x, y, radius, 0, 2 * Math.PI)
  context.stroke()
  context.restore()
}

function dot(context: CanvasRenderingContext2D, x: number, y: number, color: string, radius = 4) {
  context.fillStyle = color
  context.beginPath()
  context.arc(x, y, radius, 0, 2 * Math.PI)
  context.fill()
}

function line(context: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, color: string, width = 1.5) {
  context.strokeStyle = color
  context.lineWidth = width
  context.beginPath()
  context.moveTo(from.x, from.y)
  context.lineTo(to.x, to.y)
  context.stroke()
  context.lineWidth = 1
}

function arrow(context: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, color: string) {
  line(context, from, to, color, 2)
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  context.fillStyle = color
  context.beginPath()
  context.moveTo(to.x, to.y)
  context.lineTo(to.x - 9 * Math.cos(angle - 0.4), to.y - 9 * Math.sin(angle - 0.4))
  context.lineTo(to.x - 9 * Math.cos(angle + 0.4), to.y - 9 * Math.sin(angle + 0.4))
  context.fill()
}

function drawPlane(context: CanvasRenderingContext2D, size: FrameSize) {
  const origin = toCanvas({ re: 0, im: 0 }, size)
  context.lineWidth = 1
  for (let value = -2; value <= 2; value++) {
    const point = toCanvas({ re: value, im: value }, size)
    line(context, { x: point.x, y: 0 }, { x: point.x, y: size.height }, value ? COLORS.grid : COLORS.axis, 1)
    line(context, { x: 0, y: point.y }, { x: size.width, y: point.y }, value ? COLORS.grid : COLORS.axis, 1)
  }
  drawLabel(context, 'Re', size.width - 26, origin.y - 4, size, COLORS.muted)
  drawLabel(context, 'Im', origin.x + 4, 18, size, COLORS.muted)
}

const radiusPx = (value: number, size: FrameSize) => value / PLANE_EXTENT * size.width / 2

function paintComplex(context: CanvasRenderingContext2D, size: FrameSize, z: Complex, c: Complex) {
  drawPlane(context, size)
  const origin = toCanvas({ re: 0, im: 0 }, size)
  circle(context, origin.x, origin.y, radiusPx(1, size), COLORS.unit, [3, 4])
  const vectors: [Complex, string, string][] = [
    [squarePlus(z, c), 'z² + c', COLORS.horizon],
    [square(z), 'z²', COLORS.violet],
    [timesI(z), 'iz', COLORS.success],
    [addI(z), 'z + i', COLORS.accent],
    [z, 'z', COLORS.text],
  ]
  // The translation from z² to z² + c is the vector c.
  line(context, clip(toCanvas(square(z), size), size), clip(toCanvas(squarePlus(z, c), size), size), COLORS.danger, 1)
  for (const [value, name, color] of vectors) {
    const end = clip(toCanvas(value, size), size)
    arrow(context, origin, end, color)
    drawLabel(context, end.clipped ? `${name} → off view` : name, end.x + 8, end.y - 4, size, color)
  }
  const handle = toCanvas(c, size)
  const clipped = clip(handle, size)
  arrow(context, origin, clipped, COLORS.danger)
  circle(context, clipped.x, clipped.y, 8, COLORS.danger)
  drawLabel(context, 'c', clipped.x + 10, clipped.y + 16, size, COLORS.danger)
  const zPoint = clip(toCanvas(z, size), size)
  circle(context, zPoint.x, zPoint.y, 8, COLORS.text)
}

interface ComplexPlaneProps {
  z: Complex
  c: Complex
  onZ: (z: Complex) => void
  onC: (c: Complex) => void
}

const round = (value: number) => Math.min(COORDINATE_LIMIT, Math.max(-COORDINATE_LIMIT, Number(value.toFixed(2))))

export function ComplexPlaneCanvas({ z, c, onZ, onC }: ComplexPlaneProps) {
  const dragging = useRef<'z' | 'c' | null>(null)

  const locate = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const size = { width: rect.width, height: rect.height }
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const value = { re: round((x / size.width * 2 - 1) * PLANE_EXTENT), im: round((1 - y / size.height * 2) * PLANE_EXTENT) }
    const distance = (point: Complex) => Math.hypot(toCanvas(point, size).x - x, toCanvas(point, size).y - y)
    return { value, nearC: distance(c) <= 22 && distance(c) < distance(z) }
  }

  return (
    <PaintCanvas
      paint={(context, size) => paintComplex(context, size, z, c)}
      role="img"
      tabIndex={0}
      data-interactive
      aria-label={`Complex plane with z = ${complexLabel(z)} and c = ${complexLabel(c)}. Drag z or c; arrow keys move z, Shift and arrows move c.`}
      onPointerDown={event => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const { value, nearC } = locate(event)
        dragging.current = nearC ? 'c' : 'z'
        if (!nearC) onZ(value)
      }}
      onPointerMove={event => {
        if (!dragging.current) return
        const { value } = locate(event)
        if (dragging.current === 'c') onC(value)
        else onZ(value)
      }}
      onPointerUp={() => { dragging.current = null }}
      onPointerCancel={() => { dragging.current = null }}
      onKeyDown={event => {
        const moves: Record<string, [number, number]> = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }
        const move = moves[event.key]
        if (!move) return
        event.preventDefault()
        const target = event.shiftKey ? c : z
        const next = { re: round(target.re + move[0]), im: round(target.im + move[1]) }
        if (event.shiftKey) onC(next)
        else onZ(next)
      }}
    />
  )
}

function paintOrbit(context: CanvasRenderingContext2D, size: FrameSize, orbit: Orbit, step: number) {
  drawPlane(context, size)
  const origin = toCanvas({ re: 0, im: 0 }, size)
  circle(context, origin.x, origin.y, radiusPx(1, size), COLORS.grid, [2, 4])
  context.lineWidth = 1.5
  circle(context, origin.x, origin.y, radiusPx(2, size), COLORS.horizon, [6, 5])
  context.lineWidth = 1
  const shown = orbit.points.slice(0, step + 1)
  const positions = shown.map(point => clip(toCanvas(point, size), size))
  for (let index = 1; index < positions.length; index++) {
    context.globalAlpha = index === positions.length - 1 ? 1 : 0.45
    arrow(context, positions[index - 1], positions[index], COLORS.accent)
  }
  context.globalAlpha = 1
  positions.forEach((point, index) => {
    const escaped = orbit.escapeStep === index
    dot(context, point.x, point.y, escaped ? COLORS.danger : index === 0 ? COLORS.success : COLORS.text, index === positions.length - 1 ? 6 : 3.5)
  })

  // Points that coincide (cycles) share one label; only the first iterates and the current one are named.
  const groups = new Map<string, number[]>()
  positions.forEach((point, index) => {
    const key = `${Math.round(point.x / 4)},${Math.round(point.y / 4)}`
    groups.set(key, [...groups.get(key) ?? [], index])
  })
  for (const indices of groups.values()) {
    const named = indices.filter(index => index <= 4 || index === step)
    if (!named.length) continue
    const point = positions[named[0]]
    const names = indices.slice(0, 3).map(index => `z${subscript(index)}`).join(' ≡ ') + (indices.length > 3 ? ' ≡ …' : '')
    const escaped = orbit.escapeStep !== null && indices.includes(orbit.escapeStep)
    const text = escaped ? `|z${subscript(orbit.escapeStep!)}| = ${magnitude(orbit.points[orbit.escapeStep!]).toFixed(2)} > 2` : names
    const color = escaped ? COLORS.danger : indices.includes(0) ? COLORS.success : COLORS.text
    // The escape value goes below its point, clear of the earlier iterates' names.
    drawLabel(context, text, point.x + 9, escaped ? point.y + 24 : point.y - 7, size, color)
  }
  drawLabel(context, 'Escape Horizon (|z| = 2)', origin.x + 8, origin.y + radiusPx(2, size) + 17, size, COLORS.horizon)
}

export function OrbitCanvas({ orbit, step, label }: { orbit: Orbit; step: number; label: string }) {
  return (
    <PaintCanvas
      paint={(context, size) => paintOrbit(context, size, orbit, step)}
      role="img"
      aria-label={label}
      data-step={step}
    />
  )
}

function paintMagnitudes(context: CanvasRenderingContext2D, size: FrameSize, result: PatienceResult) {
  const left = 30
  const bottom = size.height - 18
  const top = 8
  const right = size.width - 8
  const n = Math.max(1, result.steps)
  const x = (step: number) => left + step / n * (right - left)
  const y = (value: number) => bottom - Math.min(value, 2.4) / 2.4 * (bottom - top)
  line(context, { x: left, y: bottom }, { x: right, y: bottom }, COLORS.axis)
  line(context, { x: left, y: top }, { x: left, y: bottom }, COLORS.axis)
  context.setLineDash([5, 4])
  line(context, { x: left, y: y(2) }, { x: right, y: y(2) }, COLORS.horizon)
  line(context, { x: left, y: y(0.5) }, { x: right, y: y(0.5) }, COLORS.unit)
  context.setLineDash([])
  context.strokeStyle = COLORS.accent
  context.lineWidth = 2
  context.beginPath()
  result.samples.forEach(({ n: step, magnitude: value }, index) => {
    if (index === 0) context.moveTo(x(step), y(value))
    else context.lineTo(x(step), y(value))
  })
  context.stroke()
  context.lineWidth = 1
  drawLabel(context, '2', 6, y(2) + 8, size, COLORS.horizon)
  drawLabel(context, '½', 6, y(0.5) + 8, size, COLORS.muted)
  drawLabel(context, '|zₙ|', left + 4, top + 16, size, COLORS.muted)
  drawLabel(context, `n = ${result.steps.toLocaleString('en-US')}`, right - 90, bottom + 17, size, COLORS.muted)
  if (result.escapeStep !== null) {
    dot(context, x(result.escapeStep), y(result.samples.at(-1)!.magnitude), COLORS.danger, 5)
    drawLabel(context, `escapes at n = ${result.escapeStep.toLocaleString('en-US')}`, x(result.escapeStep) - 130, y(2) - 6, size, COLORS.danger)
  }
}

/** For real `c` the orbit lives on the real line; complex `c` is plotted in the plane. */
function paintTrajectory(context: CanvasRenderingContext2D, size: FrameSize, result: PatienceResult, c: Complex) {
  const real = c.im === 0
  const points = result.samples
  const bounded = (value: number) => Math.min(2.4, Math.max(-2.4, value))
  const xs = points.map(point => bounded(point.re))
  const ys = points.map(point => bounded(point.im))
  const minX = real ? -0.1 : Math.min(-0.5, ...xs)
  const maxX = real ? 2.2 : Math.max(0.5, ...xs)
  const minY = real ? 0 : Math.min(-0.5, ...ys)
  const maxY = real ? 0 : Math.max(0.5, ...ys)
  const x = (value: number) => 10 + (bounded(value) - minX) / (maxX - minX) * (size.width - 20)
  const y = (value: number) => real ? size.height / 2 : size.height - 8 - (bounded(value) - minY) / (maxY - minY) * (size.height - 16)
  if (real) line(context, { x: 0, y: size.height / 2 }, { x: size.width, y: size.height / 2 }, COLORS.axis)
  context.globalAlpha = 0.6
  for (const point of points) dot(context, x(point.re), y(point.im), COLORS.accent, 2.5)
  context.globalAlpha = 1
  dot(context, x(0), y(0), COLORS.success, 4)
  dot(context, x(result.last.re), y(result.last.im), result.escapeStep === null ? COLORS.text : COLORS.danger, 4)
  drawLabel(context, 'z₀ = 0', x(0) - 10, y(0) - 8, size, COLORS.success)
  if (real) {
    drawLabel(context, '½ bottleneck', x(0.5) - 30, size.height - 4, size, COLORS.muted)
    line(context, { x: x(2), y: size.height / 2 - 8 }, { x: x(2), y: size.height / 2 + 8 }, COLORS.horizon, 2)
    drawLabel(context, '2', x(2) - 3, size.height / 2 - 10, size, COLORS.horizon)
  }
}

export function PatiencePlot({ result, c }: { result: PatienceResult; c: Complex }) {
  const summary = result.escapeStep === null
    ? `no escape within ${result.steps.toLocaleString('en-US')} steps`
    : `escape on step ${result.escapeStep.toLocaleString('en-US')}`
  return (
    <div className="fractal-patience">
      <div className="fractal-canvas-box fractal-patience-curve">
        <PaintCanvas paint={(context, size) => paintMagnitudes(context, size, result)} role="img" aria-label={`|z| against step number: ${summary}`} />
      </div>
      <div className="fractal-canvas-box fractal-patience-line">
        <PaintCanvas paint={(context, size) => paintTrajectory(context, size, result, c)} role="img" aria-label={`Orbit positions: ${summary}`} />
      </div>
    </div>
  )
}
