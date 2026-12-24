import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CameraControls, CAMERA_MODE_LABELS, calibratedOrthoHalfHeight } from '../modules/graphics3d/components/CameraControls'
import {
  InspectorViews, ProjectionViews, RELATIVE_ACTION_LABELS, RelativeViews, raysName,
} from '../modules/graphics3d/components/CameraInspectorStage'
import { CAMERA_INSIGHT_HINTS, InspectorInsight, ProjectionsInsight, RelativeInsight } from '../modules/graphics3d/components/CameraInsight'
import { ThreeDHeading } from '../modules/graphics3d/components/ThreeDNav'
import { ThreeDInspector, type InspectorBadge } from '../modules/graphics3d/components/ThreeDInspector'
import { ThreeDMathInsight } from '../modules/graphics3d/components/ThreeDMathInsight'
import { ThreeDShareTools } from '../modules/graphics3d/components/ThreeDShareTools'
import { ThreeDStage, usePointerGestures } from '../modules/graphics3d/components/ThreeDStage'
import '../modules/graphics3d/components/threeD.css'
import {
  OBSERVER_LABELS, OBSERVER_ORBITS, OBSERVER_PITCH_LIMIT, compareProjection, compareRelative, cubeRotation, edgePartner,
  inspectorMatrices, projectVertex, testCubeModel, type ObserverOrbit,
} from '../modules/graphics3d/engine/camera'
import { vertexLabel } from '../modules/graphics3d/engine/geometry'
import { THREE_D_RGB } from '../modules/graphics3d/engine/renderer'
import { formatAngles, formatNumber, formatTuple, wrapDegrees } from '../modules/graphics3d/format'
import { OBSERVER_PRESETS, PROJECTION_LABELS, cameraPresets, defaultCameraState, type ThreeDPreset } from '../modules/graphics3d/presets'
import { THREE_D_ROUTES, cameraPipelineHandoffHref, encodeCameraShare, parseCameraShare } from '../modules/graphics3d/sharing'
import type { CameraMode, CameraState, Mat4, ObserverPreset, VertexIndex } from '../modules/graphics3d/types'

/** Degrees per CSS pixel of canvas drag, for both the cube rotation and the observer orbit. */
const DRAG_DEGREES_PER_PX = 0.5

function initialCamera(search: string): { state: CameraState; error: string } {
  const shared = parseCameraShare(search)
  if (!shared.ok) return { state: defaultCameraState(), error: shared.error }
  return { state: shared.value, error: '' }
}

function activePreset(state: CameraState): ThreeDPreset<CameraState> | null {
  const key = encodeCameraShare(state)
  return cameraPresets.find(preset => encodeCameraShare(preset.state) === key) ?? null
}

function presetBadge(state: CameraState): InspectorBadge {
  return { text: activePreset(state)?.name ?? 'Custom', tone: 'accent' }
}

function formatPixel(point: { x: number; y: number } | null): string {
  return point ? `(${formatNumber(point.x, 1)}, ${formatNumber(point.y, 1)}) px` : 'clipped'
}

function InspectorReadout({ state }: { state: CameraState }) {
  const { trace, plane } = projectVertex(state.vertex, cubeRotation(state.rotation), inspectorMatrices(state))
  const name = vertexLabel(state.vertex)
  const perspective = state.projection === 'perspective'
  return (
    <ThreeDInspector
      badges={[
        presetBadge(state),
        { text: `Vertex ${name}`, tone: 'orange' },
        { text: `World ${formatTuple(trace.world)}`, tone: 'muted', title: `${name} in world space, p_world = M · p_local` },
        { text: `Plane P′ ${formatTuple(plane)}`, tone: 'muted', title: 'Ray intersection with the projection plane (x′, y′)' },
        { text: `Screen ${formatPixel(trace.screen)}`, tone: 'muted', title: 'Camera View pixel position (y down)' },
        { text: raysName(state.projection), tone: 'violet' },
      ]}
    >
      <p>
        <strong>Triple sync:</strong> {name} (3D) ↔ P′ (plane) ↔ screen · p_view = {formatTuple(trace.view)} · depth −z_view ={' '}
        {formatNumber(trace.depth)}
      </p>
      <p className="muted">
        {perspective
          ? 'Perspective rays converge at Camera E: moving the cube farther shrinks P′ toward the optical axis.'
          : 'Orthographic rays are parallel and perpendicular to the plane: P′ = (x_view, y_view) for any distance.'}
      </p>
    </ThreeDInspector>
  )
}

function ProjectionsReadout({ state }: { state: CameraState }) {
  const perspective = compareProjection(state, 'perspective')
  const orthographic = compareProjection(state, 'orthographic')
  const name = vertexLabel(state.vertex)
  const edge = `${name}–${vertexLabel(edgePartner(state.vertex))}`
  const ratio = perspective.edge && orthographic.edge ? perspective.edge / orthographic.edge : null
  const formatEdge = (value: number | null) => value === null ? 'clipped' : `${formatNumber(value, 1)} px`
  return (
    <ThreeDInspector
      badges={[
        presetBadge(state),
        { text: `Test Cube Z = ${formatNumber(-state.dist)}`, tone: 'orange', title: 'View-space depth of the test cube center' },
        { text: `FOV ${state.fov}° · h = ${formatNumber(calibratedOrthoHalfHeight(state.fov))}`, tone: 'muted' },
        { text: ratio === null ? 'Edge ratio n/a' : `Edge ratio ${formatNumber(ratio, 3)}`, tone: 'violet', title: 'Perspective edge length / Orthographic edge length' },
      ]}
    >
      <p><strong>Perspective</strong> · {name} {formatPixel(perspective.screen)} · edge {edge} = {formatEdge(perspective.edge)}</p>
      <p><strong>Orthographic</strong> · {name} {formatPixel(orthographic.screen)} · edge {edge} = {formatEdge(orthographic.edge)}</p>
      <p className="muted">
        Points in the z_ref = −5 plane land on identical pixels in both views; farther away only the Perspective cube shrinks
        (≈ 5 / {formatNumber(state.dist)} = {formatNumber(5 / state.dist, 3)}), while the Orthographic size never changes.
      </p>
    </ThreeDInspector>
  )
}

function RelativeReadout({ state }: { state: CameraState }) {
  const comparison = useMemo(() => compareRelative(state, THREE_D_RGB.canvas), [state])
  const name = vertexLabel(state.vertex)
  const { differingPixels, maxDelta } = comparison.difference
  const identical = comparison.viewDelta < 1e-5
  const compare = state.action === 'compare'
  const view = state.action === 'camera' ? comparison.cameraView : comparison.cubeView
  const badges: InspectorBadge[] = [presetBadge(state), { text: `Δz = ${formatNumber(state.dz)}`, tone: 'orange' }]
  if (compare) {
    badges.push(
      { text: differingPixels === 0 ? '0 px difference' : `${differingPixels} px differ`, tone: differingPixels === 0 ? 'success' : 'danger', title: 'Pixels that differ between both renders' },
      { text: `Max channel Δ = ${maxDelta}`, tone: maxDelta === 0 ? 'success' : 'danger' },
      { text: identical ? 'p_view identical' : `p_view Δ = ${formatNumber(comparison.viewDelta, 4)}`, tone: identical ? 'success' : 'danger' },
    )
  } else {
    badges.push({ text: RELATIVE_ACTION_LABELS[state.action], tone: 'violet' })
  }
  return (
    <ThreeDInspector badges={badges}>
      {compare ? (
        <>
          <p><strong>Move Cube (+Δz)</strong> · {name} p_view = V · M · p_local = {formatTuple(comparison.cubeView[state.vertex], 3)}</p>
          <p><strong>Move Camera (−Δz)</strong> · {name} p_view = V′ · M′ · p_local = {formatTuple(comparison.cameraView[state.vertex], 3)}</p>
        </>
      ) : (
        <p>
          <strong>{RELATIVE_ACTION_LABELS[state.action]}</strong> · {name} p_view = {formatTuple(view[state.vertex], 3)} · predict the
          other setup, then choose Compare Overlay.
        </p>
      )}
      <p className="muted">
        {state.showObserver
          ? 'Observer View: the solid cube and E belong to Move Cube, the dashed outline and E′ to Move Camera.'
          : 'The Camera View has no landmarks. Show Observer View to see which object actually moved.'}
      </p>
    </ThreeDInspector>
  )
}

function useRotationDrag(onRotate: (dx: number, dy: number) => void) {
  const carry = useRef({ x: 0, y: 0 })
  return {
    drag(dx: number, dy: number) {
      const current = carry.current
      current.x += dy * DRAG_DEGREES_PER_PX
      current.y += dx * DRAG_DEGREES_PER_PX
      const wholeX = Math.trunc(current.x)
      const wholeY = Math.trunc(current.y)
      if (!wholeX && !wholeY) return
      current.x -= wholeX
      current.y -= wholeY
      onRotate(wholeX, wholeY)
    },
    end() {
      carry.current = { x: 0, y: 0 }
    },
  }
}

type RotationDrag = ReturnType<typeof useRotationDrag>

/** Canvas gestures for a cube viewport: drag rotates the cube, a click picks the nearest visible vertex. */
function useCubeGestures(
  latest: { current: CameraState },
  rotation: RotationDrag,
  model: (current: CameraState) => Mat4,
  onVertex: (vertex: VertexIndex) => void,
) {
  return usePointerGestures({
    onDrag: rotation.drag,
    onDragEnd: rotation.end,
    onPick(pointer, renderer) {
      const vertex = renderer.pickVertex(model(latest.current), pointer.x, pointer.y)
      if (vertex !== null) onVertex(vertex)
    },
  })
}

function sameOrbit(a: ObserverOrbit, b: ObserverOrbit): boolean {
  return a.yaw === b.yaw && a.pitch === b.pitch
}

export function ThreeDCameraPage() {
  const { search } = useLocation()
  const [initial] = useState(() => initialCamera(search))
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState<CameraState>(initial.state)
  const [orbit, setOrbit] = useState<ObserverOrbit>(OBSERVER_ORBITS[initial.state.observer])
  const latest = useRef(state)
  const { mode } = state

  useEffect(() => {
    latest.current = state
  }, [state])

  const update = useCallback((next: CameraState) => {
    setError('')
    setState(next)
  }, [])

  const applyState = useCallback((next: CameraState) => {
    setError('')
    setState(next)
    setOrbit(OBSERVER_ORBITS[next.observer])
  }, [])

  const changeMode = useCallback((next: CameraMode) => {
    if (next === latest.current.mode) return
    setError('')
    setState(current => ({ ...current, mode: next, dist: defaultCameraState(next).dist }))
  }, [])

  const chooseObserver = useCallback((observer: ObserverPreset) => {
    setState(current => ({ ...current, observer }))
    setOrbit(OBSERVER_ORBITS[observer])
  }, [])

  const rotation = useRotationDrag((wholeX, wholeY) => setState(current => ({
    ...current,
    rotation: { ...current.rotation, rx: wrapDegrees(current.rotation.rx + wholeX), ry: wrapDegrees(current.rotation.ry + wholeY) },
  })))

  const pickVertex = useCallback((vertex: VertexIndex) => setState(current => ({ ...current, vertex })), [])
  const cameraGestures = useCubeGestures(latest, rotation, current => cubeRotation(current.rotation), pickVertex)
  const projectionGestures = useCubeGestures(latest, rotation, current => testCubeModel(current.dist, current.rotation), pickVertex)
  const observerGestures = usePointerGestures({
    onDrag(dx, dy) {
      setOrbit(current => ({
        yaw: current.yaw - dx * DRAG_DEGREES_PER_PX,
        pitch: Math.max(-OBSERVER_PITCH_LIMIT, Math.min(OBSERVER_PITCH_LIMIT, current.pitch + dy * DRAG_DEGREES_PER_PX)),
      }))
    },
    onPick(pointer, renderer) {
      if (latest.current.mode !== 'inspector') return
      const vertex = renderer.pickVertex(cubeRotation(latest.current.rotation), pointer.x, pointer.y)
      if (vertex !== null) pickVertex(vertex)
    },
  })

  const { rotation: angles } = state
  const showObserverPresets = mode === 'inspector' || (mode === 'relative' && state.showObserver)
  const caption = mode === 'inspector'
    ? `Triple sync: ${vertexLabel(state.vertex)} (3D) ↔ P′ (plane) ↔ screen · drag Observer to orbit · drag Camera View to rotate the cube`
    : mode === 'projections'
      ? 'Same eye, direction & aspect · both views match at z_ref = −5 · drag to rotate the test cube'
      : 'Landmark-free Camera View · drag to rotate the cube'

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <ThreeDHeading workbench="camera" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <ThreeDStage caption={caption}>
            {mode === 'inspector' && (
              <InspectorViews state={state} orbit={orbit} observerGestures={observerGestures} cameraGestures={cameraGestures} />
            )}
            {mode === 'projections' && <ProjectionViews state={state} gestures={projectionGestures} />}
            {mode === 'relative' && (
              <RelativeViews state={state} orbit={orbit} observerGestures={observerGestures} cameraGestures={cameraGestures} />
            )}
          </ThreeDStage>
          {mode === 'inspector' && <InspectorReadout state={state} />}
          {mode === 'projections' && <ProjectionsReadout state={state} />}
          {mode === 'relative' && <RelativeReadout state={state} />}
          <div className="three-d-actions">
            <button type="button" className="button" onClick={() => applyState(defaultCameraState(mode))}>Reset</button>
            {showObserverPresets && OBSERVER_PRESETS.map(observer => (
              <button
                key={observer}
                type="button"
                className="button"
                aria-pressed={state.observer === observer && sameOrbit(orbit, OBSERVER_ORBITS[observer])}
                onClick={() => chooseObserver(observer)}
              >
                {OBSERVER_LABELS[observer]}
              </button>
            ))}
            {mode === 'inspector' && (
              <Link className="button three-d-handoff" to={cameraPipelineHandoffHref(state)}>
                Trace {vertexLabel(state.vertex)} in Pipeline →
              </Link>
            )}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {CAMERA_MODE_LABELS[mode]} · {mode === 'projections' ? 'Perspective and Orthographic' : PROJECTION_LABELS[state.projection]} · cube
            rotation {formatAngles([angles.rx, angles.ry, angles.rz])}
          </p>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <CameraControls
            state={state}
            onChange={update}
            onMode={changeMode}
            presetId={activePreset(state)?.id ?? null}
            onPreset={preset => applyState(preset.state)}
          />
          <ThreeDShareTools href={`${THREE_D_ROUTES.camera}${encodeCameraShare(state)}`} />
        </aside>
      </div>
      <ThreeDMathInsight hint={CAMERA_INSIGHT_HINTS[mode]}>
        {() => mode === 'inspector'
          ? <InspectorInsight state={state} />
          : mode === 'projections'
            ? <ProjectionsInsight state={state} />
            : <RelativeInsight state={state} />}
      </ThreeDMathInsight>
    </section>
  )
}
