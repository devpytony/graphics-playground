import { useCallback } from 'react'
import {
  CAMERA_VIEW_FRAME, COMPARISON_FRAME, GROUND_LINES, OBSERVER_LABELS, OBSERVER_ORBITS, PROJECTION_GROUND_Y,
  PROJECTION_PLANE_DISTANCE, REFERENCE_CUBES, REFERENCE_ROW_X, RELATIVE_FOCUS, cubeRotation, edgePartner, inspectorCamera,
  inspectorFocus, inspectorMatrices, inspectorVolume, observerCamera, projectVertex, projectionCamera, relativeSetup,
  sliceCorners, testCubeCenter, testCubeModel, type ObserverOrbit,
} from '../engine/camera'
import { CUBE_EDGES, CUBE_VERTICES, DEFAULT_FACE_RGB, hexToRgb, mixRgb, vertexLabel } from '../engine/geometry'
import { RELATIVE_EYE_Z, classifyFaces } from '../engine/pipeline'
import { drawCssMarker, type LineStyle, type SoftwareRenderer } from '../engine/renderer'
import { THREE_D_COLORS, THREE_D_RGB } from '../engine/colors'
import { worldPoint } from '../engine/transforms'
import { formatNumber } from '../format'
import { PROJECTION_LABELS, PROJECTION_REFERENCE_DEPTH, VERTEX_INDICES } from '../presets'
import type { CameraState, Projection, Vec3 } from '../types'
import { EDGE_STYLE } from './cubeDrawing'
import { ThreeDPreviewCanvas, type ThreeDPaintFrame, type ThreeDPointerHandler } from './ThreeDPreviewCanvas'

const LABEL_BACKGROUND = 'rgba(12, 18, 26, 0.78)'
const PLANE_RGB = hexToRgb(THREE_D_COLORS.accent)
const REFERENCE_RGB = DEFAULT_FACE_RGB.map(rgb => mixRgb(rgb, THREE_D_RGB.canvas, 0.55))

const RAY: LineStyle = { color: THREE_D_COLORS.muted, width: 1, dash: [4, 4], alpha: 0.85 }
const HIDDEN_RAY: LineStyle = { color: THREE_D_COLORS.muted, width: 1, dash: [2, 6], alpha: 0.3 }
const ACTIVE_RAY: LineStyle = { color: THREE_D_COLORS.orange, width: 2.5 }
const HIDDEN_ACTIVE_RAY: LineStyle = { color: THREE_D_COLORS.orange, width: 1.5, dash: [4, 4], alpha: 0.55 }
const VOLUME: LineStyle = { color: THREE_D_COLORS.brandBlue, width: 1, alpha: 0.55 }
const HIDDEN_VOLUME: LineStyle = { color: THREE_D_COLORS.brandBlue, width: 1, dash: [3, 5], alpha: 0.25 }
const PLANE_EDGE: LineStyle = { color: THREE_D_COLORS.accent, width: 1.6 }
const HIDDEN_PLANE_EDGE: LineStyle = { color: THREE_D_COLORS.accent, width: 1, dash: [3, 5], alpha: 0.4 }
const PLANE_OUTLINE: LineStyle = { color: THREE_D_COLORS.text, width: 1.3, alpha: 0.9 }
const GRID: LineStyle = { color: THREE_D_COLORS.muted, width: 1, alpha: 0.4 }
const Z_REF: LineStyle = { color: THREE_D_COLORS.accent, width: 1.6, dash: [6, 4] }
const REFERENCE_EDGE: LineStyle = { color: THREE_D_COLORS.background, width: 1, alpha: 0.55 }
const TRACKED_EDGE: LineStyle = { color: THREE_D_COLORS.orange, width: 3 }
const HIDDEN_TRACKED_EDGE: LineStyle = { color: THREE_D_COLORS.orange, width: 1.5, dash: [3, 4], alpha: 0.6 }
const COMPACT_VIEWPORT_PX = 220
const DROP_LINE: LineStyle = { color: THREE_D_COLORS.orange, width: 1.2, dash: [3, 4], alpha: 0.8 }
const MOVE_CUBE_COLOR = THREE_D_COLORS.accent
const MOVE_CAMERA_COLOR = THREE_D_COLORS.orange

/** The identical orange ring used for `Vk` on the cube, `P′` on the plane, and the screen point in Camera View. */
export function drawTrackedRing(context: CanvasRenderingContext2D, x: number, y: number): void {
  drawCssMarker(context, x, y, { radius: 8, fill: null, stroke: THREE_D_COLORS.background, width: 5 })
  drawCssMarker(context, x, y, { radius: 8, fill: null, stroke: THREE_D_COLORS.orange, width: 2.5 })
  drawCssMarker(context, x, y, { radius: 2.5, fill: THREE_D_COLORS.orange, stroke: null })
}

function ringAt(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, point: Vec3, label: string | null, side: 1 | -1 = 1) {
  const p = renderer.projectPoint(point)
  if (!p) return
  drawTrackedRing(context, p.x, p.y)
  if (label) renderer.fillCssLabel(context, p.x + side * 12, p.y - 13, label, {
    color: THREE_D_COLORS.orange,
    align: side > 0 ? 'left' : 'right',
    background: LABEL_BACKGROUND,
  })
}

function eyeMarker(renderer: SoftwareRenderer, context: CanvasRenderingContext2D, eye: Vec3, label: string | null, color: string, dy = -14) {
  const p = renderer.projectPoint(eye)
  if (!p) return
  drawCssMarker(context, p.x, p.y, { radius: 6, fill: color, stroke: THREE_D_COLORS.background, width: 2 })
  if (label) renderer.fillCssLabel(context, p.x, p.y + dy, label, { color, align: 'center', background: LABEL_BACKGROUND })
}

/** Narrow observer viewports keep only the `Vk` label so secondary captions never cover the scene. */
function compactViewport(renderer: SoftwareRenderer): boolean {
  const { width, height } = renderer.layout.css
  return Math.min(width, height) < COMPACT_VIEWPORT_PX
}

/** Title block over a compact observer viewport: `Observer View` plus a detail line that wraps in side-by-side columns. */
const TITLE_HEIGHT_PX = { column: 60, row: 42 }

/** Fraction of a compact titled viewport kept free above the scene, so axes and rays never run through the title. */
function titleInset(renderer: SoftwareRenderer, titled: boolean): number {
  if (!titled || !compactViewport(renderer)) return 0
  const { width, height } = renderer.layout.css
  return Math.min(0.4, (width < COMPACT_VIEWPORT_PX ? TITLE_HEIGHT_PX.column : TITLE_HEIGHT_PX.row) / height)
}

/* ---------------------------------------------------------------- Camera Inspector */

/**
 * External view of the inspected camera: view volume, translucent projection plane with the projected cube, and rays.
 * `titled` marks canvases with an overlaid viewport title.
 */
export function paintInspectorObserver(frame: ThreeDPaintFrame, state: CameraState, orbit: ObserverOrbit, titled = false): void {
  const { renderer, context } = frame
  const camera = inspectorMatrices(state)
  const model = cubeRotation(state.rotation)
  const projections = VERTEX_INDICES.map(vertex => projectVertex(vertex, model, camera))
  const faces = classifyFaces(model, camera, CAMERA_VIEW_FRAME)
  const plane = sliceCorners(camera.spec, CAMERA_VIEW_FRAME.width / CAMERA_VIEW_FRAME.height, PROJECTION_PLANE_DISTANCE)

  renderer.setCamera(observerCamera(orbit, inspectorFocus(state), renderer.aspect, titleInset(renderer, titled)))
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')
  renderer.blendPolygon(plane, PLANE_RGB, 0.14)
  for (const face of faces) {
    if (face.front) renderer.blendPolygon(face.face.quad.map(vertex => projections[vertex].planeWorld), DEFAULT_FACE_RGB[face.index], 0.55)
  }
  renderer.present(context)

  renderer.strokeOccludedAxes(context, 2.2)
  const volume = inspectorVolume(state)
  renderer.strokeOccludedPolyline(context, volume.far, VOLUME, HIDDEN_VOLUME, true)
  if (state.projection === 'orthographic') renderer.strokeOccludedPolyline(context, volume.near, VOLUME, HIDDEN_VOLUME, true)
  volume.near.forEach((near, corner) => renderer.strokeOccludedPolyline(context, [near, volume.far[corner]], VOLUME, HIDDEN_VOLUME))
  renderer.strokeOccludedPolyline(context, plane, PLANE_EDGE, HIDDEN_PLANE_EDGE, true)
  for (const [a, b] of CUBE_EDGES) {
    if (!faces.some(({ front, face }) => front && face.quad.includes(a) && face.quad.includes(b))) continue
    renderer.strokeOccludedPolyline(context, [projections[a].planeWorld, projections[b].planeWorld], PLANE_OUTLINE)
  }
  renderer.strokeCubeOutline(context, model, EDGE_STYLE)

  for (const { trace, rayOrigin } of projections) {
    if (trace.vertex !== state.vertex) renderer.strokeOccludedPolyline(context, [rayOrigin, trace.world], RAY, HIDDEN_RAY)
  }
  const active = projections[state.vertex]
  renderer.strokeOccludedPolyline(context, [active.rayOrigin, active.trace.world], ACTIVE_RAY, HIDDEN_ACTIVE_RAY)

  const compact = compactViewport(renderer)
  if (!compact) {
    renderer.fillLabel(context, plane[3], `Plane d = ${formatNumber(PROJECTION_PLANE_DISTANCE, 1)}`, {
      color: THREE_D_COLORS.accent, dy: -12, align: 'center', background: LABEL_BACKGROUND,
    })
  }
  eyeMarker(renderer, context, camera.spec.eye, compact ? null : 'Camera E', THREE_D_COLORS.accent)
  ringAt(renderer, context, active.planeWorld, compact ? null : 'P′', -1)
  ringAt(renderer, context, active.trace.world, vertexLabel(state.vertex))
}

/** The inspected camera's own output through exactly the same `V` and `P` as the readouts. */
export function paintInspectorCamera(frame: ThreeDPaintFrame, state: CameraState): void {
  const { renderer, context } = frame
  const model = cubeRotation(state.rotation)
  renderer.setCamera(inspectorCamera(state))
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  const center = renderer.projectPoint([0, 0, 0])
  if (center) {
    context.save()
    context.strokeStyle = THREE_D_COLORS.muted
    context.globalAlpha = 0.6
    context.beginPath()
    context.moveTo(center.x - 7, center.y)
    context.lineTo(center.x + 7, center.y)
    context.moveTo(center.x, center.y - 7)
    context.lineTo(center.x, center.y + 7)
    context.stroke()
    context.restore()
  }
  renderer.strokeCubeOutline(context, model, EDGE_STYLE)
  renderer.drawCubeVertices(context, model, { radius: 3, fill: THREE_D_COLORS.text, hiddenFill: null, labels: 'none' })
  ringAt(renderer, context, worldPoint(model, CUBE_VERTICES[state.vertex]), vertexLabel(state.vertex))
}

interface ObserverViewsProps {
  state: CameraState
  orbit: ObserverOrbit
  observerGestures: ThreeDPointerHandler
  cameraGestures: ThreeDPointerHandler
}

export function observerName(state: CameraState, orbit: ObserverOrbit): string {
  const preset = OBSERVER_ORBITS[state.observer]
  return preset.yaw === orbit.yaw && preset.pitch === orbit.pitch ? OBSERVER_LABELS[state.observer] : 'Custom orbit'
}

export function raysName(projection: Projection): string {
  return projection === 'perspective' ? 'Converging rays' : 'Parallel rays'
}

export function InspectorViews({ state, orbit, observerGestures, cameraGestures }: ObserverViewsProps) {
  const observer = useCallback((frame: ThreeDPaintFrame) => paintInspectorObserver(frame, state, orbit, true), [state, orbit])
  const camera = useCallback((frame: ThreeDPaintFrame) => paintInspectorCamera(frame, state), [state])
  const vertex = vertexLabel(state.vertex)
  const rays = raysName(state.projection)
  return (
    <div className="three-d-split camera-split">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Observer View (${observerName(state, orbit)}): camera E, ${PROJECTION_LABELS[state.projection]} view volume, projection plane, cube, and ${rays.toLowerCase()} to ${vertex}`}
          paint={observer}
          onPointer={observerGestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true"><strong>Observer View</strong> <span>{observerName(state, orbit)} · {rays}</span></p>
      </div>
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Camera View: ${PROJECTION_LABELS[state.projection]} output through the same V and P, ${vertex} ringed`}
          paint={camera}
          fixed={CAMERA_VIEW_FRAME}
          onPointer={cameraGestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true"><strong>Camera View</strong> <span>{CAMERA_VIEW_FRAME.width} × {CAMERA_VIEW_FRAME.height} px</span></p>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Perspective vs Orthographic */

export function paintProjection(frame: ThreeDPaintFrame, state: CameraState, projection: Projection): void {
  const { renderer, context } = frame
  const model = testCubeModel(state.dist, state.rotation)
  renderer.setCamera(projectionCamera(projection, state.fov))
  renderer.beginFrame(THREE_D_RGB.canvas)
  for (const cube of REFERENCE_CUBES) renderer.fillCube(cube.model, REFERENCE_RGB, 'back')
  renderer.fillCube(model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)

  for (const line of GROUND_LINES) renderer.strokeOccludedPolyline(context, line, GRID)
  const zRef = REFERENCE_CUBES[0].center[2]
  const rowEdge = REFERENCE_ROW_X + 0.75
  renderer.strokeOccludedPolyline(context, [[-rowEdge, PROJECTION_GROUND_Y, zRef], [rowEdge, PROJECTION_GROUND_Y, zRef]], Z_REF)
  for (const cube of REFERENCE_CUBES) renderer.strokeOccludedCube(context, cube.model, REFERENCE_EDGE)
  renderer.fillLabel(context, [0, PROJECTION_GROUND_Y, zRef], `z_ref = −${PROJECTION_REFERENCE_DEPTH}`, {
    color: THREE_D_COLORS.accent, dy: 12, align: 'center', background: LABEL_BACKGROUND,
  })

  const center = testCubeCenter(state.dist)
  renderer.strokeOccludedPolyline(context, [center, [center[0], PROJECTION_GROUND_Y, center[2]]], DROP_LINE)
  renderer.strokeOccludedCube(context, model, EDGE_STYLE)
  const a = worldPoint(model, CUBE_VERTICES[state.vertex])
  const b = worldPoint(model, CUBE_VERTICES[edgePartner(state.vertex)])
  renderer.strokeOccludedPolyline(context, [a, b], TRACKED_EDGE, HIDDEN_TRACKED_EDGE)
  ringAt(renderer, context, a, vertexLabel(state.vertex))
}

function ProjectionViewport({ state, projection, gestures }: { state: CameraState; projection: Projection; gestures: ThreeDPointerHandler }) {
  const paint = useCallback((frame: ThreeDPaintFrame) => paintProjection(frame, state, projection), [state, projection])
  const detail = projection === 'perspective' ? `FOV ${state.fov}° · shrinks with depth` : 'h = tan(FOV / 2) · |z_ref|'
  return (
    <div className="three-d-viewport">
      <ThreeDPreviewCanvas
        label={`${PROJECTION_LABELS[projection]} viewport: reference cube rows, ground grid, and the test cube at z = −${formatNumber(state.dist)} with ${vertexLabel(state.vertex)} ringed`}
        paint={paint}
        fixed={COMPARISON_FRAME}
        onPointer={gestures}
      />
      <p className="three-d-viewport-label" aria-hidden="true"><strong>{PROJECTION_LABELS[projection]}</strong> <span>{detail}</span></p>
    </div>
  )
}

export function ProjectionViews({ state, gestures }: { state: CameraState; gestures: ThreeDPointerHandler }) {
  return (
    <div className="three-d-split">
      <ProjectionViewport state={state} projection="perspective" gestures={gestures} />
      <ProjectionViewport state={state} projection="orthographic" gestures={gestures} />
    </div>
  )
}

/* ---------------------------------------------------------------- Object vs Camera */

export const RELATIVE_ACTION_LABELS = {
  cube: 'Move Cube (+Δz)',
  camera: 'Move Camera (−Δz)',
  compare: 'Compare Overlay',
} as const

/** Landmark-free Camera View; `Compare Overlay` outlines the `-Δz` camera render over the `+Δz` cube render. */
export function paintRelativeCamera(frame: ThreeDPaintFrame, state: CameraState): void {
  const { renderer, context } = frame
  const cube = relativeSetup(state, 'cube')
  const moved = relativeSetup(state, 'camera')
  const primary = state.action === 'camera' ? moved : cube
  renderer.setCamera(primary.camera)
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(primary.model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  if (state.action !== 'compare') {
    renderer.strokeCubeOutline(context, primary.model, EDGE_STYLE)
    return
  }
  renderer.setCamera(moved.camera)
  renderer.strokeCubeOutline(context, moved.model, { color: MOVE_CAMERA_COLOR, width: 2.5, dash: [7, 5] })
}

/** World-space side of the experiment: the cube moved `+Δz` for one setup and the camera moved `-Δz` for the other. */
export function paintRelativeObserver(frame: ThreeDPaintFrame, state: CameraState, orbit: ObserverOrbit): void {
  const { renderer, context } = frame
  const cube = relativeSetup(state, 'cube')
  const moved = relativeSetup(state, 'camera')
  const cameraAction = state.action === 'camera'
  const solid = cameraAction ? moved : cube
  const ghost = cameraAction ? cube : moved
  const ghostColor = cameraAction ? MOVE_CUBE_COLOR : MOVE_CAMERA_COLOR
  const aspect = COMPARISON_FRAME.width / COMPARISON_FRAME.height

  renderer.setCamera(observerCamera(orbit, RELATIVE_FOCUS, renderer.aspect, titleInset(renderer, true)))
  renderer.beginFrame(THREE_D_RGB.canvas)
  renderer.fillCube(solid.model, DEFAULT_FACE_RGB, 'back')
  renderer.present(context)
  renderer.strokeOccludedAxes(context, 2.2)
  renderer.strokeCubeOutline(context, solid.model, EDGE_STYLE)
  renderer.strokeOccludedCube(context, ghost.model,
    { color: ghostColor, width: 2, dash: [6, 4] }, { color: ghostColor, width: 1, dash: [2, 5], alpha: 0.45 })
  renderer.strokeFrustum(context, cube.camera, aspect, 0, 1.1, { color: MOVE_CUBE_COLOR, width: 1.2, alpha: 0.9 })
  renderer.strokeFrustum(context, moved.camera, aspect, 0, 1.1, { color: MOVE_CAMERA_COLOR, width: 1.2, alpha: 0.9 })

  const dz = state.dz
  if (dz > 0) {
    renderer.strokeArrow(context, [0, 2.15, 0], [0, 2.15, dz], { color: MOVE_CUBE_COLOR, width: 2.2 })
    renderer.fillLabel(context, [0, 2.15, dz / 2], '+Δz', { color: MOVE_CUBE_COLOR, dy: -13, align: 'center', background: LABEL_BACKGROUND })
    renderer.strokeArrow(context, [0, 0.85, RELATIVE_EYE_Z], [0, 0.85, RELATIVE_EYE_Z - dz], { color: MOVE_CAMERA_COLOR, width: 2.2 })
    renderer.fillLabel(context, [0, 0.85, RELATIVE_EYE_Z - dz / 2], '−Δz', { color: MOVE_CAMERA_COLOR, dy: -13, align: 'center', background: LABEL_BACKGROUND })
  }
  eyeMarker(renderer, context, cube.camera.eye, 'E', MOVE_CUBE_COLOR, 16)
  eyeMarker(renderer, context, moved.camera.eye, 'E′', MOVE_CAMERA_COLOR, 16)
}

export function RelativeViews({ state, orbit, observerGestures, cameraGestures }: ObserverViewsProps) {
  const camera = useCallback((frame: ThreeDPaintFrame) => paintRelativeCamera(frame, state), [state])
  const observer = useCallback((frame: ThreeDPaintFrame) => paintRelativeObserver(frame, state, orbit), [state, orbit])
  const action = RELATIVE_ACTION_LABELS[state.action]
  const cameraView = (
    <div className="three-d-viewport">
      <ThreeDPreviewCanvas
        label={`Landmark-free Camera View: ${action} with Δz = ${formatNumber(state.dz)}`}
        paint={camera}
        fixed={COMPARISON_FRAME}
        onPointer={cameraGestures}
      />
      <p className="three-d-viewport-label" aria-hidden="true"><strong>Camera View</strong> <span>{action}</span></p>
    </div>
  )
  if (!state.showObserver) return <div className="three-d-split camera-single">{cameraView}</div>
  return (
    <div className="three-d-split camera-split">
      <div className="three-d-viewport">
        <ThreeDPreviewCanvas
          label={`Observer View (${observerName(state, orbit)}): the cube shifted +Δz with eye E, and the camera E′ shifted −Δz`}
          paint={observer}
          onPointer={observerGestures}
        />
        <p className="three-d-viewport-label" aria-hidden="true"><strong>Observer View</strong> <span>World space · Δz = {formatNumber(state.dz)}</span></p>
      </div>
      {cameraView}
    </div>
  )
}
