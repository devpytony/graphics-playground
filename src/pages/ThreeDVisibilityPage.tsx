import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { ThreeDHeading } from '../modules/graphics3d/components/ThreeDNav'
import { ThreeDInspector, type InspectorBadge } from '../modules/graphics3d/components/ThreeDInspector'
import { ThreeDMathInsight } from '../modules/graphics3d/components/ThreeDMathInsight'
import { ThreeDShareTools } from '../modules/graphics3d/components/ThreeDShareTools'
import { ThreeDStage, usePointerGestures, useRotationDrag } from '../modules/graphics3d/components/ThreeDStage'
import { ThreeDTransport } from '../modules/graphics3d/components/ThreeDTransport'
import { VISIBILITY_MODE_LABELS, VisibilityControls } from '../modules/graphics3d/components/VisibilityControls'
import { CullingInsight, DepthInsight, TriangleInsight, VISIBILITY_INSIGHT_HINTS } from '../modules/graphics3d/components/VisibilityInsight'
import { CullingViews, DepthViews, TriangleViews, type TriangleGridView } from '../modules/graphics3d/components/VisibilityStage'
import '../modules/graphics3d/components/threeD.css'
import { vertexLabel } from '../modules/graphics3d/engine/geometry'
import { sampleTriangle } from '../modules/graphics3d/engine/rasterizer'
import {
  VISIBILITY_FRAME, analyzeDepth, cullingReport, diagonalRelation, nextTie, probeDepth, scanIndex, scanPixel, triangleSplit,
  type CullingReport, type DepthAnalysis, type TriangleSplit,
} from '../modules/graphics3d/engine/visibility'
import { formatAngles, formatNumber, wrapDegrees } from '../modules/graphics3d/format'
import { defaultVisibilityState, triangleStepLimit, visibilityPresets, VISIBILITY_ROTATIONS, type ThreeDPreset } from '../modules/graphics3d/presets'
import { THREE_D_ROUTES, encodeVisibilityShare, parseVisibilityShare } from '../modules/graphics3d/sharing'
import type { TriangleGrid, VisibilityMode, VisibilityState } from '../modules/graphics3d/types'
import { StepPlaybackController, type StepPlaybackSnapshot } from '../modules/rasterization/playback/stepController'

type Pixel = { x: number; y: number }

/** Triangle samples per second at `1×`: a full 16 × 16 scan takes about 8.5 seconds. */
const TRIANGLE_STEPS_PER_SECOND = 30
const CULL_STATUS_TEXT = { kept: 'Kept', culled: 'Culled', drawn: 'Drawn' } as const
const CUBE_NAMES = ['Cube A', 'Cube B'] as const
const EDGE_LABELS = ['E0', 'E1', 'E2'] as const

function initialVisibility(search: string): { state: VisibilityState; error: string } {
  const shared = parseVisibilityShare(search)
  if (!shared.ok) return { state: defaultVisibilityState(), error: shared.error }
  return { state: shared.value, error: '' }
}

function createController(grid: TriangleGrid, step: number | null, speed = 1): StepPlaybackController {
  const controller = StepPlaybackController.withBrowserClock(triangleStepLimit(grid), TRIANGLE_STEPS_PER_SECOND, step ?? undefined)
  if (speed !== 1) controller.setSpeed(speed)
  return controller
}

function activePreset(state: VisibilityState): ThreeDPreset<VisibilityState> | null {
  const key = encodeVisibilityShare(state)
  return visibilityPresets.find(preset => encodeVisibilityShare(preset.state) === key) ?? null
}

function presetBadge(state: VisibilityState): InspectorBadge {
  return { text: activePreset(state)?.name ?? 'Custom', tone: 'accent' }
}

function clampPixel(pixel: Pixel, width: number, height: number): Pixel {
  return { x: Math.min(width - 1, Math.max(0, pixel.x)), y: Math.min(height - 1, Math.max(0, pixel.y)) }
}

/* ---------------------------------------------------------------- Readouts */

function CullingReadout({ state, report }: { state: VisibilityState; report: CullingReport }) {
  const kept = report.faces.filter(face => face.status === 'kept').length
  const rejected = report.faces.length - kept
  const saved = report.otherFragments - report.fragments
  return (
    <ThreeDInspector
      label="Back-face culling readout"
      badges={[
        presetBadge(state),
        { text: `Culling ${state.cull ? 'ON' : 'OFF'}`, tone: state.cull ? 'success' : 'orange' },
        { text: `${kept} kept`, tone: 'success', title: 'Front faces sent to the rasterizer' },
        { text: `${rejected} ${state.cull ? 'culled' : 'drawn (back)'}`, tone: state.cull ? 'danger' : 'orange' },
        { text: `${report.triangles} / 12 triangles`, tone: 'muted', title: 'Triangles handed to the rasterizer' },
        {
          text: `${report.fragments} fragments`,
          tone: 'muted',
          title: state.cull ? `${saved} fragments saved versus culling OFF` : `${-saved} more than with culling ON`,
        },
      ]}
    >
      <table className="three-d-table">
        <caption className="visually-hidden">Per-face back-face test</caption>
        <thead>
          <tr>
            <th scope="col">Face</th>
            <th scope="col" className="cull-facing">Facing</th>
            <th scope="col"><abbr title="Dot product of the world normal and the view vector E − C">n·(E−C)</abbr></th>
            <th scope="col"><abbr title="Doubled signed screen area of the face's first triangle (y down)">2A</abbr></th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {report.faces.map(face => (
            <tr key={face.face.id} className={`cull-${face.status}`}>
              <th scope="row">{face.face.name}</th>
              <td className="cull-facing">{face.front ? 'Front' : 'Back'}</td>
              <td>{formatNumber(face.dot, 3)}</td>
              <td>{face.screenArea2 === null ? 'n/a' : formatNumber(face.screenArea2, 0)}</td>
              <td className="three-d-status">{face.status === 'kept' ? '✓' : '✗'} {CULL_STATUS_TEXT[face.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        {state.cull
          ? `Culling saves ${saved} of ${report.otherFragments} fragments; the Solid Frame is pixel-identical because the Z-buffer hides back faces anyway.`
          : 'With culling OFF the back faces are rasterized too and only the Z-buffer hides them: same picture, more work.'}
      </p>
    </ThreeDInspector>
  )
}

function edgeCell(value: number, pass: boolean): string {
  const text = formatNumber(value, 2)
  if (value === 0) return `${text} ${pass ? '✓ top-left' : '✗ not top-left'}`
  return `${text} ${pass ? '✓' : '✗'}`
}

interface TriangleReadoutProps {
  state: VisibilityState
  split: TriangleSplit
  inspected: Pixel
  snapshot: StepPlaybackSnapshot
  picked: boolean
}

function TriangleReadout({ state, split, inspected, snapshot, picked }: TriangleReadoutProps) {
  const samples = split.triangles.map(({ a, b, c }) => sampleTriangle(a, b, c, inspected.x, inspected.y))
  const owner = split.owners[scanIndex(split.grid, inspected)]
  const relation = diagonalRelation(split, inspected)
  const complete = snapshot.phase === 'completed'
  const scanned = complete || scanIndex(split.grid, inspected) <= snapshot.step
  const ownerText = owner === 0 || owner === 1 ? `Inside T${owner}` : 'Outside both'
  const [a, b, c, d] = split.corners.map(corner => vertexLabel(corner.vertex))
  const triangleNames = [`${a}, ${b}, ${c}`, `${a}, ${c}, ${d}`]
  const badges: InspectorBadge[] = [
    presetBadge(state),
    { text: complete ? 'Complete' : `Step ${snapshot.step} / ${snapshot.maxStep}`, tone: 'muted', title: 'One step samples one pixel center in scan order' },
    { text: `Pixel (${inspected.x}, ${inspected.y})${picked ? ' · picked' : ''}`, tone: 'orange' },
    { text: `Center (${inspected.x + 0.5}, ${inspected.y + 0.5})`, tone: 'muted', title: 'Sample point (px + 0.5, py + 0.5), y down' },
    { text: ownerText, tone: owner === -1 ? 'muted' : owner === 0 ? 'accent' : 'success' },
  ]
  if (relation === 'tie') badges.push({ text: 'Diagonal tie', tone: 'violet', title: 'The pixel center lies exactly on the shared diagonal' })
  const tieText = relation === 'tie'
    ? `On the shared diagonal both triangles give E = 0; only T${split.diagonalOwner}'s directed diagonal is a top-left edge, so the pixel belongs to T${split.diagonalOwner} alone.`
    : relation === 'vertex'
      ? `This pixel center is a diagonal endpoint shared by both triangles; the top-left rule still assigns it to ${owner === -1 ? 'neither' : `T${owner}`} only.`
      : 'The center is strictly on one side of the diagonal, so at most one triangle can contain it.'
  return (
    <ThreeDInspector label="Triangle rasterization readout" badges={badges}>
      <table className="three-d-table edge-table">
        <caption className="visually-hidden">Edge functions at the pixel center</caption>
        <thead>
          <tr>
            <th scope="col">Edge</th>
            {samples.map((_, index) => <th key={index} scope="col" className={`edge-t${index}`}>T{index} ({triangleNames[index]})</th>)}
          </tr>
        </thead>
        <tbody>
          {EDGE_LABELS.map((label, edge) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {samples.map((sample, index) => <td key={index}>{edgeCell(sample.edges[edge], sample.edgePass[edge])}</td>)}
            </tr>
          ))}
          <tr className="edge-result">
            <th scope="row">Result</th>
            {samples.map((sample, index) => (
              <td key={index} className={sample.covered ? 'three-d-status edge-inside' : 'three-d-status'}>{sample.covered ? 'Inside' : 'Outside'}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <p>{tieText}{scanned ? '' : ' (not scanned yet)'}</p>
      <p className="muted">
        Coverage: T0 {split.counts[0]} px · T1 {split.counts[1]} px · {split.ties.length} diagonal ties · {split.gaps} gaps ·{' '}
        {split.overdraw} double-painted
      </p>
    </ThreeDInspector>
  )
}

function DepthReadout({ state, probe, analysis }: { state: VisibilityState; probe: Pixel | null; analysis: DepthAnalysis }) {
  const result = probe ? probeDepth(state.rotation, probe, state.zbuffer) : null
  const stored = result?.probe.fragments.find(fragment => fragment.index === result.probe.winner) ?? null
  const correct = !result || result.winner === result.nearest
  const badges: InspectorBadge[] = [
    presetBadge(state),
    { text: `Z-Buffer ${state.zbuffer ? 'ON' : 'OFF'}`, tone: state.zbuffer ? 'success' : 'danger' },
  ]
  if (result) {
    const [a, b] = result.cubes
    badges.push({ text: `Probe (${result.pixel.x}, ${result.pixel.y})`, tone: 'orange' })
    badges.push({
      text: `z_A ${a ? formatNumber(a.z, 4) : '—'} vs z_B ${b ? formatNumber(b.z, 4) : '—'}`,
      tone: 'muted',
      title: 'Nearest viewport depth of each cube at the probe (smaller is nearer)',
    })
    badges.push(correct ? { text: result.winner === -1 ? 'Background' : 'Nearest wins', tone: 'success' } : { text: 'Occlusion error', tone: 'danger' })
  }
  const cubeLine = (index: 0 | 1) => {
    const fragment = result?.cubes[index]
    if (!result || !fragment) return `${CUBE_NAMES[index]}: not covering this pixel`
    const z = `z = ${formatNumber(fragment.z, 4)}`
    if (result.winner === index) return `${CUBE_NAMES[index]}: ${z} · ${state.zbuffer ? 'Winner (nearest)' : 'Painted last'}`
    if (state.zbuffer) return `${CUBE_NAMES[index]}: ${z} · Rejected (farther)`
    return `${CUBE_NAMES[index]}: ${z} · Overwritten`
  }
  return (
    <ThreeDInspector label="Depth buffer readout" badges={badges}>
      {result ? (
        <ul className="three-d-list">
          <li>{cubeLine(0)}</li>
          <li>{cubeLine(1)}</li>
          <li>Stored Z[{result.pixel.x}, {result.pixel.y}] = {stored ? formatNumber(stored.z, 4) : '1 (cleared)'} · draw order A → B</li>
        </ul>
      ) : (
        <p>The cubes do not overlap in this pose; click either view to probe a pixel.</p>
      )}
      <p className="muted">
        {state.zbuffer
          ? `${analysis.overlap} overlap pixels resolved per pixel: A nearer at ${analysis.aNearer}, B nearer at ${analysis.bNearer}.`
          : `${analysis.errors} of ${analysis.overlap} overlap pixels are wrong: Cube B was drawn last and covers the nearer Cube A.`}
      </p>
    </ThreeDInspector>
  )
}

/* ---------------------------------------------------------------- Page */

interface Pick {
  pixel: Pixel
  /** A pick stays active until the playback publishes a new snapshot (Next, Play, Restart, …). */
  snapshot: StepPlaybackSnapshot
}

export function ThreeDVisibilityPage() {
  const { search } = useLocation()
  const [initial] = useState(() => {
    const parsed = initialVisibility(search)
    const { state } = parsed
    const controller = createController(state.grid, state.mode === 'triangle' ? state.step : null)
    const pick = state.mode === 'triangle' && state.pixel ? { pixel: state.pixel, snapshot: controller.getSnapshot() } : null
    return { ...parsed, controller, pick }
  })
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState<VisibilityState>(() => ({ ...initial.state, step: null, pixel: initial.state.mode === 'depth' ? initial.state.pixel : null }))
  const [controller, setController] = useState(initial.controller)
  const [pick, setPick] = useState<Pick | null>(initial.pick)
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const latest = useRef({ state, controller })
  const { mode } = state

  useEffect(() => {
    latest.current = { state, controller }
  }, [state, controller])

  useEffect(() => () => controller.pause(), [controller])

  const restartController = useCallback((grid: TriangleGrid, step: number | null) => {
    const current = latest.current.controller
    current.pause()
    setController(createController(grid, step, current.getSnapshot().speed))
    setPick(null)
  }, [])

  const update = useCallback((next: VisibilityState) => {
    setError('')
    if (next.grid !== latest.current.state.grid) restartController(next.grid, null)
    setState(next)
  }, [restartController])

  const applyState = useCallback((next: VisibilityState) => {
    setError('')
    restartController(next.grid, next.mode === 'triangle' ? next.step : null)
    setState({ ...next, step: null, pixel: next.mode === 'depth' ? next.pixel : null })
  }, [restartController])

  const changeMode = useCallback((next: VisibilityMode) => {
    if (next === latest.current.state.mode) return
    setError('')
    restartController(latest.current.state.grid, null)
    setState(current => ({ ...current, mode: next, rotation: VISIBILITY_ROTATIONS[next], pixel: null, step: null }))
  }, [restartController])

  const rotation = useRotationDrag((wholeX, wholeY) => setState(current => ({
    ...current,
    rotation: { ...current.rotation, rx: wrapDegrees(current.rotation.rx + wholeX), ry: wrapDegrees(current.rotation.ry + wholeY) },
  })))

  const report = useMemo(() => cullingReport(state.rotation, state.cull), [state.rotation, state.cull])
  const split = useMemo(() => triangleSplit(state.rotation, state.grid), [state.rotation, state.grid])
  const analysis = useMemo(() => analyzeDepth(state.rotation), [state.rotation])

  const completed = snapshot.phase === 'completed'
  const activePick = pick && pick.snapshot === snapshot ? pick.pixel : null
  const fallbackPixel = split.ties.length ? scanPixel(split.grid, split.ties[0]) : { x: split.grid >> 1, y: split.grid >> 1 }
  const inspectedPixel = activePick ?? (completed ? fallbackPixel : scanPixel(split.grid, snapshot.step))
  const inspected = useMemo(() => inspectedPixel, [inspectedPixel.x, inspectedPixel.y]) // stable identity for the grid paint
  const gridView = useMemo<TriangleGridView>(() => ({
    split,
    processed: completed ? triangleStepLimit(split.grid) : snapshot.step + 1,
    cursor: completed ? null : snapshot.step,
    inspected,
  }), [split, completed, snapshot.step, inspected])
  const depthProbe = state.pixel ?? analysis.probe

  const pickTriangle = useCallback((pixel: Pixel) => {
    const { controller: current } = latest.current
    current.pause()
    setPick({ pixel, snapshot: current.getSnapshot() })
  }, [])
  const pickDepth = useCallback((pixel: Pixel) => setState(current => ({ ...current, pixel })), [])

  const dragGestures = usePointerGestures({ onDrag: rotation.drag, onDragEnd: rotation.end })
  const gridGestures = usePointerGestures({
    onPick(pointer, renderer) {
      const { px, py } = renderer.cssToPixel(pointer.x, pointer.y)
      pickTriangle({ x: px, y: py })
    },
  })
  const depthGestures = usePointerGestures({
    onDrag: rotation.drag,
    onDragEnd: rotation.end,
    onPick(pointer, renderer) {
      const { px, py } = renderer.cssToPixel(pointer.x, pointer.y)
      pickDepth({ x: px, y: py })
    },
  })

  const nudge = useCallback((dx: number, dy: number) => {
    if (mode === 'triangle') pickTriangle(clampPixel({ x: inspected.x + dx, y: inspected.y + dy }, split.grid, split.grid))
    else if (mode === 'depth') {
      const base = depthProbe ?? { x: VISIBILITY_FRAME.width >> 1, y: VISIBILITY_FRAME.height >> 1 }
      pickDepth(clampPixel({ x: base.x + dx, y: base.y + dy }, VISIBILITY_FRAME.width, VISIBILITY_FRAME.height))
    }
  }, [mode, inspected.x, inspected.y, split.grid, depthProbe, pickTriangle, pickDepth])

  const jumpToDiagonal = useCallback(() => {
    const target = nextTie(split, completed ? -1 : snapshot.step)
    if (target === null) return
    controller.pause()
    controller.seek(target)
    setPick(null)
  }, [split, completed, snapshot.step, controller])

  const shareState: VisibilityState = mode === 'triangle'
    ? { ...state, step: snapshot.phase === 'paused' ? snapshot.step : null, pixel: activePick }
    : { ...state, step: null, pixel: mode === 'depth' ? state.pixel : null }
  const presetId = activePreset(shareState)?.id ?? null
  const { rotation: angles } = state
  const caption = mode === 'culling'
    ? 'Drag to rotate the cube · solid ✓ = kept front face · dashed ✗ = back face'
    : mode === 'triangle'
      ? 'Click a cell to inspect its edge functions · drag the Source Face to rotate'
      : 'Click to probe a pixel · drag to rotate both cubes'

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <ThreeDHeading workbench="visibility" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <ThreeDStage caption={caption}>
            {mode === 'culling' && <CullingViews state={state} report={report} gestures={dragGestures} />}
            {mode === 'triangle' && (
              <TriangleViews state={state} view={gridView} sourceGestures={dragGestures} gridGestures={gridGestures} />
            )}
            {mode === 'depth' && <DepthViews state={state} probe={depthProbe} gestures={depthGestures} />}
          </ThreeDStage>
          {mode === 'culling' && <CullingReadout state={shareState} report={report} />}
          {mode === 'triangle' && (
            <TriangleReadout state={shareState} split={split} inspected={inspected} snapshot={snapshot} picked={activePick !== null} />
          )}
          {mode === 'depth' && <DepthReadout state={shareState} probe={depthProbe} analysis={analysis} />}
          {mode === 'triangle' && (
            <ThreeDTransport
              kind="steps"
              controller={controller}
              unit="Step"
              describe={step => {
                if (step >= triangleStepLimit(split.grid)) return 'all pixels'
                const pixel = scanPixel(split.grid, step)
                return `pixel (${pixel.x}, ${pixel.y})`
              }}
            />
          )}
          <div className="three-d-actions">
            <button type="button" className="button" onClick={() => applyState(defaultVisibilityState(mode))}>Reset</button>
            {mode === 'culling' && (
              <button type="button" className="button" onClick={() => update({ ...state, cull: !state.cull })}>
                Toggle Culling {state.cull ? 'OFF' : 'ON'}
              </button>
            )}
            {mode === 'triangle' && (
              <button type="button" className="button" disabled={!split.ties.length} onClick={jumpToDiagonal}>
                Jump to shared diagonal
              </button>
            )}
            {mode === 'depth' && (
              <button type="button" className="button" onClick={() => update({ ...state, zbuffer: !state.zbuffer })}>
                Toggle Z-Buffer {state.zbuffer ? 'OFF' : 'ON'}
              </button>
            )}
          </div>
          <p className="visually-hidden" aria-live="polite">
            {VISIBILITY_MODE_LABELS[mode]} · {mode === 'depth' ? 'scene' : 'cube'} rotation {formatAngles([angles.rx, angles.ry, angles.rz])}
            {mode === 'culling' && ` · culling ${state.cull ? 'ON' : 'OFF'}`}
            {mode === 'depth' && ` · Z-buffer ${state.zbuffer ? 'ON' : 'OFF'}`}
          </p>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <VisibilityControls
            state={state}
            onChange={update}
            onMode={changeMode}
            pixel={mode === 'triangle' ? inspected : mode === 'depth' ? depthProbe : null}
            onNudge={nudge}
            presetId={presetId}
            onPreset={preset => applyState(preset.state)}
          />
          <ThreeDShareTools href={`${THREE_D_ROUTES.visibility}${encodeVisibilityShare(shareState)}`} />
        </aside>
      </div>
      <ThreeDMathInsight hint={VISIBILITY_INSIGHT_HINTS[mode]}>
        {() => mode === 'culling'
          ? <CullingInsight state={state} />
          : mode === 'triangle'
            ? <TriangleInsight split={split} pixel={inspected} />
            : <DepthInsight state={state} probe={depthProbe} />}
      </ThreeDMathInsight>
    </section>
  )
}
