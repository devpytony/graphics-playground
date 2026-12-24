import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useReducedMotion } from '../components/useCurveAnimation'
import { fillCubeLayer, highlightVertex, strokeCubeOverlay } from '../modules/graphics3d/components/cubeDrawing'
import { ThreeDHeading } from '../modules/graphics3d/components/ThreeDNav'
import { ThreeDInspector, type InspectorBadge } from '../modules/graphics3d/components/ThreeDInspector'
import { ThreeDMathInsight } from '../modules/graphics3d/components/ThreeDMathInsight'
import { ThreeDPreviewCanvas, type ThreeDPaintFrame } from '../modules/graphics3d/components/ThreeDPreviewCanvas'
import { ThreeDShareTools } from '../modules/graphics3d/components/ThreeDShareTools'
import { ThreeDStage, usePointerGestures } from '../modules/graphics3d/components/ThreeDStage'
import { ThreeDTransport } from '../modules/graphics3d/components/ThreeDTransport'
import { TransformsControls } from '../modules/graphics3d/components/TransformsControls'
import { OrderInsight, SingleCubeInsight, TRANSFORMS_INSIGHT_HINTS } from '../modules/graphics3d/components/TransformsInsight'
import { useAnimationClock, useClockReadout } from '../modules/graphics3d/components/useAnimationClock'
import '../modules/graphics3d/components/threeD.css'
import { CUBE_VERTICES, vertexLabel } from '../modules/graphics3d/engine/geometry'
import { drawCssMarker } from '../modules/graphics3d/engine/renderer'
import { THREE_D_COLORS, THREE_D_RGB } from '../modules/graphics3d/engine/colors'
import {
  IDENTITY_POSE, ORDER_LABELS, ORDER_PERIOD_SECONDS, orderCamera, orderCenterPath, orderCube, orderSweepAngle, otherOrder,
  transformsCamera, vertexTrail, worldPoint, type OrderCube,
} from '../modules/graphics3d/engine/transforms'
import { formatAngles, formatNumber, formatTuple, wrapDegrees } from '../modules/graphics3d/format'
import { composeSRT } from '../modules/graphics3d/math/mat4'
import { initialPlayback, type AnimationClockController } from '../modules/graphics3d/playback/animationClock'
import { DEFAULT_TRANSFORMS, ORDER_STILL_TIME, RENDER_MODE_LABELS, transformsPresets, type ThreeDPreset } from '../modules/graphics3d/presets'
import {
  THREE_D_ROUTES, cameraHandoffHref, encodeTransformsShare, parseTransformsShare, pipelineHandoffHref, quantizeTime,
} from '../modules/graphics3d/sharing'
import type { TransformOrder, TransformsMode, TransformsState, Vec3 } from '../modules/graphics3d/types'

/** Degrees per CSS pixel of canvas drag. */
const DRAG_DEGREES_PER_PX = 0.5
const AUTO_ROTATE_DEGREES_PER_SECOND = 36
const IDENTITY_MODEL = composeSRT(IDENTITY_POSE)
const ORDER_PRESET: TransformsState = transformsPresets.find(preset => preset.state.mode === 'order')?.state ?? { ...DEFAULT_TRANSFORMS, mode: 'order' }
const TOPOLOGY = '8 vertices · 12 edges · 6 faces (12 triangles)'

function initialTransforms(search: string): { state: TransformsState; error: string } {
  const shared = parseTransformsShare(search)
  if (!shared.ok) return { state: DEFAULT_TRANSFORMS, error: shared.error }
  return { state: shared.value, error: '' }
}

function shareKey(state: TransformsState): string {
  return encodeTransformsShare({ ...state, t: null })
}

function activePreset(state: TransformsState): ThreeDPreset<TransformsState> | null {
  const key = shareKey(state)
  return transformsPresets.find(preset => shareKey(preset.state) === key) ?? null
}

/** Starts the `Order Matters` sweep from `t = 0`, or freezes the curated frame when motion is reduced. */
function startOrderClock(clock: AnimationClockController, reducedMotion: boolean) {
  const start = initialPlayback({ sharedTime: null, reducedMotion, stillTime: ORDER_STILL_TIME })
  clock.pause()
  clock.seek(start.time)
  if (start.playing) clock.play()
}

function poseBadges(state: TransformsState): InspectorBadge[] {
  const { pose } = state
  const badges: InspectorBadge[] = [{ text: `R = ${formatAngles([pose.rx, pose.ry, pose.rz])}`, tone: 'orange', title: 'Rotation angles X, Y, Z' }]
  if (pose.sx !== 1 || pose.sy !== 1 || pose.sz !== 1) badges.push({ text: `S = ${formatTuple([pose.sx, pose.sy, pose.sz])}`, tone: 'violet', title: 'Scale' })
  if (pose.tx !== 0 || pose.ty !== 0 || pose.tz !== 0) badges.push({ text: `T = ${formatTuple([pose.tx, pose.ty, pose.tz])}`, tone: 'success', title: 'Translation' })
  return badges
}

function paintSingle(frame: ThreeDPaintFrame, state: TransformsState) {
  const { renderer, context } = frame
  const model = composeSRT(state.pose)
  renderer.setCamera(transformsCamera(state.projection, renderer.aspect))
  renderer.beginFrame(THREE_D_RGB.canvas)
  fillCubeLayer(renderer, model, state.render)
  renderer.present(context)
  if (state.ghost) {
    renderer.strokeOccludedCube(context, IDENTITY_MODEL,
      { color: THREE_D_COLORS.muted, width: 1.3, dash: [5, 4], alpha: 0.85 },
      { color: THREE_D_COLORS.muted, width: 1, dash: [2, 5], alpha: 0.35 })
  }
  if (state.axes) renderer.strokeOccludedAxes(context, 2.2)
  const vertices = state.render === 'vertices'
  strokeCubeOverlay(renderer, context, model, { render: state.render, diagonals: state.diagonals, highlight: vertices ? state.vertex : null })
  if (state.vertex === null) return
  if (state.trail) {
    const trail = vertexTrail(state.pose, state.vertex)
    renderer.strokeOccludedPolyline(context, trail,
      { color: THREE_D_COLORS.orange, width: 2.5 }, { color: THREE_D_COLORS.orange, width: 1.5, dash: [4, 4], alpha: 0.5 })
    const start = renderer.projectPoint(trail[0])
    if (start) drawCssMarker(context, start.x, start.y, { radius: 4, fill: THREE_D_COLORS.canvas, stroke: THREE_D_COLORS.orange, width: 2 })
  }
  if (!vertices) highlightVertex(renderer, context, model, state.vertex)
}

function axisDirection(state: TransformsState): Vec3 {
  return state.axis === 'x' ? [1, 0, 0] : state.axis === 'y' ? [0, 1, 0] : [0, 0, 1]
}

function paintOrder(frame: ThreeDPaintFrame, state: TransformsState, order: TransformOrder, t: number) {
  const { renderer, context } = frame
  const theta = orderSweepAngle(state.angle, t)
  const cube = orderCube(order, state.axis, theta, state.offset)
  renderer.setCamera(orderCamera(state.projection, renderer.aspect, state.axis))
  renderer.beginFrame(THREE_D_RGB.canvas)
  fillCubeLayer(renderer, cube.model, state.render)
  renderer.present(context)

  const origin: Vec3 = [0, 0, 0]
  const pivot = order === 'rt' ? cube.center : origin
  const [ax, ay, az] = axisDirection(state)
  const reach = 2.2
  renderer.strokeOccludedPolyline(context,
    [[pivot[0] - ax * reach, pivot[1] - ay * reach, pivot[2] - az * reach], [pivot[0] + ax * reach, pivot[1] + ay * reach, pivot[2] + az * reach]],
    { color: THREE_D_COLORS.accent, width: 1.5, dash: [6, 5] }, { color: THREE_D_COLORS.accent, width: 1, dash: [2, 5], alpha: 0.4 })
  if (order === 'tr') {
    renderer.strokeOccludedPolyline(context, orderCenterPath('tr', state.axis, state.offset, 0, 360, 96),
      { color: THREE_D_COLORS.muted, width: 1.3, dash: [5, 5] }, { color: THREE_D_COLORS.muted, width: 1, dash: [2, 6], alpha: 0.4 })
    if (theta > 0.01) {
      renderer.strokeOccludedPolyline(context, orderCenterPath('tr', state.axis, state.offset, 0, theta, 48),
        { color: THREE_D_COLORS.orange, width: 2.5 }, { color: THREE_D_COLORS.orange, width: 1.5, dash: [4, 4], alpha: 0.5 })
    }
  }
  renderer.strokeOccludedPolyline(context, [origin, cube.center], { color: THREE_D_COLORS.muted, width: 1.2 })
  strokeCubeOverlay(renderer, context, cube.model, { render: state.render, diagonals: state.diagonals, labels: 'none' })

  const o = renderer.projectPoint(origin)
  if (o) {
    const hidden = renderer.occluded(o)
    drawCssMarker(context, o.x, o.y, hidden
      ? { radius: 4.5, fill: null, stroke: THREE_D_COLORS.muted, shape: 'diamond' }
      : { radius: 4.5, fill: THREE_D_COLORS.text, stroke: THREE_D_COLORS.background, shape: 'diamond' })
    renderer.fillCssLabel(context, o.x - 8, o.y + 12, 'O', { color: THREE_D_COLORS.text, align: 'right', background: 'rgba(12, 18, 26, 0.72)' })
  }
  const c = renderer.projectPoint(cube.center)
  if (c) {
    drawCssMarker(context, c.x, c.y, { radius: 5.5, fill: THREE_D_COLORS.orange, stroke: THREE_D_COLORS.background, width: 1.5 })
    renderer.fillCssLabel(context, c.x + 9, c.y - 11, 'c', { color: THREE_D_COLORS.orange, background: 'rgba(12, 18, 26, 0.72)' })
  }
}

interface ClockProps {
  state: TransformsState
  clock: AnimationClockController
}

function OrderViewport({ state, order, clock }: ClockProps & { order: TransformOrder }) {
  const label = ORDER_LABELS[order]
  const paint = useCallback(
    (frame: ThreeDPaintFrame) => paintOrder(frame, state, order, clock.getSnapshot().t),
    [state, order, clock],
  )
  return (
    <div className="three-d-viewport">
      <ThreeDPreviewCanvas label={`${label.name} cube, ${label.formula}`} paint={paint} ticker={clock} />
      <p className="three-d-viewport-label" aria-hidden="true"><strong>{label.name}</strong> <span>{label.formula}</span></p>
    </div>
  )
}

function OrderReadout({ side, cube }: { side: string; cube: OrderCube }) {
  return (
    <p>
      <strong>{side} · {ORDER_LABELS[cube.order].name}</strong> · center c = {formatTuple(cube.center)} · |c| = {formatNumber(Math.hypot(...cube.center))}
      {cube.order === 'rt' ? ' · fixed at d' : ' · orbits the origin'}
    </p>
  )
}

function OrderInspector({ state, clock }: ClockProps) {
  const { running, t } = useClockReadout(clock)
  const theta = orderSweepAngle(state.angle, t)
  return (
    <ThreeDInspector
      badges={[
        { text: 'Order Matters', tone: 'accent' },
        { text: `θ = ${formatNumber(theta, 1)}° of ${state.angle}°`, tone: 'orange', title: 'Current sweep angle' },
        { text: `Axis ${state.axis.toUpperCase()} · |d| = ${formatNumber(state.offset)}`, tone: 'muted' },
        { text: running ? 'Synchronized · playing' : `Paused at t = ${formatNumber(t)} s`, tone: running ? 'success' : 'muted' },
      ]}
    >
      <OrderReadout side="Left" cube={orderCube(state.order, state.axis, theta, state.offset)} />
      <OrderReadout side="Right" cube={orderCube(otherOrder(state.order), state.axis, theta, state.offset)} />
    </ThreeDInspector>
  )
}

function OrderShareTools({ state, clock }: ClockProps) {
  const paused = useSyncExternalStore(clock.subscribe, () => {
    const snapshot = clock.getSnapshot()
    return snapshot.phase === 'running' ? -1 : quantizeTime(snapshot.t)
  })
  return <ThreeDShareTools href={`${THREE_D_ROUTES.transforms}${encodeTransformsShare({ ...state, t: paused < 0 ? null : paused })}`} />
}

function OrderInsightPanel({ state, clock }: ClockProps) {
  const { running, t } = useClockReadout(clock)
  return <OrderInsight state={state} theta={running ? state.angle : orderSweepAngle(state.angle, t)} />
}

function SingleInspector({ state }: { state: TransformsState }) {
  const preset = activePreset(state)
  const { vertex } = state
  return (
    <ThreeDInspector
      badges={[
        { text: preset?.name ?? 'Custom', tone: 'accent' },
        { text: TOPOLOGY, tone: 'muted' },
        ...poseBadges(state),
        { text: RENDER_MODE_LABELS[state.render], tone: 'muted', title: 'Render mode' },
      ]}
    >
      {vertex !== null && (
        <p>
          <strong>{vertexLabel(vertex)}</strong> p_local = {formatTuple(CUBE_VERTICES[vertex], 0)} → p_world = M · p_local
          = {formatTuple(worldPoint(composeSRT(state.pose), CUBE_VERTICES[vertex]))}
        </p>
      )}
      <p className="muted three-d-inspector-note">
        {preset?.focus ?? 'Custom state: every render mode, the inspector, and the share link keep exactly this pose.'}
      </p>
    </ThreeDInspector>
  )
}

export function ThreeDTransformsPage() {
  const { search } = useLocation()
  const reducedMotion = useReducedMotion()
  const [initial] = useState(() => initialTransforms(search))
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState<TransformsState>(() => ({ ...initial.state, t: null }))
  const [autoRotate, setAutoRotate] = useState(false)
  const clock = useAnimationClock({
    ...(initial.state.mode === 'order'
      ? initialPlayback({ sharedTime: initial.state.t, reducedMotion, stillTime: ORDER_STILL_TIME })
      : { time: 0, playing: false }),
    period: ORDER_PERIOD_SECONDS,
  })
  const latest = useRef(state)
  const dragCarry = useRef({ x: 0, y: 0 })
  const single = state.mode === 'single'

  useEffect(() => {
    latest.current = state
  }, [state])

  useEffect(() => {
    if (!autoRotate) return
    let frame: number | null = null
    let last: number | null = null
    let carry = 0
    const tick = (now: number) => {
      if (last !== null) carry += Math.min(0.25, (now - last) / 1000) * AUTO_ROTATE_DEGREES_PER_SECOND
      last = now
      const whole = Math.trunc(carry)
      if (whole) {
        carry -= whole
        setState(current => ({ ...current, pose: { ...current.pose, ry: wrapDegrees(current.pose.ry + whole) } }))
      }
      frame = requestAnimationFrame(tick)
    }
    const stop = () => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
      last = null
    }
    const syncVisibility = () => {
      if (document.hidden) stop()
      else frame ??= requestAnimationFrame(tick)
    }
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility)
      stop()
    }
  }, [autoRotate])

  const changeMode = useCallback((mode: TransformsMode) => {
    if (mode === latest.current.mode) return
    setAutoRotate(false)
    setState(current => ({ ...current, mode }))
    if (mode === 'order') startOrderClock(clock, reducedMotion)
    else clock.pause()
  }, [clock, reducedMotion])

  const applyState = useCallback((next: TransformsState) => {
    setAutoRotate(false)
    setError('')
    setState({ ...next, t: null })
    if (next.mode === 'order') startOrderClock(clock, reducedMotion)
    else clock.pause()
  }, [clock, reducedMotion])

  const gestures = usePointerGestures({
    onDrag(dx, dy) {
      setAutoRotate(false)
      const carry = dragCarry.current
      carry.x += dy * DRAG_DEGREES_PER_PX
      carry.y += dx * DRAG_DEGREES_PER_PX
      const wholeX = Math.trunc(carry.x)
      const wholeY = Math.trunc(carry.y)
      if (!wholeX && !wholeY) return
      carry.x -= wholeX
      carry.y -= wholeY
      setState(current => ({
        ...current,
        pose: { ...current.pose, rx: wrapDegrees(current.pose.rx + wholeX), ry: wrapDegrees(current.pose.ry + wholeY) },
      }))
    },
    onDragEnd() {
      dragCarry.current = { x: 0, y: 0 }
    },
    onPick(pointer, renderer) {
      const vertex = renderer.pickVertex(composeSRT(latest.current.pose), pointer.x, pointer.y)
      if (vertex !== null) setState(current => ({ ...current, vertex }))
    },
  })

  const paint = useCallback((frame: ThreeDPaintFrame) => paintSingle(frame, state), [state])
  const { pose } = state

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <ThreeDHeading workbench="transforms" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          {single ? (
            <ThreeDStage caption="Drag canvas to rotate · synced with X / Y / Z sliders · click a vertex to inspect it">
              <ThreeDPreviewCanvas
                label={`Cube rendered as ${RENDER_MODE_LABELS[state.render]} at R = ${formatAngles([pose.rx, pose.ry, pose.rz])}`}
                paint={paint}
                onPointer={gestures}
              />
            </ThreeDStage>
          ) : (
            <ThreeDStage caption="Both cubes share one clock and the same rotation R(θ) · Swap Order exchanges the sequences">
              <div className="three-d-split">
                <OrderViewport state={state} order={state.order} clock={clock} />
                <OrderViewport state={state} order={otherOrder(state.order)} clock={clock} />
              </div>
            </ThreeDStage>
          )}
          {single ? <SingleInspector state={state} /> : <OrderInspector state={state} clock={clock} />}
          {!single && <ThreeDTransport kind="clock" controller={clock} scrubMax={ORDER_PERIOD_SECONDS} />}
          <div className="three-d-actions">
            <button type="button" className="button" onClick={() => applyState(single ? DEFAULT_TRANSFORMS : ORDER_PRESET)}>Reset</button>
            {single ? (
              <>
                <button type="button" className="button" aria-pressed={autoRotate} onClick={() => setAutoRotate(value => !value)}>
                  Auto-rotate: {autoRotate ? 'On' : 'Off'}
                </button>
                <Link className="button three-d-handoff" to={cameraHandoffHref(state)}>Inspect in Camera →</Link>
                <Link className="button three-d-handoff" to={pipelineHandoffHref(state)}>Trace {vertexLabel(state.vertex ?? 6)} in Pipeline →</Link>
              </>
            ) : (
              <button type="button" className="button" onClick={() => setState(current => ({ ...current, order: otherOrder(current.order) }))}>
                Swap Order
              </button>
            )}
          </div>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <TransformsControls
            state={state}
            onChange={next => {
              setError('')
              if (next.pose.rx !== pose.rx || next.pose.ry !== pose.ry || next.pose.rz !== pose.rz) setAutoRotate(false)
              setState(next)
            }}
            onMode={changeMode}
            presetId={activePreset(state)?.id ?? null}
            onPreset={preset => applyState(preset.state)}
          />
          {single
            ? <ThreeDShareTools href={`${THREE_D_ROUTES.transforms}${encodeTransformsShare(state)}`} />
            : <OrderShareTools state={state} clock={clock} />}
        </aside>
      </div>
      <ThreeDMathInsight hint={TRANSFORMS_INSIGHT_HINTS[state.mode]}>
        {() => single ? <SingleCubeInsight state={state} /> : <OrderInsightPanel state={state} clock={clock} />}
      </ThreeDMathInsight>
    </section>
  )
}
