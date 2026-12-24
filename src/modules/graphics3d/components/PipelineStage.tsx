import { useCallback } from 'react'
import { OBSERVER_ORBITS, observerCamera, type ObserverFocus } from '../engine/camera'
import { CUBE_EDGES, CUBE_FACES, CUBE_VERTICES, DEFAULT_FACE_RGB, hexToRgb, mixRgb, vertexLabel } from '../engine/geometry'
import {
  LOUPE_RADIUS, LOUPE_SIZE, PIPELINE_CAMERA, PIPELINE_STAGES, cameraBasis, copyLoupe, viewToWorld,
  type OwnershipReport, type VertexTrace,
} from '../engine/pipeline'
import { REFERENCE_VIEWPORT } from '../engine/frame'
import { packColor } from '../engine/rasterizer'
import { SoftwareRenderer, drawCssMarker, type LineStyle } from '../engine/renderer'
import { AXIS_COLORS, THREE_D_COLORS, THREE_D_RGB } from '../engine/colors'
import { worldPoint } from '../engine/transforms'
import { formatNumber, formatTuple } from '../format'
import { identity, mat4 } from '../math/mat4'
import { parallelCubeModel, parallelGridSide, type ParallelProgress } from '../scenes/parallelSim'
import type { CameraMatrices, ClipPlane, Mat4, Projection, Vec3, VertexIndex } from '../types'
import { drawTrackedRing } from './CameraInspectorStage'
import { EDGE_STYLE, HIDDEN_EDGE_STYLE } from './cubeDrawing'
import { LABEL_BACKGROUND, LABEL_FONT, cssRgba, fillPolygon, strokePolygon, type CssXY } from './overlayPaint'
import { ThreeDPreviewCanvas, type ThreeDPaintFrame, type ThreeDPointerHandler } from './ThreeDPreviewCanvas'

/** Everything the eight stages draw: one pose, one traced camera, and the selected vertex. */
export interface PipelineView {
  step: number
  vertex: VertexIndex
  projection: Projection
  model: Mat4
  camera: CameraMatrices
  /** `traceVertex` for all eight corners in the `400 × 300` reference frame. */
  traces: readonly VertexTrace[]
  /** Step 7 only. */
  ownership: OwnershipReport | null
}

const FRAME_ASPECT = REFERENCE_VIEWPORT.width / REFERENCE_VIEWPORT.height
const TRACKED = THREE_D_COLORS.orange
const DANGER_RGB = hexToRgb(THREE_D_COLORS.danger)
const PENDING_RGB = mixRgb(hexToRgb(THREE_D_COLORS.muted), THREE_D_RGB.canvas, 0.55)
const OUTSIDE_PACKED = packColor(THREE_D_RGB.background)
const GRID_LINE = 'rgba(176, 196, 214, 0.3)'
const COMPACT_PX = 260

const GHOST: LineStyle = { color: THREE_D_COLORS.muted, width: 1.3, dash: [5, 4], alpha: 0.85 }
const GHOST_HIDDEN: LineStyle = { color: THREE_D_COLORS.muted, width: 1, dash: [2, 5], alpha: 0.35 }
const MOVE_ARROW: LineStyle = { color: TRACKED, width: 2.2 }
const FRUSTUM: LineStyle = { color: THREE_D_COLORS.brandBlue, width: 1.3, alpha: 0.8 }
const FRUSTUM_PASS: LineStyle = { color: THREE_D_COLORS.success, width: 1.6, alpha: 0.9 }
const FAILING_PLANE: LineStyle = { color: THREE_D_COLORS.danger, width: 2.2 }
const RAY: LineStyle = { color: TRACKED, width: 2 }
const AXIS_GUIDE: LineStyle = { color: THREE_D_COLORS.accent, width: 1.4, dash: [6, 4] }
const OFFSET_GUIDE: LineStyle = { color: THREE_D_COLORS.muted, width: 1.2, dash: [3, 4] }
const CLIPPED_RING: LineStyle = { color: THREE_D_COLORS.danger, width: 2, dash: [4, 3] }
const T_OUTLINE: LineStyle = { color: TRACKED, width: 2 }

const PLANE_SIDES: Partial<Record<ClipPlane, 'left' | 'right' | 'top' | 'bottom'>> = {
  Left: 'left', Right: 'right', Bottom: 'bottom', Top: 'top',
}
/** Frustum slice corners are `[bottom-left, bottom-right, top-right, top-left]`. */
const PLANE_QUADS: Record<ClipPlane, (near: Vec3[], far: Vec3[]) => Vec3[]> = {
  Left: (n, f) => [n[0], n[3], f[3], f[0]],
  Right: (n, f) => [n[1], n[2], f[2], f[1]],
  Bottom: (n, f) => [n[0], n[1], f[1], f[0]],
  Top: (n, f) => [n[3], n[2], f[2], f[3]],
  Near: n => n,
  Far: (_, f) => f,
}

function compact(css: { width: number; height: number }): boolean {
  return Math.min(css.width, css.height * FRAME_ASPECT) < COMPACT_PX
}

function label(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, x: number, y: number, text: string, color: string = THREE_D_COLORS.text, align: CanvasTextAlign = 'left') {
  renderer.fillCssLabel(context, x, y, text, { color, align, background: LABEL_BACKGROUND, font: LABEL_FONT })
}

function focusOf(points: readonly Vec3[], pad = 0.35): ObserverFocus {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const point of points) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], point[axis])
      max[axis] = Math.max(max[axis], point[axis])
    }
  }
  const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]
  const radius = Math.max(...points.map(point => Math.hypot(point[0] - center[0], point[1] - center[1], point[2] - center[2])))
  return { center, radius: radius + pad }
}

function cubeCorners(model: Mat4): Vec3[] {
  return CUBE_VERTICES.map(vertex => worldPoint(model, vertex))
}

/** Depth to which the frustum schematic is drawn: past the deepest cube corner, never beyond the real far plane. */
export function displayFar(view: PipelineView): number {
  const deepest = Math.max(...view.traces.map(trace => trace.depth))
  return Math.min(view.camera.spec.far, Math.max(deepest + 1, 8))
}

function trackedLabel(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, point: Vec3, text: string) {
  const p = renderer.projectPoint(point)
  if (!p) return
  drawTrackedRing(context, p.x, p.y)
  label(renderer, context, p.x + 12, p.y - 14, text, TRACKED)
}

function clampedRing(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, x: number, y: number): CssXY {
  const { width, height } = renderer.layout.css
  const point = { x: Math.min(width - 12, Math.max(12, x)), y: Math.min(height - 12, Math.max(12, y)) }
  context.save()
  context.strokeStyle = CLIPPED_RING.color
  context.lineWidth = CLIPPED_RING.width ?? 2
  context.setLineDash(CLIPPED_RING.dash ? [...CLIPPED_RING.dash] : [])
  context.beginPath()
  context.arc(point.x, point.y, 9, 0, Math.PI * 2)
  context.stroke()
  context.restore()
  return point
}

/* ---------------------------------------------------------------- Screen Frame */

function strokeFrameFailures(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, failing: readonly ClipPlane[]) {
  const { width, height } = renderer.layout.css
  context.save()
  context.strokeStyle = THREE_D_COLORS.danger
  for (const plane of failing) {
    const side = PLANE_SIDES[plane]
    context.lineWidth = 4
    context.setLineDash([])
    context.beginPath()
    if (side === 'left') { context.moveTo(2, 0); context.lineTo(2, height) }
    else if (side === 'right') { context.moveTo(width - 2, 0); context.lineTo(width - 2, height) }
    else if (side === 'top') { context.moveTo(0, 2); context.lineTo(width, 2) }
    else if (side === 'bottom') { context.moveTo(0, height - 2); context.lineTo(width, height - 2) }
    else {
      context.lineWidth = 2
      context.setLineDash([8, 5])
      context.rect(3, 3, width - 6, height - 6)
    }
    context.stroke()
  }
  context.restore()
}

function paintOwnershipFrame(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, report: OwnershipReport) {
  const { triangle, pixel } = report
  if (!triangle || !pixel) return
  const unit = renderer.layout.css.width / REFERENCE_VIEWPORT.width
  for (const piece of report.triangles) {
    if (piece.owner !== triangle.index) continue
    const points = [piece.a, piece.b, piece.c].map(point => ({ x: point.x * unit, y: point.y * unit }))
    fillPolygon(context, points, TRACKED, 0.32)
    strokePolygon(context, points, T_OUTLINE)
  }
  const x = pixel.px * unit
  const y = pixel.py * unit
  context.save()
  context.strokeStyle = THREE_D_COLORS.text
  context.lineWidth = 1.2
  context.setLineDash([4, 3])
  context.strokeRect((pixel.px - LOUPE_RADIUS) * unit, (pixel.py - LOUPE_RADIUS) * unit, LOUPE_SIZE * unit, LOUPE_SIZE * unit)
  context.restore()
  const box = Math.max(5, unit)
  const cx = x + unit / 2
  const cy = y + unit / 2
  context.save()
  context.strokeStyle = THREE_D_COLORS.background
  context.lineWidth = 3.5
  context.strokeRect(cx - box / 2, cy - box / 2, box, box)
  context.strokeStyle = THREE_D_COLORS.accent
  context.lineWidth = 1.8
  context.strokeRect(cx - box / 2, cy - box / 2, box, box)
  context.restore()
}

/** The real solid frame through `P · V · M` with the tracked vertex, clip failures, and the Step 6/7 overlays. */
export function paintScreenFrame({ renderer, context, css }: ThreeDPaintFrame, view: PipelineView): void {
  const { model, step, vertex } = view
  const trace = view.traces[vertex]
  renderer.setCamera(view.camera.spec)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  renderer.strokeCubeOutline(context, model, EDGE_STYLE, HIDDEN_EDGE_STYLE)
  if (step >= 4 && !trace.inside) strokeFrameFailures(renderer, context, trace.failing)
  if (step === 7 && view.ownership) paintOwnershipFrame(renderer, context, view.ownership)
  renderer.drawCubeVertices(context, model, { radius: 3.5, hiddenFill: null, highlight: vertex, labels: 'highlight' })

  const unit = css.width / REFERENCE_VIEWPORT.width
  if (trace.inside && trace.screen) {
    const x = trace.screen.x * unit
    const y = trace.screen.y * unit
    if (step === 6) {
      context.save()
      context.strokeStyle = THREE_D_COLORS.accent
      context.globalAlpha = 0.75
      context.lineWidth = 1.2
      context.setLineDash([5, 4])
      context.beginPath()
      context.moveTo(0, y)
      context.lineTo(css.width, y)
      context.moveTo(x, 0)
      context.lineTo(x, css.height)
      context.stroke()
      context.restore()
      const text = `(x_s, y_s) = (${formatNumber(trace.screen.x, 1)}, ${formatNumber(trace.screen.y, 1)})`
      label(renderer, context, x + (x > css.width / 2 ? -12 : 12), y + (y > 40 ? -16 : 18), text, THREE_D_COLORS.accent, x > css.width / 2 ? 'right' : 'left')
    }
    if (step !== 7) drawTrackedRing(context, x, y)
    return
  }
  const projected = renderer.projectPoint(trace.world)
  const point = projected ? clampedRing(renderer, context, projected.x, projected.y) : null
  if (step < 4) return
  const reason = trace.failing.length ? `${vertexLabel(vertex)} outside ${trace.failing.join(' + ')}` : `${vertexLabel(vertex)} clipped`
  if (point) {
    const right = point.x > css.width / 2
    label(renderer, context, point.x + (right ? -14 : 14), point.y + (point.y > 40 ? -16 : 18), reason, THREE_D_COLORS.danger, right ? 'right' : 'left')
  } else {
    label(renderer, context, css.width / 2, css.height - 16, `${reason} · behind the camera`, THREE_D_COLORS.danger, 'center')
  }
}

/* ---------------------------------------------------------------- Context views (Steps 0–6) */

function paintLocalView(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, view: PipelineView, small: boolean) {
  const trace = view.traces[view.vertex]
  const local = identity()
  renderer.setCamera(observerCamera(OBSERVER_ORBITS.iso, { center: [0, 0, 0], radius: 2.35 }, renderer.aspect))
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(local, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  renderer.strokeCubeOutline(context, local, EDGE_STYLE, HIDDEN_EDGE_STYLE)
  renderer.strokeOccludedAxes(context, 2)
  renderer.drawCubeVertices(context, local, { radius: 3, hiddenFill: THREE_D_COLORS.muted, highlight: view.vertex, labels: 'none' })
  trackedLabel(renderer, context, trace.local, small ? vertexLabel(view.vertex) : `p_local = ${formatTuple(trace.local, 0)}`)
}

function paintWorldView(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, view: PipelineView, small: boolean) {
  const trace = view.traces[view.vertex]
  const local = identity()
  const axes: Vec3[] = [[2.2, 0, 0], [0, 2.2, 0], [0, 0, 2.2], [0, 0, 0]]
  renderer.setCamera(observerCamera(OBSERVER_ORBITS.iso, focusOf([...cubeCorners(local), ...cubeCorners(view.model), ...axes]), renderer.aspect))
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(view.model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  renderer.strokeOccludedAxes(context, 2.2)
  renderer.strokeOccludedCube(context, local, GHOST, GHOST_HIDDEN)
  renderer.strokeCubeOutline(context, view.model, EDGE_STYLE, HIDDEN_EDGE_STYLE)
  const moved = Math.hypot(trace.world[0] - trace.local[0], trace.world[1] - trace.local[1], trace.world[2] - trace.local[2])
  if (moved > 0.05) renderer.strokeArrow(context, trace.local, trace.world, MOVE_ARROW)
  const ghost = renderer.projectPoint(trace.local)
  if (ghost && !small) drawCssMarker(context, ghost.x, ghost.y, { radius: 3.5, fill: THREE_D_COLORS.muted, stroke: THREE_D_COLORS.background, width: 1.2 })
  trackedLabel(renderer, context, trace.world, small ? vertexLabel(view.vertex) : `p_world = ${formatTuple(trace.world)}`)
}

/** Steps 2–4 watch the camera from the side so the eye-to-cube depth axis runs across the canvas. */
const CAMERA_OBSERVER_ORBIT = { yaw: 74, pitch: 16 }

function setCameraObserver(renderer: SoftwareRenderer, view: PipelineView, far: number | null) {
  const { spec } = view.camera
  const frustum = far === null ? [] : SoftwareRenderer.frustumSlice(spec, FRAME_ASPECT, far)
  const points = [spec.eye, ...frustum, ...cubeCorners(view.model)]
  renderer.setCamera(observerCamera(CAMERA_OBSERVER_ORBIT, focusOf(points, 0.2), renderer.aspect))
}

function eyeMarker(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, eye: Vec3, small: boolean) {
  const p = renderer.projectPoint(eye)
  if (!p) return
  drawCssMarker(context, p.x, p.y, { radius: 6, fill: THREE_D_COLORS.accent, stroke: THREE_D_COLORS.background, width: 2 })
  if (!small) label(renderer, context, p.x, p.y + 18, 'Camera E', THREE_D_COLORS.accent, 'center')
}

function paintViewSpace(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, view: PipelineView, small: boolean) {
  const trace = view.traces[view.vertex]
  const { spec } = view.camera
  const basis = cameraBasis(spec)
  setCameraObserver(renderer, view, null)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(view.model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  renderer.strokeCubeOutline(context, view.model, EDGE_STYLE, HIDDEN_EDGE_STYLE)
  const foot = viewToWorld(basis, [0, 0, trace.view[2]])
  renderer.strokeSegment(context, spec.eye, foot, AXIS_GUIDE)
  renderer.strokeSegment(context, foot, trace.world, OFFSET_GUIDE)
  const axes: [Vec3, string, string][] = [[basis.right, AXIS_COLORS.x, 'X_v'], [basis.up, AXIS_COLORS.y, 'Y_v'], [basis.back, AXIS_COLORS.z, 'Z_v']]
  for (const [direction, color, name] of axes) {
    const tip: Vec3 = [spec.eye[0] + direction[0] * 1.3, spec.eye[1] + direction[1] * 1.3, spec.eye[2] + direction[2] * 1.3]
    renderer.strokeArrow(context, spec.eye, tip, { color, width: 2 })
    renderer.fillLabel(context, tip, name, { color, dx: 6, dy: -6, font: LABEL_FONT })
  }
  eyeMarker(renderer, context, spec.eye, small)
  if (!small) {
    const middle: Vec3 = [(spec.eye[0] + foot[0]) / 2, (spec.eye[1] + foot[1]) / 2, (spec.eye[2] + foot[2]) / 2]
    renderer.fillLabel(context, middle, `−z_v = ${formatNumber(trace.depth)}`, {
      color: THREE_D_COLORS.accent, dy: 14, align: 'center', background: LABEL_BACKGROUND, font: LABEL_FONT,
    })
  }
  trackedLabel(renderer, context, trace.world, small ? vertexLabel(view.vertex) : `p_view = ${formatTuple(trace.view)}`)
}

function paintClipSpace(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, view: PipelineView, small: boolean, test: boolean) {
  const trace = view.traces[view.vertex]
  const { spec } = view.camera
  const far = displayFar(view)
  const near = SoftwareRenderer.frustumSlice(spec, FRAME_ASPECT, spec.near)
  const farSlice = SoftwareRenderer.frustumSlice(spec, FRAME_ASPECT, far)
  setCameraObserver(renderer, view, far)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(view.model, DEFAULT_FACE_RGB, 'back')
  const failing = test ? trace.failing : []
  for (const plane of failing) renderer.blendPolygon(PLANE_QUADS[plane](near, farSlice), DANGER_RGB, 0.3)
  renderer.present(context)
  renderer.strokeFrustum(context, spec, FRAME_ASPECT, spec.near, far, test && trace.inside ? FRUSTUM_PASS : FRUSTUM)
  for (const plane of failing) renderer.strokePolyline(context, PLANE_QUADS[plane](near, farSlice), FAILING_PLANE, true)
  renderer.strokeCubeOutline(context, view.model, EDGE_STYLE, HIDDEN_EDGE_STYLE)
  const basis = cameraBasis(spec)
  const origin = spec.projection === 'perspective' ? spec.eye : viewToWorld(basis, [trace.view[0], trace.view[1], -spec.near])
  renderer.strokeSegment(context, origin, trace.world, RAY)
  eyeMarker(renderer, context, spec.eye, small)
  if (!small) {
    for (const plane of failing) {
      const quad = PLANE_QUADS[plane](near, farSlice)
      const farEdge = plane === 'Near' ? quad : quad.filter(point => farSlice.includes(point))
      const mean = (axis: number) => farEdge.reduce((sum, point) => sum + point[axis], 0) / farEdge.length
      const anchor: Vec3 = [mean(0), mean(1), mean(2)]
      renderer.fillLabel(context, anchor, `${plane} plane fails`, { color: THREE_D_COLORS.danger, dy: 16, align: 'center', background: LABEL_BACKGROUND, font: LABEL_FONT })
    }
    if (!test) {
      const along = (axis: number) => origin[axis] + (trace.world[axis] - origin[axis]) * 0.45
      renderer.fillLabel(context, [along(0), along(1), along(2)], `w_c = ${formatNumber(trace.clip[3])}`, {
        color: TRACKED, dy: 20, background: LABEL_BACKGROUND, font: LABEL_FONT,
      })
    }
  }
  const text = test
    ? `${vertexLabel(view.vertex)} ${trace.inside ? 'inside all 6 planes' : `fails ${trace.failing.join(' + ')}`}`
    : `p_clip = ${formatTuple(trace.clip)}`
  trackedLabel(renderer, context, trace.world, small ? vertexLabel(view.vertex) : text)
  if (!small) label(renderer, context, 10, renderer.layout.css.height - 14, `Frustum drawn to depth ${formatNumber(far, 1)} (far = ${formatNumber(spec.far, 0)})`, THREE_D_COLORS.muted)
}

interface Square {
  left: number
  top: number
  width: number
  height: number
}

function strokeEdgesIn(context: CanvasRenderingContext2D, area: Square, points: readonly (CssXY | null)[]) {
  context.save()
  context.lineCap = 'round'
  context.strokeStyle = THREE_D_COLORS.muted
  context.globalAlpha = 0.4
  context.lineWidth = 1
  context.beginPath()
  for (const [a, b] of CUBE_EDGES) {
    const p = points[a]
    const q = points[b]
    if (!p || !q) continue
    context.moveTo(p.x, p.y)
    context.lineTo(q.x, q.y)
  }
  context.stroke()
  context.beginPath()
  context.rect(area.left, area.top, area.width, area.height)
  context.clip()
  context.globalAlpha = 1
  context.strokeStyle = THREE_D_COLORS.text
  context.lineWidth = 1.6
  context.stroke()
  context.restore()
}

function strokeArea(context: CanvasRenderingContext2D, area: Square, color: string) {
  context.save()
  context.fillStyle = cssRgba(color, 0.06)
  context.fillRect(area.left, area.top, area.width, area.height)
  context.strokeStyle = color
  context.lineWidth = 1.5
  context.strokeRect(area.left, area.top, area.width, area.height)
  context.restore()
}

function markPoint(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, point: CssXY, inside: boolean) {
  if (inside) drawTrackedRing(context, point.x, point.y)
  else clampedRing(renderer, context, point.x, point.y)
}

function paintNdc(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, view: PipelineView, small: boolean) {
  const { width, height } = renderer.layout.css
  const trace = view.traces[view.vertex]
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.present(context)
  const bar = small ? 26 : 44
  const size = Math.max(40, Math.min(width - bar - 36, height - 48))
  const area = { left: (width - size - bar) / 2, top: (height - size) / 2 + 6, width: size, height: size }
  const toCss = (x: number, y: number) => ({ x: area.left + ((x + 1) / 2) * size, y: area.top + ((1 - y) / 2) * size })
  strokeArea(context, area, THREE_D_COLORS.accent)
  const origin = toCss(0, 0)
  context.save()
  context.strokeStyle = THREE_D_COLORS.muted
  context.globalAlpha = 0.5
  context.setLineDash([3, 4])
  context.beginPath()
  context.moveTo(area.left, origin.y)
  context.lineTo(area.left + size, origin.y)
  context.moveTo(origin.x, area.top)
  context.lineTo(origin.x, area.top + size)
  context.stroke()
  context.restore()
  strokeEdgesIn(context, area, view.traces.map(entry => entry.ndc ? toCss(entry.ndc[0], entry.ndc[1]) : null))
  if (!small) {
    label(renderer, context, area.left, area.top + size + 12, '(−1, −1)', THREE_D_COLORS.muted, 'center')
    label(renderer, context, area.left + size, area.top - 12, '(+1, +1)', THREE_D_COLORS.muted, 'center')
    label(renderer, context, area.left + size - 4, origin.y + 12, 'x_n →', THREE_D_COLORS.muted, 'right')
    label(renderer, context, origin.x + 6, area.top + 12, 'y_n ↑', THREE_D_COLORS.muted)
  }
  const barX = area.left + size + bar * 0.6
  context.save()
  context.strokeStyle = THREE_D_COLORS.muted
  context.lineWidth = 3
  context.beginPath()
  context.moveTo(barX, area.top)
  context.lineTo(barX, area.top + size)
  context.stroke()
  context.restore()
  label(renderer, context, barX, area.top - 12, small ? 'z' : 'z_n', THREE_D_COLORS.muted, 'center')
  if (!trace.ndc) {
    label(renderer, context, width / 2, height / 2, 'w_c ≤ 0 · cannot divide', THREE_D_COLORS.danger, 'center')
    return
  }
  const [x, y, z] = trace.ndc
  const zy = area.top + ((1 - Math.max(-1.08, Math.min(1.08, z))) / 2) * size
  drawCssMarker(context, barX, zy, { radius: 5, fill: Math.abs(z) <= 1 ? TRACKED : THREE_D_COLORS.danger, stroke: THREE_D_COLORS.background, width: 1.5 })
  const point = toCss(x, y)
  markPoint(renderer, context, point, trace.inside)
  if (!small) {
    const right = point.x > width / 2
    const text = trace.inside ? `p_ndc = ${formatTuple(trace.ndc)}` : 'Skipped — clipped'
    label(renderer, context, point.x + (right ? -14 : 14), point.y - 16, text, trace.inside ? TRACKED : THREE_D_COLORS.danger, right ? 'right' : 'left')
  }
}

function paintViewportMapping(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, view: PipelineView, small: boolean) {
  const { width, height } = renderer.layout.css
  const trace = view.traces[view.vertex]
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.present(context)
  const pad = small ? 10 : 18
  const gap = small ? 22 : 36
  const usable = width - pad * 2 - gap
  const bottom = small ? 12 : 40
  let ndcSize = Math.min(usable * 0.3, height - 2 * pad - bottom)
  let screenWidth = usable - ndcSize
  let screenHeight = screenWidth / FRAME_ASPECT
  const maxHeight = height - 2 * pad - bottom - 14
  if (screenHeight > maxHeight) {
    screenHeight = maxHeight
    screenWidth = screenHeight * FRAME_ASPECT
    ndcSize = Math.min(ndcSize, usable - screenWidth)
  }
  const top = pad + 14
  const ndcArea = { left: pad, top: top + (screenHeight - ndcSize) / 2, width: ndcSize, height: ndcSize }
  const screenArea = { left: pad + ndcSize + gap, top, width: screenWidth, height: screenHeight }
  const ndcCss = (x: number, y: number) => ({ x: ndcArea.left + ((x + 1) / 2) * ndcSize, y: ndcArea.top + ((1 - y) / 2) * ndcSize })
  const screenCss = (x: number, y: number) => ({
    x: screenArea.left + (x / REFERENCE_VIEWPORT.width) * screenWidth,
    y: screenArea.top + (y / REFERENCE_VIEWPORT.height) * screenHeight,
  })
  strokeArea(context, ndcArea, THREE_D_COLORS.accent)
  strokeArea(context, screenArea, THREE_D_COLORS.brandBlue)
  strokeEdgesIn(context, ndcArea, view.traces.map(entry => entry.ndc ? ndcCss(entry.ndc[0], entry.ndc[1]) : null))
  strokeEdgesIn(context, screenArea, view.traces.map(entry => entry.ndc
    ? screenCss((entry.ndc[0] + 1) * 0.5 * REFERENCE_VIEWPORT.width, (1 - entry.ndc[1]) * 0.5 * REFERENCE_VIEWPORT.height)
    : null))
  label(renderer, context, ndcArea.left, ndcArea.top - 10, 'NDC', THREE_D_COLORS.accent)
  label(renderer, context, screenArea.left, screenArea.top - 10, small ? 'Screen' : 'Screen 400 × 300 · y ↓', THREE_D_COLORS.brandBlue)
  if (!small) {
    label(renderer, context, screenArea.left + 2, screenArea.top + 10, '(0, 0)', THREE_D_COLORS.muted)
    label(renderer, context, screenArea.left + screenWidth - 2, screenArea.top + screenHeight + 11, '(400, 300)', THREE_D_COLORS.muted, 'right')
    label(renderer, context, width / 2, height - 14, 'x_s = (x_n + 1) / 2 · 400 · y_s = (1 − y_n) / 2 · 300', THREE_D_COLORS.text, 'center')
  }
  if (!trace.ndc) {
    label(renderer, context, width / 2, height / 2, 'w_c ≤ 0 · no screen position', THREE_D_COLORS.danger, 'center')
    return
  }
  const from = ndcCss(trace.ndc[0], trace.ndc[1])
  const to = screenCss((trace.ndc[0] + 1) * 0.5 * REFERENCE_VIEWPORT.width, (1 - trace.ndc[1]) * 0.5 * REFERENCE_VIEWPORT.height)
  strokePolygon(context, [from, to], { color: TRACKED, width: 1.4, dash: [5, 4], alpha: 0.85 }, false)
  markPoint(renderer, context, from, trace.inside)
  markPoint(renderer, context, to, trace.inside)
  if (!small && trace.screen) {
    const right = to.x > screenArea.left + screenWidth / 2
    label(renderer, context, to.x + (right ? -14 : 14), to.y + 18, `(${formatNumber(trace.screen.x, 1)}, ${formatNumber(trace.screen.y, 1)})`, TRACKED, right ? 'right' : 'left')
  } else if (!trace.inside) {
    label(renderer, context, screenArea.left + screenWidth / 2, screenArea.top + screenHeight / 2, 'Clipped · no pixel', THREE_D_COLORS.danger, 'center')
  }
}

/** Synchronized visual of the space the active step works in. */
export function paintContextView({ renderer, context, css }: ThreeDPaintFrame, view: PipelineView): void {
  const small = compact(css)
  switch (view.step) {
    case 0: return paintLocalView(renderer, context, view, small)
    case 1: return paintWorldView(renderer, context, view, small)
    case 2: return paintViewSpace(renderer, context, view, small)
    case 3: return paintClipSpace(renderer, context, view, small, false)
    case 4: return paintClipSpace(renderer, context, view, small, true)
    case 5: return paintNdc(renderer, context, view, small)
    default: return paintViewportMapping(renderer, context, view, small)
  }
}

/* ---------------------------------------------------------------- Step 7 pixel loupe */

let referenceRenderer: SoftwareRenderer | null = null

/** Renders the Screen Frame's exact `400 × 300` solid framebuffer off-screen so the loupe shows real pixels and owners. */
function referenceFrame(view: PipelineView): SoftwareRenderer {
  const renderer = referenceRenderer ??= new SoftwareRenderer()
  renderer.resize(REFERENCE_VIEWPORT, 1, REFERENCE_VIEWPORT.width * 4, REFERENCE_VIEWPORT)
  renderer.setCamera(view.camera.spec)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(view.model, DEFAULT_FACE_RGB, 'back')
  return renderer
}

/** Maps a loupe click to the framebuffer pixel under that cell. */
export function loupeCellPixel(center: { x: number; y: number }, cell: { px: number; py: number }): { x: number; y: number } {
  return {
    x: Math.min(REFERENCE_VIEWPORT.width - 1, Math.max(0, center.x - LOUPE_RADIUS + cell.px)),
    y: Math.min(REFERENCE_VIEWPORT.height - 1, Math.max(0, center.y - LOUPE_RADIUS + cell.py)),
  }
}

export function paintLoupe({ renderer, context, css }: ThreeDPaintFrame, view: PipelineView): void {
  const report = view.ownership
  renderer.beginFrame(THREE_D_RGB.background)
  const pixel = report?.pixel
  const triangle = report?.triangle
  if (!report || !pixel || !triangle) {
    renderer.present(context, 'color', false)
    label(renderer, context, css.width / 2, css.height / 2, 'No pixel to inspect', THREE_D_COLORS.muted, 'center')
    return
  }
  const source = referenceFrame(view)
  const { color, owner, width, height } = source.framebuffer
  copyLoupe(color, width, height, pixel.px, pixel.py, renderer.framebuffer.color, OUTSIDE_PACKED)
  renderer.present(context, 'color', false)

  const cell = css.width / LOUPE_SIZE
  const originX = pixel.px - LOUPE_RADIUS
  const originY = pixel.py - LOUPE_RADIUS
  const toCss = (x: number, y: number) => ({ x: (x - originX) * cell, y: (y - originY) * cell })
  context.save()
  context.strokeStyle = GRID_LINE
  context.lineWidth = 1
  context.beginPath()
  for (let line = 1; line < LOUPE_SIZE; line++) {
    const offset = Math.round(line * cell) + 0.5
    context.moveTo(offset, 0)
    context.lineTo(offset, css.height)
    context.moveTo(0, offset)
    context.lineTo(css.width, offset)
  }
  context.stroke()
  context.beginPath()
  context.rect(0, 0, css.width, css.height)
  context.clip()
  for (const piece of report.triangles) {
    if (piece.owner !== triangle.index) continue
    strokePolygon(context, [piece.a, piece.b, piece.c].map(point => toCss(point.x, point.y)), { color: TRACKED, width: 2.5 })
  }
  context.restore()

  const dot = Math.max(2, Math.min(4.5, cell * 0.14))
  for (let row = 0; row < LOUPE_SIZE; row++) {
    for (let col = 0; col < LOUPE_SIZE; col++) {
      const x = originX + col
      const y = originY + row
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const own = owner[y * width + x] === triangle.index
      drawCssMarker(context, (col + 0.5) * cell, (row + 0.5) * cell, own
        ? { radius: dot, fill: TRACKED, stroke: THREE_D_COLORS.background, width: 1 }
        : { radius: dot * 0.55, fill: 'rgba(12, 18, 26, 0.7)', stroke: null })
    }
  }
  const selected = LOUPE_RADIUS * cell
  context.save()
  context.strokeStyle = THREE_D_COLORS.background
  context.lineWidth = 5
  context.strokeRect(selected + 1.5, selected + 1.5, cell - 3, cell - 3)
  context.strokeStyle = THREE_D_COLORS.accent
  context.lineWidth = 2.5
  context.strokeRect(selected + 1.5, selected + 1.5, cell - 3, cell - 3)
  context.restore()

  const trace = view.traces[view.vertex]
  if (trace.screen) {
    const point = toCss(trace.screen.x, trace.screen.y)
    if (point.x >= 0 && point.y >= 0 && point.x <= css.width && point.y <= css.height) {
      drawTrackedRing(context, point.x, point.y)
      label(renderer, context, point.x + 12, point.y - 14, vertexLabel(view.vertex), TRACKED)
    }
  }
}

/* ---------------------------------------------------------------- Views */

function triangleName(report: OwnershipReport | null): string {
  if (!report?.triangle) return 'no triangle'
  return `T${report.triangle.index} (${report.triangle.vertices.map(vertexLabel).join(', ')}) on ${CUBE_FACES[report.triangle.face].label}`
}

interface PipelineViewsProps {
  view: PipelineView
  frameGestures: ThreeDPointerHandler
  contextGestures: ThreeDPointerHandler
  loupeGestures: ThreeDPointerHandler
}

export function PipelineViews({ view, frameGestures, contextGestures, loupeGestures }: PipelineViewsProps) {
  const screen = useCallback((frame: ThreeDPaintFrame) => paintScreenFrame(frame, view), [view])
  const contextView = useCallback((frame: ThreeDPaintFrame) => paintContextView(frame, view), [view])
  const loupe = useCallback((frame: ThreeDPaintFrame) => paintLoupe(frame, view), [view])
  const trace = view.traces[view.vertex]
  const stage = PIPELINE_STAGES[view.step]
  const name = vertexLabel(view.vertex)
  const where = trace.pixel
    ? `at pixel (${trace.pixel.px}, ${trace.pixel.py})`
    : `clipped${trace.failing.length ? ` by ${trace.failing.join(' + ')}` : ''}`
  const pixel = view.ownership?.pixel
  const subtitles = [
    'Model space · identity cube',
    'M = T · R · S · ghost = local cube',
    'Observer view of the camera axes',
    'Frustum and the ray that sets w_c',
    trace.inside ? 'All six planes pass' : `${trace.failing.join(' + ')} failing`,
    'NDC square [−1, 1]² · y up',
    'NDC → 400 × 300 screen · y down',
  ]
  return (
    <div className="three-d-split visibility-split pipeline-split">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Screen Frame 400 × 300: the cube through P · V · M with ${name} ${where}. Drag to rotate; ${view.step === 7 ? 'click to pick a pixel' : 'click a vertex to trace it'}.`}
          paint={screen}
          fixed={REFERENCE_VIEWPORT}
          onPointer={frameGestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Screen Frame</strong> <span>400 × 300 · {name} {trace.pixel ? `(${trace.pixel.px}, ${trace.pixel.py})` : 'clipped'}</span>
        </p>
      </div>
      <div className="three-d-viewport">
        {view.step === 7 ? (
          <ThreeDPreviewCanvas
            key="loupe"
            label={pixel
              ? `Pixel Loupe 11 × 11 around pixel (${pixel.px}, ${pixel.py}): orange dots are pixels owned by ${triangleName(view.ownership)}. Click a cell to inspect it.`
              : 'Pixel Loupe: no pixel to inspect for this vertex'}
            paint={loupe}
            fixed={{ width: LOUPE_SIZE, height: LOUPE_SIZE }}
            onPointer={loupeGestures}
            className="pipeline-titled-host"
          />
        ) : (
          <ThreeDPreviewCanvas
            key="context"
            label={`Step ${view.step} ${stage.title}: ${subtitles[view.step]}; ${name} is highlighted with the orange ring.`}
            paint={contextView}
            fixed={REFERENCE_VIEWPORT}
            onPointer={view.step <= 4 ? contextGestures : undefined}
          />
        )}
        <p className="three-d-viewport-label" aria-hidden="true">
          {view.step === 7
            ? <><strong>Pixel Loupe (11 × 11)</strong> <span>{pixel ? `(${pixel.px}, ${pixel.py}) · ● = ${view.ownership?.triangle ? `T${view.ownership.triangle.index}` : 'owner'}` : 'no pixel'}</span></>
            : <><strong>{view.step} · {stage.title}</strong> <span>{subtitles[view.step]}</span></>}
        </p>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Parallel Vertices */

export interface ParallelView {
  cubes: number
  progress: ParallelProgress
}

const parallelScratch = mat4()

/** Finished cubes are filled, pending ones are faint outlines; Layer 2 marks this tick's vertices. */
export function paintParallel({ renderer, context }: ThreeDPaintFrame, view: ParallelView): void {
  const { cubes, progress } = view
  renderer.setCamera(PIPELINE_CAMERA)
  renderer.beginFrame(THREE_D_RGB.canvas)
  const finished = Math.floor(progress.processed / 8)
  for (let index = 0; index < cubes; index++) {
    const model = parallelCubeModel(index, cubes, parallelScratch)
    if (index < finished) {
      renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')
      renderer.strokeCubeEdges(model, THREE_D_RGB.edge)
    } else {
      renderer.strokeCubeEdges(model, PENDING_RGB)
    }
  }
  renderer.present(context)
  if (progress.complete || progress.processed === 0) return
  const radius = Math.max(2, Math.min(5, 48 / parallelGridSide(cubes)))
  const partial = progress.processed % 8 === 0 ? -1 : finished
  const mark = (global: number, active: boolean) => {
    const model = parallelCubeModel(global >> 3, cubes, parallelScratch)
    const point = renderer.projectPoint(worldPoint(model, CUBE_VERTICES[global & 7]))
    if (!point) return
    drawCssMarker(context, point.x, point.y, active
      ? { radius, fill: TRACKED, stroke: THREE_D_COLORS.background, width: 1.2 }
      : { radius: Math.max(1.6, radius * 0.6), fill: THREE_D_COLORS.success, stroke: THREE_D_COLORS.background, width: 0.8 })
  }
  if (partial >= 0) for (let global = partial * 8; global < progress.activeStart; global++) mark(global, false)
  for (let global = progress.activeStart; global < progress.activeEnd; global++) mark(global, true)
}

export function ParallelViews({ view, label: description }: { view: ParallelView; label: string }) {
  const paint = useCallback((frame: ThreeDPaintFrame) => paintParallel(frame, view), [view])
  return (
    <div className="three-d-split camera-single">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas label={description} paint={paint} fixed={REFERENCE_VIEWPORT} className="pipeline-titled-host" />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Parallel Vertices</strong> <span>N = {view.cubes} · filled = transformed · orange = this tick</span>
        </p>
      </div>
    </div>
  )
}
