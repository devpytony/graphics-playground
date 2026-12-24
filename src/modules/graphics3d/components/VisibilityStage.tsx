import { useCallback } from 'react'
import { cubeRotation } from '../engine/camera'
import { CUBE_FACES, CUBE_VERTICES, DEFAULT_FACE_RGB, hexToRgb, mixRgb, vertexLabel } from '../engine/geometry'
import { packColor } from '../engine/rasterizer'
import { THREE_D_COLORS, THREE_D_RGB, drawCssMarker, type CssPoint, type LineStyle, type SoftwareRenderer } from '../engine/renderer'
import { worldPoint } from '../engine/transforms'
import {
  DEPTH_CUBES, DEPTH_OWNER_BASE, VISIBILITY_CAMERA, VISIBILITY_FRAME, depthCubeModels, type CullingReport, type TriangleSplit,
} from '../engine/visibility'
import type { Mat4, Vec3, VisibilityState } from '../types'
import { drawTrackedRing } from './CameraInspectorStage'
import { EDGE_STYLE } from './cubeDrawing'
import { ThreeDPreviewCanvas, type ThreeDPaintFrame, type ThreeDPointerHandler } from './ThreeDPreviewCanvas'

const LABEL_BACKGROUND = 'rgba(12, 18, 26, 0.8)'
const LABEL_FONT = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace'

/** Triangle 0 is blue and Triangle 1 is green in every view, badge, and table. */
export const TRIANGLE_COLORS = [THREE_D_COLORS.brandBlue, THREE_D_COLORS.success] as const
export const TRIANGLE_NAMES = ['T0', 'T1'] as const
const TRIANGLE_PACKED = TRIANGLE_COLORS.map(color => packColor(hexToRgb(color)))
/** Scanned pixels whose center lies outside both triangles. */
const SCANNED_PACKED = packColor(THREE_D_RGB.background)
const DIMMED_FACE_RGB = DEFAULT_FACE_RGB.map(rgb => mixRgb(rgb, THREE_D_RGB.canvas, 0.62))

const KEPT_EDGE: LineStyle = { color: THREE_D_COLORS.text, width: 2 }
const CULLED_EDGE: LineStyle = { color: THREE_D_COLORS.danger, width: 1.6, dash: [6, 4] }
const DRAWN_BACK_EDGE: LineStyle = { color: THREE_D_COLORS.orange, width: 1.6, dash: [6, 4] }
const FRONT_NORMAL: LineStyle = { color: THREE_D_COLORS.success, width: 2.2 }
const BACK_NORMAL: LineStyle = { color: THREE_D_COLORS.danger, width: 1.6, dash: [4, 3] }
const DIM_EDGE: LineStyle = { color: THREE_D_COLORS.muted, width: 1.2, alpha: 0.7 }
const DIAGONAL: LineStyle = { color: THREE_D_COLORS.violet, width: 2.2, dash: [6, 4] }
const GRID_LINE = 'rgba(176, 196, 214, 0.22)'

export const CULL_STATUS_COLORS = { kept: THREE_D_COLORS.success, culled: THREE_D_COLORS.danger, drawn: THREE_D_COLORS.orange } as const

/** `#rrggbb` → `rgba(r, g, b, alpha)` for translucent overlay fills. */
function cssRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex)
  return `rgba(${(rgb >> 16) & 255}, ${(rgb >> 8) & 255}, ${rgb & 255}, ${alpha})`
}

function applyStroke(context: CanvasRenderingContext2D, style: LineStyle) {
  context.strokeStyle = style.color
  context.lineWidth = style.width ?? 1
  context.globalAlpha = style.alpha ?? 1
  context.setLineDash(style.dash ?? [])
}

function polygonPath(context: CanvasRenderingContext2D, points: readonly { x: number; y: number }[]) {
  context.beginPath()
  points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)))
  context.closePath()
}

function fillPolygon(context: CanvasRenderingContext2D, points: readonly { x: number; y: number }[], color: string, alpha: number) {
  context.save()
  polygonPath(context, points)
  context.globalAlpha = alpha
  context.fillStyle = color
  context.fill()
  context.restore()
}

function strokePolygon(context: CanvasRenderingContext2D, points: readonly { x: number; y: number }[], style: LineStyle, closed = true) {
  context.save()
  applyStroke(context, style)
  if (closed) polygonPath(context, points)
  else {
    context.beginPath()
    points.forEach((point, index) => (index === 0 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y)))
  }
  context.stroke()
  context.restore()
}

function centroid(points: readonly { x: number; y: number }[]): { x: number; y: number } {
  const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 })
  return { x: sum.x / points.length, y: sum.y / points.length }
}

/** Corner labels pushed away from the polygon centroid so they never sit on the edges. */
function labelCorners(
  renderer: SoftwareRenderer,
  context: CanvasRenderingContext2D,
  points: readonly { x: number; y: number }[],
  labels: readonly string[],
  color: string,
  push = 14,
) {
  const center = centroid(points)
  points.forEach((point, index) => {
    const dx = point.x - center.x
    const dy = point.y - center.y
    const length = Math.hypot(dx, dy) || 1
    renderer.fillCssLabel(context, point.x + (dx / length) * push, point.y + (dy / length) * push, labels[index], {
      color, align: 'center', background: LABEL_BACKGROUND, font: LABEL_FONT,
    })
  })
}

function add(a: Vec3, b: Vec3, scale: number): Vec3 {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale]
}

/* ---------------------------------------------------------------- Back-face Culling */

/** The real solid frame: culling only changes which triangles reach the rasterizer, the Z-buffer hides the rest. */
export function paintCullingSolid({ renderer, context }: ThreeDPaintFrame, state: VisibilityState): void {
  const model = cubeRotation(state.rotation)
  renderer.setCamera(VISIBILITY_CAMERA)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(model, DEFAULT_FACE_RGB, state.cull ? 'back' : 'none')
  renderer.present(context)
  renderer.strokeCubeOutline(context, model, EDGE_STYLE)
  if (state.normals) renderer.strokeFaceNormals(context, model, FRONT_NORMAL)
}

/** Diagnostic: kept front faces filled and outlined, back faces dashed (red when culled, orange when drawn). */
export function paintCullingDiagnostic({ renderer, context }: ThreeDPaintFrame, state: VisibilityState, report: CullingReport): void {
  const model = cubeRotation(state.rotation)
  renderer.setCamera(VISIBILITY_CAMERA)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.present(context)
  const backStyle = state.cull ? CULLED_EDGE : DRAWN_BACK_EDGE
  renderer.strokeFaces(context, model, (_, front) => !front, backStyle, cssRgba(backStyle.color, 0.07))
  for (const face of report.faces) {
    if (face.front) renderer.strokeFaces(context, model, index => index === face.index, KEPT_EDGE, cssRgba(face.face.color, 0.42))
  }
  if (state.normals) renderer.strokeFaceNormals(context, model, FRONT_NORMAL, BACK_NORMAL)
  for (const face of report.faces) {
    const anchor = add(face.centerWorld, face.normalWorld, face.front ? 0.12 : 0.9)
    renderer.fillLabel(context, anchor, `${face.face.name} ${face.front ? '✓' : '✗'}`, {
      color: CULL_STATUS_COLORS[face.status], align: 'center', background: LABEL_BACKGROUND, font: LABEL_FONT,
    })
  }
}

function faceList(report: CullingReport, front: boolean): string {
  return report.faces.filter(face => face.front === front).map(face => face.face.name).join(', ')
}

interface CullingViewsProps {
  state: VisibilityState
  report: CullingReport
  gestures: ThreeDPointerHandler
}

export function CullingViews({ state, report, gestures }: CullingViewsProps) {
  const solid = useCallback((frame: ThreeDPaintFrame) => paintCullingSolid(frame, state), [state])
  const diagnostic = useCallback((frame: ThreeDPaintFrame) => paintCullingDiagnostic(frame, state, report), [state, report])
  const backVerb = state.cull ? 'culled' : 'drawn'
  return (
    <div className="three-d-split visibility-split culling-split">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Solid Frame with Back-face Culling ${state.cull ? 'ON' : 'OFF'} and the Z-buffer ON${state.normals ? ', front-face normals shown' : ''}`}
          paint={solid}
          fixed={VISIBILITY_FRAME}
          onPointer={gestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Solid Frame</strong> <span>Culling {state.cull ? 'ON' : 'OFF'} · Z-buffer ON</span>
        </p>
      </div>
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Culling Diagnostic: front faces kept (${faceList(report, true)}), back faces ${backVerb} (${faceList(report, false)})`}
          paint={diagnostic}
          fixed={VISIBILITY_FRAME}
          onPointer={gestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Culling Diagnostic</strong> <span>Kept ✓ solid · {state.cull ? 'Culled' : 'Drawn'} ✗ dashed</span>
        </p>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Triangle Rasterization */

function faceCorners(renderer: SoftwareRenderer, model: Mat4, split: TriangleSplit): CssPoint[] | null {
  const points = CUBE_FACES[split.face].quad.map(vertex => renderer.projectPoint(worldPoint(model, CUBE_VERTICES[vertex])))
  return points.every(Boolean) ? points as CssPoint[] : null
}

/** The rotated cube with its most camera-facing face split into `T0 = (a, b, c)` and `T1 = (a, c, d)`. */
export function paintTriangleSource({ renderer, context }: ThreeDPaintFrame, state: VisibilityState, split: TriangleSplit): void {
  const model = cubeRotation(state.rotation)
  renderer.setCamera(VISIBILITY_CAMERA)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(model, DIMMED_FACE_RGB, 'back')
  renderer.present(context)
  renderer.strokeCubeOutline(context, model, DIM_EDGE)
  const corners = faceCorners(renderer, model, split)
  if (!corners) return
  const [a, b, c, d] = corners
  const triangles = [[a, b, c], [a, c, d]]
  triangles.forEach((points, index) => {
    fillPolygon(context, points, TRIANGLE_COLORS[index], 0.62)
    strokePolygon(context, points, { color: TRIANGLE_COLORS[index], width: 1.6 })
  })
  strokePolygon(context, [a, c], DIAGONAL, false)
  labelCorners(renderer, context, corners, split.corners.map(corner => vertexLabel(corner.vertex)), THREE_D_COLORS.text, 12)
  if (Math.min(renderer.layout.css.width, renderer.layout.css.height) >= 120) {
    triangles.forEach((points, index) => {
      const center = centroid(points)
      renderer.fillCssLabel(context, center.x, center.y, TRIANGLE_NAMES[index], {
        color: THREE_D_COLORS.background, align: 'center', font: '700 12px ui-monospace, SFMono-Regular, Consolas, monospace',
      })
    })
  }
}

export interface TriangleGridView {
  split: TriangleSplit
  /** Scan positions `0..processed - 1` are already resolved and painted. */
  processed: number
  /** Scan cursor while the run is unfinished, `null` once it completed. */
  cursor: number | null
  /** Pixel shown in the inspector. */
  inspected: { x: number; y: number }
}

/** Zoomed `y-down` pixel grid: Layer 1 paints the real owners in scan order, Layer 2 draws the edges, ties, and cursor. */
export function paintTriangleGrid({ renderer, context }: ThreeDPaintFrame, view: TriangleGridView): void {
  const { split, processed, cursor, inspected } = view
  const { grid } = split
  renderer.beginFrame(THREE_D_RGB.canvas)
  const { color } = renderer.framebuffer
  const limit = Math.min(processed, color.length)
  for (let index = 0; index < limit; index++) {
    const owner = split.owners[index]
    color[index] = owner === 0 || owner === 1 ? TRIANGLE_PACKED[owner] : SCANNED_PACKED
  }
  renderer.present(context, 'color', false)

  const cell = renderer.layout.css.width / grid
  const toCss = (x: number, y: number) => ({ x: x * cell, y: y * cell })
  const corners = split.corners.map(corner => toCss(corner.x, corner.y))
  const [a, b, c, d] = corners
  const triangles = [[a, b, c], [a, c, d]]
  triangles.forEach((points, index) => fillPolygon(context, points, TRIANGLE_COLORS[index], 0.13))

  context.save()
  context.strokeStyle = GRID_LINE
  context.lineWidth = 1
  context.beginPath()
  for (let line = 1; line < grid; line++) {
    const offset = Math.round(line * cell) + 0.5
    context.moveTo(offset, 0)
    context.lineTo(offset, grid * cell)
    context.moveTo(0, offset)
    context.lineTo(grid * cell, offset)
  }
  context.stroke()
  context.fillStyle = 'rgba(176, 196, 214, 0.45)'
  const dot = Math.max(0.8, Math.min(1.6, cell * 0.08))
  for (let py = 0; py < grid; py++) {
    for (let px = 0; px < grid; px++) {
      context.fillRect((px + 0.5) * cell - dot / 2, (py + 0.5) * cell - dot / 2, dot, dot)
    }
  }
  context.restore()

  strokePolygon(context, [a, b, c], { color: TRIANGLE_COLORS[0], width: 2 }, false)
  strokePolygon(context, [c, d, a], { color: TRIANGLE_COLORS[1], width: 2 }, false)
  strokePolygon(context, [a, c], DIAGONAL, false)
  const tieRadius = Math.max(3, Math.min(5, cell * 0.28))
  for (const index of split.ties) {
    const center = toCss((index % grid) + 0.5, Math.floor(index / grid) + 0.5)
    drawCssMarker(context, center.x, center.y, { radius: tieRadius, shape: 'diamond', fill: THREE_D_COLORS.violet, stroke: THREE_D_COLORS.background, width: 1.2 })
  }

  if (cursor !== null && (cursor % grid !== inspected.x || Math.floor(cursor / grid) !== inspected.y)) {
    const x = (cursor % grid) * cell
    const y = Math.floor(cursor / grid) * cell
    strokePolygon(context, [{ x, y }, { x: x + cell, y }, { x: x + cell, y: y + cell }, { x, y: y + cell }], {
      color: THREE_D_COLORS.orange, width: 1.5, dash: [3, 2],
    })
  }
  const x = inspected.x * cell
  const y = inspected.y * cell
  context.save()
  context.strokeStyle = THREE_D_COLORS.background
  context.lineWidth = 4.5
  context.strokeRect(x + 1, y + 1, cell - 2, cell - 2)
  context.strokeStyle = THREE_D_COLORS.orange
  context.lineWidth = 2.5
  context.strokeRect(x + 1, y + 1, cell - 2, cell - 2)
  context.restore()
  drawCssMarker(context, x + cell / 2, y + cell / 2, { radius: Math.max(2, cell * 0.12), fill: THREE_D_COLORS.orange, stroke: THREE_D_COLORS.background, width: 1 })

  labelCorners(renderer, context, corners, split.corners.map(corner => vertexLabel(corner.vertex)), THREE_D_COLORS.text, 11)
  if (cell >= 9) {
    triangles.forEach((points, index) => {
      const [p, q, r] = points
      const center = { x: (p.x + q.x + r.x) / 3, y: (p.y + q.y + r.y) / 3 }
      renderer.fillCssLabel(context, center.x, center.y, TRIANGLE_NAMES[index], {
        color: TRIANGLE_COLORS[index], align: 'center', background: LABEL_BACKGROUND, font: '700 12px ui-monospace, SFMono-Regular, Consolas, monospace',
      })
    })
  }
}

interface TriangleViewsProps {
  state: VisibilityState
  view: TriangleGridView
  sourceGestures: ThreeDPointerHandler
  gridGestures: ThreeDPointerHandler
}

export function TriangleViews({ state, view, sourceGestures, gridGestures }: TriangleViewsProps) {
  const { split } = view
  const source = useCallback((frame: ThreeDPaintFrame) => paintTriangleSource(frame, state, split), [state, split])
  const grid = useCallback((frame: ThreeDPaintFrame) => paintTriangleGrid(frame, view), [view])
  const faceName = CUBE_FACES[split.face].name
  const [a, b, c, d] = split.corners.map(corner => vertexLabel(corner.vertex))
  return (
    <div className="three-d-split visibility-triangle-split">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Source Face: the ${faceName} face of the cube split along the diagonal ${a}–${c} into T0 (${a}, ${b}, ${c}) and T1 (${a}, ${c}, ${d})`}
          paint={source}
          fixed={VISIBILITY_FRAME}
          onPointer={sourceGestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true"><strong>Source Face</strong> <span>{faceName} · {a}–{c}</span></p>
      </div>
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Zoomed Pixel Grid ${split.grid} × ${split.grid} (y down): T0 blue and T1 green share the dashed diagonal; inspected pixel (${view.inspected.x}, ${view.inspected.y}). Click a cell to inspect it.`}
          paint={grid}
          fixed={{ width: split.grid, height: split.grid }}
          onPointer={gridGestures}
          className="visibility-grid-host"
        />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Zoomed Pixel Grid</strong> <span>{split.grid} × {split.grid} px · y-down · ◆ diagonal tie</span>
        </p>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Depth Buffer */

function fillDepthScene(renderer: SoftwareRenderer, state: VisibilityState): [Mat4, Mat4] {
  const models = depthCubeModels(state.rotation)
  renderer.setCamera(VISIBILITY_CAMERA)
  renderer.beginFrame(THREE_D_RGB.canvas)
  models.forEach((model, index) => renderer.fillCube(model, DEPTH_CUBES[index].faceRgb, 'back', state.zbuffer, DEPTH_OWNER_BASE[index]))
  return models
}

function probeRing(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, probe: { x: number; y: number } | null) {
  if (!probe) return
  const point = renderer.pixelToCss(probe.x, probe.y)
  drawTrackedRing(context, point.x, point.y)
}

/** Below this frame height the two cube labels would collide with each other and the viewport label. */
const MIN_CUBE_LABEL_HEIGHT = 180

/** Labels each cube just above its projected silhouette. */
function cubeLabels(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, models: readonly Mat4[], color: (index: number) => string) {
  if (renderer.layout.css.height < MIN_CUBE_LABEL_HEIGHT) return
  models.forEach((model, index) => {
    const points = renderer.cubeScreenVertices(model).filter((point): point is CssPoint => point !== null)
    if (!points.length) return
    const top = Math.min(...points.map(point => point.y))
    const center = centroid(points)
    renderer.fillCssLabel(context, center.x, top - 11, DEPTH_CUBES[index].name, {
      color: color(index), align: 'center', background: LABEL_BACKGROUND, font: LABEL_FONT,
    })
  })
}

export function paintDepthColor({ renderer, context }: ThreeDPaintFrame, state: VisibilityState, probe: { x: number; y: number } | null): void {
  const models = fillDepthScene(renderer, state)
  renderer.present(context)
  cubeLabels(renderer, context, models, index => (index === 0 ? THREE_D_COLORS.brandBlue : THREE_D_COLORS.orange))
  probeRing(renderer, context, probe)
}

/** The live Z-buffer of exactly the same draw calls, normalized so `Near = bright` and `Far = dark`. */
export function paintDepthMap({ renderer, context }: ThreeDPaintFrame, state: VisibilityState, probe: { x: number; y: number } | null): void {
  const models = fillDepthScene(renderer, state)
  renderer.renderDepthMap(THREE_D_RGB.background)
  renderer.present(context, 'depth')
  cubeLabels(renderer, context, models, () => THREE_D_COLORS.text)
  probeRing(renderer, context, probe)
}

interface DepthViewsProps {
  state: VisibilityState
  probe: { x: number; y: number } | null
  gestures: ThreeDPointerHandler
}

export function DepthViews({ state, probe, gestures }: DepthViewsProps) {
  const colorFrame = useCallback((frame: ThreeDPaintFrame) => paintDepthColor(frame, state, probe), [state, probe])
  const depthMap = useCallback((frame: ThreeDPaintFrame) => paintDepthMap(frame, state, probe), [state, probe])
  const zbuffer = state.zbuffer ? 'ON' : 'OFF'
  const probeText = probe ? `, probe pixel (${probe.x}, ${probe.y}) ringed` : ''
  return (
    <div className="three-d-split visibility-split depth-split">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Color Frame with the Z-buffer ${zbuffer}: Cube A (blue) and Cube B (amber) intersect, drawn A then B${probeText}. Click to probe a pixel.`}
          paint={colorFrame}
          fixed={VISIBILITY_FRAME}
          onPointer={gestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Color Frame (Z-Buffer {zbuffer})</strong> <span>Draw order A → B</span>
        </p>
      </div>
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Depth Map of the live Z-buffer: Near = bright, Far = dark${probeText}. Click to probe a pixel.`}
          paint={depthMap}
          fixed={VISIBILITY_FRAME}
          onPointer={gestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true">
          <strong>Depth Map (Z-Buffer)</strong>
          <span className="depth-legend"><span className="depth-legend-bar" />Near = bright · Far = dark</span>
        </p>
      </div>
    </div>
  )
}
