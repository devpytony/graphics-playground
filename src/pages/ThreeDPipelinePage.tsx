import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { useReducedMotion } from '../components/useCurveAnimation'
import { PIPELINE_MODE_LABELS, PipelineControls } from '../modules/graphics3d/components/PipelineControls'
import { PIPELINE_INSIGHT_HINTS, ParallelInsight, PipelineInsight } from '../modules/graphics3d/components/PipelineInsight'
import { ParallelViews, PipelineViews, loupeCellPixel, type ParallelView, type PipelineView } from '../modules/graphics3d/components/PipelineStage'
import { ThreeDHeading } from '../modules/graphics3d/components/ThreeDNav'
import { ThreeDInspector, type InspectorBadge } from '../modules/graphics3d/components/ThreeDInspector'
import { ThreeDMathInsight } from '../modules/graphics3d/components/ThreeDMathInsight'
import { ThreeDShareTools } from '../modules/graphics3d/components/ThreeDShareTools'
import { ThreeDStage, usePointerGestures, useRotationDrag } from '../modules/graphics3d/components/ThreeDStage'
import { ThreeDTransport } from '../modules/graphics3d/components/ThreeDTransport'
import '../modules/graphics3d/components/threeD.css'
import { CUBE_FACES, CUBE_TRIANGLES, facesOfVertex, vertexLabel } from '../modules/graphics3d/engine/geometry'
import {
  LAST_PIPELINE_STEP, PIPELINE_STAGES, classifyFaces, inspectOwnership, pipelineCamera, traceVertex,
  type FaceVisibility, type OwnershipReport, type VertexTrace,
} from '../modules/graphics3d/engine/pipeline'
import { REFERENCE_VIEWPORT } from '../modules/graphics3d/engine/frame'
import { formatAngles, formatNumber, formatTuple, wrapDegrees } from '../modules/graphics3d/format'
import { cameraMatrices, composeSRT } from '../modules/graphics3d/math/mat4'
import { VERTEX_INDICES, defaultPipelineState, pipelinePose, pipelinePresets, type ThreeDPreset } from '../modules/graphics3d/presets'
import {
  ANALYTICAL_SCALE, PARALLEL_DISCLAIMER, PARALLEL_EXEC_LABELS, formatCount, parallelProgress, parallelTicks, vertexTransforms,
} from '../modules/graphics3d/scenes/parallelSim'
import { THREE_D_ROUTES, encodePipelineShare, parsePipelineShare } from '../modules/graphics3d/sharing'
import type { PipelineMode, PipelineState, VertexIndex } from '../modules/graphics3d/types'
import { StepPlaybackController } from '../modules/rasterization/playback/stepController'

type Pixel = { x: number; y: number }

/** One pipeline stage per second at `1×`, so Play narrates the eight stages in eight seconds. */
const PIPELINE_STEPS_PER_SECOND = 1
const FRAME_ASPECT = REFERENCE_VIEWPORT.width / REFERENCE_VIEWPORT.height
const EDGE_LABELS = ['E0', 'E1', 'E2'] as const
const LAMBDA_LABELS = ['λ0', 'λ1', 'λ2'] as const

/** Ticks per second at `1×`: `16` cubes highlight `128` vertices sequentially in `32 s`; larger scenes speed up linearly. */
function parallelRate(cubes: number): number {
  return 4 * Math.max(1, cubes / 16)
}

function initialPipeline(search: string): { state: PipelineState; error: string } {
  const shared = parsePipelineShare(search)
  if (!shared.ok) return { state: defaultPipelineState(), error: shared.error }
  return { state: shared.value, error: '' }
}

interface ControllerSetup {
  controller: StepPlaybackController
  /** Parallel mode starts playing on its own unless a paused tick was shared or motion is reduced. */
  autoplay: boolean
}

function createController(state: PipelineState, reducedMotion: boolean, speed = 1): ControllerSetup {
  let controller: StepPlaybackController
  let autoplay = false
  if (state.mode === 'pipeline') {
    const step = state.step ?? 0
    controller = StepPlaybackController.withBrowserClock(LAST_PIPELINE_STEP, PIPELINE_STEPS_PER_SECOND, step < LAST_PIPELINE_STEP ? step : undefined)
  } else {
    const ticks = parallelTicks(state.cubes, state.exec, state.batch)
    let step = state.step
    if (step === null) {
      if (reducedMotion) step = Math.max(1, Math.floor(ticks / 2))
      else {
        step = 0
        autoplay = true
      }
    }
    controller = StepPlaybackController.withBrowserClock(ticks, parallelRate(state.cubes), step < ticks ? step : undefined)
  }
  if (speed !== 1) controller.setSpeed(speed)
  return { controller, autoplay }
}

/** Presets name a scene, not a moment: the stage, tick and inspected pixel never change which preset is active. */
function identityKey(state: PipelineState): string {
  return encodePipelineShare({ ...state, step: state.mode === 'pipeline' ? 0 : null, pixel: null })
}

function activePreset(state: PipelineState): ThreeDPreset<PipelineState> | null {
  const key = identityKey(state)
  return pipelinePresets.find(preset => identityKey(preset.state) === key) ?? null
}

function presetBadge(state: PipelineState): InspectorBadge {
  return { text: activePreset(state)?.name ?? 'Custom', tone: 'accent' }
}

function clampPixel(pixel: Pixel): Pixel {
  return {
    x: Math.min(REFERENCE_VIEWPORT.width - 1, Math.max(0, pixel.x)),
    y: Math.min(REFERENCE_VIEWPORT.height - 1, Math.max(0, pixel.y)),
  }
}

function faceName(face: number): string {
  return CUBE_FACES[face].label
}

function triangleTitle(index: number): string {
  const triangle = CUBE_TRIANGLES[index]
  return `T${index} (${triangle.vertices.map(vertexLabel).join(', ')})`
}

/* ---------------------------------------------------------------- Readouts */

function clipBadge(trace: VertexTrace): InspectorBadge {
  return trace.inside
    ? { text: 'Inside frustum', tone: 'success' }
    : { text: `Clipped: ${trace.failing.join(' + ')}`, tone: 'danger', title: 'Failing clip planes' }
}

function ClipTestTable({ trace }: { trace: VertexTrace }) {
  return (
    <table className="three-d-table clip-table">
      <caption className="visually-hidden">Six clip-plane tests in homogeneous clip space</caption>
      <thead>
        <tr><th scope="col">Plane</th><th scope="col">Inequality</th><th scope="col">Margin</th><th scope="col">Result</th></tr>
      </thead>
      <tbody>
        {trace.tests.map(test => (
          <tr key={test.plane} className={test.pass ? 'clip-pass' : 'clip-fail'}>
            <th scope="row">{test.plane}</th>
            <td>{test.inequality}</td>
            <td>{formatNumber(test.margin, 3)}</td>
            <td className="three-d-status">{test.pass ? 'Pass' : 'Fail'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function clippedExplanation(trace: VertexTrace, name: string): string {
  const worst = trace.tests.filter(test => !test.pass).map(test => `${test.plane}: ${test.inequality} misses by ${formatNumber(-test.margin, 3)}`)
  return `${name} violates ${worst.join('; ')}. The clipper keeps only the parts of its edges inside the frustum, so ${name} itself never reaches a pixel.`
}

function TraceLines({ view, trace }: { view: PipelineView; trace: VertexTrace }) {
  const name = vertexLabel(view.vertex)
  switch (view.step) {
    case 0:
      return (
        <ul className="three-d-list">
          <li>p_local = {name} = {formatTuple([...trace.local, 1], 0)}</li>
          <li>Unit cube corners are the eight (±1, ±1, ±1) points around the local origin.</li>
        </ul>
      )
    case 1:
      return (
        <ul className="three-d-list">
          <li>p_world = M · p_local = {formatTuple([...trace.world, 1])}</li>
          <li>M = T · R · S: scale first, then rotate, then translate.</li>
        </ul>
      )
    case 2:
      return (
        <ul className="three-d-list">
          <li>p_view = V · p_world = {formatTuple([...trace.view, 1])}</li>
          <li>Depth −z_v = {formatNumber(trace.depth)} {trace.depth > 0 ? 'in front of the camera' : 'behind the camera'}</li>
        </ul>
      )
    case 3:
      return (
        <ul className="three-d-list">
          <li>p_clip = P · p_view = {formatTuple(trace.clip)}</li>
          <li>
            w_c = {formatNumber(trace.clip[3])}{' '}
            {view.projection === 'perspective' ? '= −z_v, the depth that /w divides by next' : '= 1 for orthographic: no foreshortening'}
          </li>
        </ul>
      )
    case 4:
      return (
        <>
          <ClipTestTable trace={trace} />
          <p>
            {trace.inside
              ? `All six inequalities −w ≤ x, y, z ≤ w hold, so ${name} survives clipping.`
              : clippedExplanation(trace, name)}
          </p>
        </>
      )
    case 5:
      if (!trace.ndc) {
        return <p>Skipped — w_c = {formatNumber(trace.clip[3])} ≤ 0: the vertex is behind the camera plane and cannot be divided by w.</p>
      }
      return (
        <ul className="three-d-list">
          {trace.inside
            ? <li>p_ndc = (x_c, y_c, z_c) / w_c = {formatTuple(trace.ndc, 3)} ∈ [−1, 1]³</li>
            : <li>Skipped — clipped by {trace.failing.join(' + ')}: dividing would give {formatTuple(trace.ndc, 3)}, outside [−1, 1]³.</li>}
          <li>w_c = {formatNumber(trace.clip[3])}</li>
        </ul>
      )
    case 6:
      if (!trace.screen || !trace.pixel) {
        return <p>No screen position: {name} is clipped by {trace.failing.join(' + ') || 'the near plane'}, so the viewport map is never applied to it.</p>
      }
      return (
        <ul className="three-d-list">
          <li>x_s = (x_n + 1) / 2 · {REFERENCE_VIEWPORT.width} = {formatNumber(trace.screen.x, 3)}</li>
          <li>y_s = (1 − y_n) / 2 · {REFERENCE_VIEWPORT.height} = {formatNumber(trace.screen.y, 3)} (y down)</li>
          <li>z_buf = (z_n + 1) / 2 = {formatNumber(trace.screen.z, 4)} · pixel ({trace.pixel.px}, {trace.pixel.py})</li>
        </ul>
      )
    default:
      return null
  }
}

function edgeCell(value: number, pass: boolean, topLeft: boolean): string {
  const text = formatNumber(value, 2)
  if (value === 0) return `${text} ${pass ? '✓' : '✗'} (${topLeft ? 'top-left' : 'not top-left'})`
  return `${text} ${pass ? '✓' : '✗'}`
}

function fragmentStatus(report: OwnershipReport, faces: readonly FaceVisibility[], fragment: OwnershipReport['competitors'][number]): string {
  const probe = report.probe!
  const face = faces[CUBE_TRIANGLES[fragment.owner].face]
  const back = face && !face.front ? ' · back face, culled in the Solid Frame' : ''
  if (fragment.index === probe.winner) return `wins (nearest)${back}`
  return `${fragment.painted ? 'overwritten by nearer' : 'farther → rejected'}${back}`
}

function OwnershipLines({ view, faces }: { view: PipelineView; faces: readonly FaceVisibility[] }) {
  const report = view.ownership
  const name = vertexLabel(view.vertex)
  if (!report) return null
  if (report.status === 'hidden-corner') {
    const around = facesOfVertex(view.vertex).map(face => CUBE_FACES[face].name).join(', ')
    return (
      <p>
        {name} is the hidden back corner: all three faces around it ({around}) face away from the camera, so back-face culling removes
        every triangle containing {name} and no visible pixel belongs to it.
        {report.suggestedVertex !== null && ` Jump to ${vertexLabel(report.suggestedVertex)} to inspect a front-facing corner.`}
      </p>
    )
  }
  if (report.status === 'clipped' || !report.triangle || !report.pixel || !report.sample || !report.probe) {
    return <p>{name} is clipped, so Step 7 has no on-screen corner to inspect. Move the cube back inside the frustum.</p>
  }
  const { sample, triangle, face, pixel, probe } = report
  const winner = probe.fragments.find(fragment => fragment.index === probe.winner)
  const nearer = probe.fragments.filter(fragment => fragment.owner !== triangle.index)
  const verdict = !sample.covered
    ? `Pixel (${pixel.px}, ${pixel.py}) lies outside ${triangleTitle(triangle.index)}: at least one edge function is negative. Pick a loupe cell with an orange dot.`
    : report.ownsPixel
      ? `${triangleTitle(triangle.index)} owns pixel (${pixel.px}, ${pixel.py}): its center passes all three edge tests and z_T = ${formatNumber(sample.z, 4)} is the smallest depth stored there${nearer.length ? `, beating ${nearer.map(fragment => `T${fragment.owner} (z = ${formatNumber(fragment.z, 4)})`).join(', ')}` : ''}.`
      : `${triangleTitle(triangle.index)} covers pixel (${pixel.px}, ${pixel.py}) but loses the Z-test to ${winner ? `T${winner.owner} on ${faceName(CUBE_TRIANGLES[winner.owner].face)} (z = ${formatNumber(winner.z, 4)})` : 'a nearer fragment'}.`
  return (
    <>
      <p>
        1 · Back-face check: {face?.face.label} n · v = {formatNumber(face?.dot ?? 0, 3)} &gt; 0 → <strong>Front</strong>
        {face?.screenArea2 != null && ` (screen area 2A = ${formatNumber(face.screenArea2, 1)} < 0, counter-clockwise on a y-down screen)`}
      </p>
      <p>2 · Edge tests at the pixel center ({pixel.px + 0.5}, {pixel.py + 0.5}):</p>
      <table className="three-d-table edge-table pipeline-edge-table">
        <caption className="visually-hidden">Edge functions and barycentric weights at the pixel center</caption>
        <thead>
          <tr>
            <th scope="col">Edge</th>
            <th scope="col">E(center)</th>
            <th scope="col">Barycentric</th>
          </tr>
        </thead>
        <tbody>
          {EDGE_LABELS.map((label, edge) => (
            <tr key={label}>
              <th scope="row">{label} · {LAMBDA_LABELS[edge]}</th>
              <td>{edgeCell(sample.edges[edge], sample.edgePass[edge], sample.topLeft[edge])}</td>
              <td>{formatNumber(sample.barycentric[edge], 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>3 · Z-test at ({pixel.px}, {pixel.py}), fragments in draw order (smaller z is nearer):</p>
      <ul className="three-d-list">
        {probe.fragments.map(fragment => (
          <li key={fragment.index} className={fragment.owner === triangle.index ? 'pipeline-fragment-t' : undefined}>
            {triangleTitle(fragment.owner)} on {faceName(CUBE_TRIANGLES[fragment.owner].face)}: z = {formatNumber(fragment.z, 4)} ·{' '}
            {fragmentStatus(report, faces, fragment)}
          </li>
        ))}
        {!probe.fragments.length && <li>No triangle covers this pixel center.</li>}
      </ul>
      <p>{verdict}</p>
    </>
  )
}

function ownershipBadges(report: OwnershipReport | null): InspectorBadge[] {
  if (!report) return []
  if (report.status === 'hidden-corner') return [{ text: 'Hidden corner', tone: 'danger', title: 'All three incident faces are back faces' }]
  if (report.status === 'clipped' || !report.sample || !report.pixel || !report.triangle) return [{ text: 'Clipped', tone: 'danger' }]
  const { sample, pixel, triangle } = report
  return [
    { text: `Pixel (${pixel.px}, ${pixel.py})`, tone: 'orange' },
    { text: `T${triangle.index} · ${faceName(triangle.face)}`, tone: 'violet' },
    sample.covered ? { text: 'E0, E1, E2 ≥ 0', tone: 'success' } : { text: 'Outside T', tone: 'danger' },
    report.ownsPixel ? { text: 'z wins', tone: 'success' } : { text: 'z loses', tone: 'danger' },
  ]
}

function PipelineReadout({ state, view, faces }: { state: PipelineState; view: PipelineView; faces: readonly FaceVisibility[] }) {
  const trace = view.traces[view.vertex]
  const stage = PIPELINE_STAGES[view.step]
  const badges: InspectorBadge[] = [
    presetBadge(state),
    { text: `Step ${view.step} · ${stage.title}`, tone: 'accent' },
    { text: vertexLabel(view.vertex), tone: 'orange', title: 'Tracked vertex' },
  ]
  if (view.step === 7) badges.push(...ownershipBadges(view.ownership))
  else if (view.step >= 4) badges.push(clipBadge(trace))
  return (
    <ThreeDInspector label="Pipeline readout" badges={badges}>
      {view.step === 7 ? <OwnershipLines view={view} faces={faces} /> : <TraceLines view={view} trace={trace} />}
    </ThreeDInspector>
  )
}

function ParallelReadout({ state, view, tick }: { state: PipelineState; view: ParallelView; tick: number }) {
  const { progress } = view
  const total = vertexTransforms(state.cubes)
  const seq = parallelTicks(state.cubes, 'seq', state.batch)
  const batch = parallelTicks(state.cubes, 'batch', state.batch)
  const badges: InspectorBadge[] = [
    presetBadge(state),
    { text: `N = ${formatCount(state.cubes)} ${state.cubes === 1 ? 'cube' : 'cubes'}`, tone: 'accent' },
    { text: `8N = ${formatCount(total)} transforms / frame`, tone: 'orange' },
    { text: `${PARALLEL_EXEC_LABELS[state.exec]} · tick ${formatCount(tick)} / ${formatCount(progress.ticks)}`, tone: 'violet' },
    { text: `${formatCount(progress.processed)} / ${formatCount(total)} done`, tone: progress.complete ? 'success' : 'muted' },
  ]
  return (
    <ThreeDInspector label="Parallel vertices readout" badges={badges}>
      <p className="three-d-note" role="note">{PARALLEL_DISCLAIMER}</p>
      <table className="three-d-table">
        <caption className="visually-hidden">Ticks per frame for each execution mode</caption>
        <thead>
          <tr><th scope="col">Execution</th><th scope="col">Vertices / tick</th><th scope="col">Ticks / frame</th></tr>
        </thead>
        <tbody>
          <tr className={state.exec === 'seq' ? 'pipeline-row-active' : undefined}>
            <th scope="row">{PARALLEL_EXEC_LABELS.seq}</th><td>1</td><td>{formatCount(seq)}</td>
          </tr>
          <tr className={state.exec === 'batch' ? 'pipeline-row-active' : undefined}>
            <th scope="row">{PARALLEL_EXEC_LABELS.batch}</th><td>{state.batch}</td><td>{formatCount(batch)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        Identical final frame: both modes transform the same {formatCount(total)} vertices with the same P · V · M_i, so only the
        highlight order differs, never the geometry.
      </p>
      <table className="three-d-table pipeline-scale-table">
        <caption>Analytical Scale</caption>
        <thead>
          <tr><th scope="col">Cubes N</th><th scope="col">Vertex transforms / frame (8N)</th></tr>
        </thead>
        <tbody>
          {ANALYTICAL_SCALE.map(row => (
            <tr key={row.cubes}><th scope="row">{formatCount(row.cubes)}</th><td>{formatCount(row.vertices)}</td></tr>
          ))}
        </tbody>
      </table>
    </ThreeDInspector>
  )
}

/* ---------------------------------------------------------------- Page */

function StageStrip({ step, onSelect }: { step: number; onSelect: (step: number) => void }) {
  return (
    <div className="pipeline-strip" role="group" aria-label="Pipeline stages">
      {PIPELINE_STAGES.map(stage => (
        <button
          key={stage.step}
          type="button"
          className="button"
          aria-pressed={stage.step === step}
          title={stage.title}
          onClick={() => onSelect(stage.step)}
        >
          <span className="pipeline-strip-index">{stage.step}</span> {stage.short}
        </button>
      ))}
    </div>
  )
}

export function ThreeDPipelinePage() {
  const { search } = useLocation()
  const reducedMotion = useReducedMotion()
  const [initial] = useState(() => {
    const parsed = initialPipeline(search)
    return { ...parsed, ...createController(parsed.state, reducedMotion) }
  })
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState<PipelineState>(() => ({ ...initial.state, step: null }))
  const [controller, setController] = useState(initial.controller)
  const autoplayFor = useRef<StepPlaybackController | null>(initial.autoplay ? initial.controller : null)
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const { mode } = state
  const step = mode === 'pipeline' ? Math.min(LAST_PIPELINE_STEP, snapshot.step) : snapshot.step

  const { rotation: pose, scale, translation } = state
  const model = useMemo(() => composeSRT(pipelinePose({ rotation: pose, scale, translation })), [pose, scale, translation])
  const camera = useMemo(() => cameraMatrices(pipelineCamera(state.projection), FRAME_ASPECT), [state.projection])
  const traces = useMemo(() => VERTEX_INDICES.map(vertex => traceVertex(vertex, model, camera)), [model, camera])
  const inspecting = mode === 'pipeline' && step === LAST_PIPELINE_STEP
  const pixelX = state.pixel?.x ?? null
  const pixelY = state.pixel?.y ?? null
  const ownership = useMemo(() => {
    if (!inspecting) return null
    const requested = pixelX === null || pixelY === null ? null : { px: pixelX, py: pixelY }
    return inspectOwnership(state.vertex, model, camera, REFERENCE_VIEWPORT, requested)
  }, [inspecting, state.vertex, model, camera, pixelX, pixelY])
  const faces = useMemo(() => inspecting ? classifyFaces(model, camera) : [], [inspecting, model, camera])
  const view = useMemo<PipelineView>(
    () => ({ step: mode === 'pipeline' ? step : 0, vertex: state.vertex, projection: state.projection, model, camera, traces, ownership }),
    [mode, step, state.vertex, state.projection, model, camera, traces, ownership],
  )
  const parallelView = useMemo<ParallelView>(
    () => ({ cubes: state.cubes, progress: parallelProgress(state.cubes, state.exec, state.batch, mode === 'parallel' ? snapshot.step : 0) }),
    [state.cubes, state.exec, state.batch, mode, snapshot.step],
  )

  const latest = useRef({ state, controller, model, ownership })
  useEffect(() => {
    latest.current = { state, controller, model, ownership }
  }, [state, controller, model, ownership])

  useEffect(() => () => controller.pause(), [controller])
  // Runs after the transport's visibility effect, so StrictMode's simulated remount cannot leave autoplay paused.
  useEffect(() => {
    if (autoplayFor.current === controller) controller.play()
  }, [controller])

  const install = useCallback((setup: ControllerSetup) => {
    latest.current.controller.pause()
    autoplayFor.current = setup.autoplay ? setup.controller : null
    setController(setup.controller)
  }, [])

  const applyState = useCallback((next: PipelineState) => {
    setError('')
    const speed = latest.current.controller.getSnapshot().speed
    install(createController(next, reducedMotion, speed))
    setState({ ...next, step: null })
  }, [install, reducedMotion])

  const update = useCallback((next: PipelineState) => {
    setError('')
    const current = latest.current.state
    if (next.mode === 'parallel' && (next.exec !== current.exec || next.cubes !== current.cubes || next.batch !== current.batch)) {
      const previous = latest.current.controller.getSnapshot()
      const ticks = parallelTicks(next.cubes, next.exec, next.batch)
      const kept = previous.phase === 'completed' ? ticks : Math.min(ticks, Math.round((previous.step / Math.max(1, previous.maxStep)) * ticks))
      const setup = createController({ ...next, step: kept }, reducedMotion, previous.speed)
      install({ ...setup, autoplay: previous.phase === 'running' && kept < ticks })
    }
    const geometry = next.rotation !== current.rotation || next.scale !== current.scale || next.translation !== current.translation
      || next.projection !== current.projection || next.vertex !== current.vertex
    setState(geometry ? { ...next, step: null, pixel: null } : { ...next, step: null })
  }, [install, reducedMotion])

  const changeMode = useCallback((next: PipelineMode) => {
    const current = latest.current.state
    if (next === current.mode) return
    applyState({ ...current, mode: next, step: next === 'pipeline' ? 0 : null, pixel: null })
  }, [applyState])

  const rotation = useRotationDrag((wholeX, wholeY) => setState(current => ({
    ...current,
    pixel: null,
    rotation: { ...current.rotation, rx: wrapDegrees(current.rotation.rx + wholeX), ry: wrapDegrees(current.rotation.ry + wholeY) },
  })))

  const pickPixel = useCallback((pixel: Pixel) => setState(current => ({ ...current, pixel: clampPixel(pixel) })), [])
  const selectVertex = useCallback((vertex: VertexIndex) => setState(current => (
    current.vertex === vertex ? current : { ...current, vertex, pixel: null }
  )), [])

  const frameGestures = usePointerGestures({
    onDrag: rotation.drag,
    onDragEnd: rotation.end,
    onPick(pointer, renderer) {
      if (latest.current.controller.getSnapshot().step === LAST_PIPELINE_STEP) {
        const { px, py } = renderer.cssToPixel(pointer.x, pointer.y)
        pickPixel({ x: px, y: py })
        return
      }
      const vertex = renderer.pickVertex(latest.current.model, pointer.x, pointer.y)
      if (vertex !== null) selectVertex(vertex)
    },
  })
  const contextGestures = usePointerGestures({ onDrag: rotation.drag, onDragEnd: rotation.end })
  const loupeGestures = usePointerGestures({
    onPick(pointer, renderer) {
      const center = latest.current.ownership?.pixel
      if (!center) return
      pickPixel(loupeCellPixel({ x: center.px, y: center.py }, renderer.cssToPixel(pointer.x, pointer.y)))
    },
  })

  const selectStage = useCallback((target: number) => {
    controller.pause()
    controller.seek(target)
  }, [controller])

  const inspectedPixel = ownership?.pixel ? { x: ownership.pixel.px, y: ownership.pixel.py } : null
  const nudge = useCallback((dx: number, dy: number) => {
    if (inspectedPixel) pickPixel({ x: inspectedPixel.x + dx, y: inspectedPixel.y + dy })
  }, [inspectedPixel, pickPixel])

  const shareState: PipelineState = mode === 'pipeline'
    ? { ...state, step, pixel: step === LAST_PIPELINE_STEP ? state.pixel : null }
    : { ...state, pixel: null, step: snapshot.phase === 'paused' ? snapshot.step : snapshot.phase === 'completed' ? snapshot.maxStep : null }
  const presetId = activePreset(shareState)?.id ?? null
  const trace = traces[state.vertex]
  const suggested = ownership?.status === 'hidden-corner' ? ownership.suggestedVertex : null
  const caption = mode === 'parallel'
    ? 'Orange = vertices transformed this tick · green = finished corners of the current cube'
    : step === LAST_PIPELINE_STEP
      ? 'Click the Screen Frame or a loupe cell to inspect a pixel · drag to rotate'
      : 'Drag to rotate the cube · click a corner to trace it · the stage keeps its place while you edit'
  const parallelLabel = `Parallel Vertices: ${state.cubes} ${state.cubes === 1 ? 'cube' : 'cubes'} in ${PARALLEL_EXEC_LABELS[state.exec]} mode, `
    + `${formatCount(parallelView.progress.processed)} of ${formatCount(parallelView.progress.total)} vertex transforms done.`

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <ThreeDHeading workbench="pipeline" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          {mode === 'pipeline' && <StageStrip step={step} onSelect={selectStage} />}
          <ThreeDStage caption={caption}>
            {mode === 'pipeline'
              ? <PipelineViews view={view} frameGestures={frameGestures} contextGestures={contextGestures} loupeGestures={loupeGestures} />
              : <ParallelViews view={parallelView} label={parallelLabel} />}
          </ThreeDStage>
          {mode === 'pipeline'
            ? <PipelineReadout state={shareState} view={view} faces={faces} />
            : <ParallelReadout state={shareState} view={parallelView} tick={snapshot.step} />}
          <ThreeDTransport
            kind="steps"
            controller={controller}
            unit={mode === 'pipeline' ? 'Step' : 'Tick'}
            describe={mode === 'pipeline'
              ? value => PIPELINE_STAGES[Math.min(LAST_PIPELINE_STEP, value)].title
              : value => `${formatCount(parallelProgress(state.cubes, state.exec, state.batch, value).processed)} vertices`}
          />
          <div className="three-d-actions">
            <button type="button" className="button" onClick={() => applyState(defaultPipelineState(mode))}>Reset</button>
            {suggested !== null && (
              <button type="button" className="button" onClick={() => selectVertex(suggested)}>Jump to {vertexLabel(suggested)}</button>
            )}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {PIPELINE_MODE_LABELS[mode]}
            {mode === 'pipeline'
              ? ` · Step ${step} ${PIPELINE_STAGES[step].title} · ${vertexLabel(state.vertex)} ${trace.inside ? 'inside the frustum' : `clipped by ${trace.failing.join(' + ')}`} · rotation ${formatAngles([pose.rx, pose.ry, pose.rz])}`
              : ` · ${PARALLEL_EXEC_LABELS[state.exec]} · ${state.cubes} cubes · ${formatCount(vertexTransforms(state.cubes))} vertex transforms per frame`}
          </p>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <PipelineControls
            state={state}
            onChange={update}
            onMode={changeMode}
            pixel={mode === 'pipeline' && step === LAST_PIPELINE_STEP ? inspectedPixel : null}
            onNudge={nudge}
            presetId={presetId}
            onPreset={preset => applyState(preset.state)}
          />
          <ThreeDShareTools href={`${THREE_D_ROUTES.pipeline}${encodePipelineShare(shareState)}`} />
        </aside>
      </div>
      <ThreeDMathInsight hint={PIPELINE_INSIGHT_HINTS[mode]}>
        {() => mode === 'pipeline' ? <PipelineInsight view={view} /> : <ParallelInsight state={state} />}
      </ThreeDMathInsight>
    </section>
  )
}
