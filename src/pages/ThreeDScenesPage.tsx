import { useCallback, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { useReducedMotion } from '../components/useCurveAnimation'
import { paintComposition } from '../modules/graphics3d/components/compositionPaint'
import { ScenesControls, sceneCameraLabel, sceneView } from '../modules/graphics3d/components/ScenesControls'
import { SCENES_INSIGHT_HINTS, ScenesInsight } from '../modules/graphics3d/components/ScenesInsight'
import { ThreeDHeading } from '../modules/graphics3d/components/ThreeDNav'
import { ThreeDInspector, type InspectorBadge } from '../modules/graphics3d/components/ThreeDInspector'
import { ThreeDMathInsight } from '../modules/graphics3d/components/ThreeDMathInsight'
import { ThreeDPreviewCanvas, type ThreeDPaintFrame } from '../modules/graphics3d/components/ThreeDPreviewCanvas'
import { ThreeDShareTools } from '../modules/graphics3d/components/ThreeDShareTools'
import { ThreeDStage, usePointerGestures, useRotationDrag } from '../modules/graphics3d/components/ThreeDStage'
import { ThreeDTransport } from '../modules/graphics3d/components/ThreeDTransport'
import { useAnimationClock, useClockReadout } from '../modules/graphics3d/components/useAnimationClock'
import '../modules/graphics3d/components/threeD.css'
import { formatNumber, wrapDegrees } from '../modules/graphics3d/format'
import { initialPlayback, type AnimationClockController } from '../modules/graphics3d/playback/animationClock'
import {
  CURATED_SCENE_TIME, PROJECTION_LABELS, RENDER_MODE_LABELS, defaultScenesState, sceneLookLimits, scenesPresets, type NumericLimit,
  type ThreeDPreset,
} from '../modules/graphics3d/presets'
import {
  EXPLODED_SPIN, SCENE_LABELS, TRACKED_PIECE, TUNNEL_RATE, explodeAt, pieceCenter, resolveWaveGrid,
} from '../modules/graphics3d/scenes/compositions'
import { CUBE_PITCH_RATIO, WAVE_PALETTE_LABELS, WAVE_PATTERN_LABELS, waveFloor, wavePitch } from '../modules/graphics3d/scenes/cubeWave'
import { formatCount } from '../modules/graphics3d/scenes/parallelSim'
import { THREE_D_ROUTES, encodeScenesShare, parseScenesShare, quantizeTime } from '../modules/graphics3d/sharing'
import type { SceneId, ScenesState, WaveGrid } from '../modules/graphics3d/types'

function initialScenes(search: string): { state: ScenesState; error: string } {
  const shared = parseScenesShare(search)
  if (!shared.ok) return { state: defaultScenesState(), error: shared.error }
  return { state: shared.value, error: '' }
}

/** Presets are matched on the composition itself; playback speed and the paused instant do not change the scene. */
function shareKey(state: ScenesState): string {
  return encodeScenesShare({ ...state, speed: 1, t: null })
}

function activePreset(state: ScenesState): ThreeDPreset<ScenesState> | null {
  const key = shareKey(state)
  return scenesPresets.find(preset => shareKey(preset.state) === key) ?? null
}

/** Restarts a composition from `t = 0`, or freezes its curated frame when motion is reduced. */
function startSceneClock(clock: AnimationClockController, reducedMotion: boolean, scene: SceneId) {
  const start = initialPlayback({ sharedTime: null, reducedMotion, stillTime: CURATED_SCENE_TIME[scene] })
  clock.pause()
  clock.seek(start.time)
  if (start.playing) clock.play()
}

function subscribeResize(listener: () => void) {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

function useViewportWidth(): number {
  return useSyncExternalStore(subscribeResize, () => window.innerWidth)
}

function clampTo(value: number, limit: NumericLimit): number {
  return Math.min(limit.max, Math.max(limit.min, value))
}

function cubeCount(state: ScenesState, grid: WaveGrid): number {
  switch (state.scene) {
    case 'wave':
      return grid * grid
    case 'tunnel':
      return state.count
    case 'helix':
      return state.count * 3
    case 'exploded':
      return 27
  }
}

/** Stage title detail, e.g. `Radial Wave · 32 × 32 (1,024 cubes)`. */
function sceneDetail(state: ScenesState, grid: WaveGrid): string {
  switch (state.scene) {
    case 'wave':
      return `${WAVE_PATTERN_LABELS[state.pattern]} · ${grid} × ${grid} (${formatCount(grid * grid)} cubes)`
    case 'tunnel':
      return `${state.count} concentric wireframe cubes`
    case 'helix':
      return `${state.count} pairs · ${state.count * 2} strand cubes + ${state.count} connectors`
    case 'exploded':
      return '3 × 3 × 3 = 27 pieces'
  }
}

function viewLabel(state: ScenesState): string {
  const { yaw, pitch } = sceneView(state)
  if (state.scene === 'tunnel') return state.yaw === null ? 'Looking straight ahead' : `Look ${yaw}°, ${pitch}°`
  if (state.yaw !== null || !state.camera) return `Orbit ${yaw}°, ${pitch}°`
  return sceneCameraLabel(state.scene, state.camera)
}

function renderLabel(state: ScenesState): string {
  return state.scene === 'tunnel' ? 'See-through wireframe' : RENDER_MODE_LABELS[state.render]
}

interface ClockProps {
  state: ScenesState
  grid: WaveGrid
  clock: AnimationClockController
}

function SceneLines({ state, grid, t }: { state: ScenesState; grid: WaveGrid; t: number }) {
  switch (state.scene) {
    case 'wave': {
      const pitch = wavePitch(grid)
      return (
        <>
          <p>
            Column tops y = A · h ∈ [−{formatNumber(state.amplitude)}, {formatNumber(state.amplitude)}] on the floor y ={' '}
            {formatNumber(waveFloor(state.amplitude, grid), 3)} · pitch {formatNumber(pitch, 3)} · width {formatNumber(CUBE_PITCH_RATIO * pitch, 3)} (22% gap)
          </p>
          <p className="muted">Pause → switch Wireframe &amp; Top-Down Ortho to inspect the grid at the frozen instant.</p>
        </>
      )
    }
    case 'tunnel':
      return (
        <p>
          {state.count} equal cubes advance {TUNNEL_RATE} slots/s and wrap from the far end · twist {state.twist}° per slot · perspective
          shrinks the far cubes
        </p>
      )
    case 'helix':
      return (
        <p>
          Strand B = strand A + 180° · {formatNumber(state.turns)} turns · radius {formatNumber(state.radius)} · try Side vs Top-Down
        </p>
      )
    case 'exploded': {
      const explode = state.explode ?? explodeAt(t)
      const assembled = pieceCenter(TRACKED_PIECE, 0)
      const current = pieceCenter(TRACKED_PIECE, explode)
      const travel = Math.hypot(current[0] - assembled[0], current[1] - assembled[1], current[2] - assembled[2])
      const spin = (EXPLODED_SPIN * t + 25) % 360
      if (!state.track) return <p>Separation e = {formatNumber(explode)} · whole-cube spin ψ = {formatNumber(spin, 1)}°</p>
      return (
        <>
          <p>
            <strong>Corner (+1, +1, +1)</strong> · local radial travel {formatNumber(travel, 3)} along its own diagonal · whole-cube spin ψ ={' '}
            {formatNumber(spin, 1)}°
          </p>
          <p className="muted">Orange line: the piece&apos;s own radial path · dashed circle: where the whole-cube rotation alone carries it.</p>
        </>
      )
    }
  }
}

function ScenesInspector({ state, grid, clock }: ClockProps) {
  const { running, t } = useClockReadout(clock)
  const speed = useSyncExternalStore(clock.subscribe, () => clock.getSnapshot().speed)
  const cubes = cubeCount(state, grid)
  const badges: InspectorBadge[] = [
    { text: state.scene === 'wave' ? `${SCENE_LABELS.wave} · ${WAVE_PATTERN_LABELS[state.pattern]}` : SCENE_LABELS[state.scene], tone: 'accent' },
  ]
  if (state.scene === 'wave') {
    badges.push({
      text: `${grid} × ${grid} grid`,
      tone: 'muted',
      title: state.grid === null ? 'Responsive default density for this screen' : 'Density fixed by the grid setting',
    })
  }
  if (state.scene === 'exploded') {
    badges.push({ text: `e = ${formatNumber(state.explode ?? explodeAt(t))} · ${state.explode === null ? 'oscillating' : 'manual'}`, tone: 'orange' })
  }
  badges.push(
    { text: `${formatCount(cubes)} cubes · ${formatCount(cubes * 8)} v`, tone: 'violet', title: 'Cubes and vertices transformed per frame' },
    running
      ? { text: `Playing · ${speed}×`, tone: 'success' }
      : { text: `Paused at t = ${formatNumber(t)} s`, tone: 'orange', title: 'Frozen instant kept by every view change' },
    { text: `${viewLabel(state)} · ${PROJECTION_LABELS[state.projection]}`, tone: 'muted', title: 'Camera and projection' },
    { text: renderLabel(state), tone: 'muted', title: 'Render mode' },
    { text: WAVE_PALETTE_LABELS[state.palette], tone: 'muted', title: 'Palette' },
  )
  return (
    <ThreeDInspector badges={badges}>
      <SceneLines state={state} grid={grid} t={t} />
    </ThreeDInspector>
  )
}

function ScenesShareTools({ state, clock }: Omit<ClockProps, 'grid'>) {
  const paused = useSyncExternalStore(clock.subscribe, () => {
    const snapshot = clock.getSnapshot()
    return snapshot.phase === 'running' ? -1 : quantizeTime(snapshot.t)
  })
  const speed = useSyncExternalStore(clock.subscribe, () => clock.getSnapshot().speed)
  return <ThreeDShareTools href={`${THREE_D_ROUTES.scenes}${encodeScenesShare({ ...state, speed, t: paused < 0 ? null : paused })}`} />
}

function ScenesInsightPanel({ state, grid, clock }: ClockProps) {
  const { t } = useClockReadout(clock)
  return <ScenesInsight state={state} grid={grid} t={t} />
}

export function ThreeDScenesPage() {
  const { search } = useLocation()
  const reducedMotion = useReducedMotion()
  const [initial] = useState(() => initialScenes(search))
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState<ScenesState>(() => ({ ...initial.state, t: null }))
  const clock = useAnimationClock({
    ...initialPlayback({ sharedTime: initial.state.t, reducedMotion, stillTime: CURATED_SCENE_TIME[initial.state.scene] }),
    speed: initial.state.speed,
  })
  const viewportWidth = useViewportWidth()
  const grid = resolveWaveGrid(state, viewportWidth)
  const cubes = cubeCount(state, grid)
  const tunnel = state.scene === 'tunnel'
  const topDownOrtho = state.scene === 'wave' && state.camera === 'top' && state.yaw === null && state.projection === 'orthographic'

  const applyState = useCallback((next: ScenesState) => {
    setError('')
    setState({ ...next, t: null })
    clock.setSpeed(next.speed)
    startSceneClock(clock, reducedMotion, next.scene)
  }, [clock, reducedMotion])

  const changeScene = useCallback((scene: SceneId) => {
    if (scene === state.scene) return
    setError('')
    setState(defaultScenesState(scene))
    startSceneClock(clock, reducedMotion, scene)
  }, [clock, reducedMotion, state.scene])

  const drag = useRotationDrag((wholeX, wholeY) => {
    setState(current => {
      const view = sceneView(current)
      const limits = sceneLookLimits(current.scene)
      const yaw = current.scene === 'tunnel' ? clampTo(view.yaw - wholeY, limits.yaw) : wrapDegrees(view.yaw - wholeY)
      return { ...current, yaw, pitch: clampTo(view.pitch + wholeX, limits.pitch) }
    })
  })
  const gestures = usePointerGestures({ onDrag: drag.drag, onDragEnd: drag.end })

  const paint = useCallback((frame: ThreeDPaintFrame) => {
    paintComposition(frame, state, clock.getSnapshot().t, viewportWidth)
  }, [state, clock, viewportWidth])

  const title = SCENE_LABELS[state.scene]
  const detail = sceneDetail(state, grid)
  const caption = tunnel
    ? `Software rasterizer · ${formatCount(cubes * 8)} verts · see-through wireframe · drag to look around`
    : `Software Z-buffer · ${formatCount(cubes * 8)} verts · palette face-tone contrast (no lighting engine) · drag to orbit`

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <ThreeDHeading workbench="scenes" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <ThreeDStage className="three-d-stage-dark" caption={caption}>
            <div className="three-d-split camera-single">
              <div className="three-d-viewport">
                <ThreeDPreviewCanvas
                  label={`${title}: ${detail}, ${WAVE_PALETTE_LABELS[state.palette]} palette, ${renderLabel(state)}, ${viewLabel(state)}, ${PROJECTION_LABELS[state.projection]}`}
                  paint={paint}
                  ticker={clock}
                  onPointer={gestures}
                />
                <p className="three-d-viewport-label" aria-hidden="true"><strong>{title}</strong> <span>{detail}</span></p>
              </div>
            </div>
          </ThreeDStage>
          <ScenesInspector state={state} grid={grid} clock={clock} />
          <ThreeDTransport kind="clock" controller={clock} />
          <div className="three-d-actions">
            <button type="button" className="button" onClick={() => applyState(defaultScenesState(state.scene))}>Reset</button>
            {state.scene === 'wave' && (
              <button
                type="button"
                className="button"
                aria-pressed={topDownOrtho}
                onClick={() => setState(current => ({
                  ...current,
                  camera: topDownOrtho ? 'orbit' : 'top',
                  projection: topDownOrtho ? 'perspective' : 'orthographic',
                  yaw: null,
                  pitch: null,
                }))}
              >
                Top-Down Ortho
              </button>
            )}
          </div>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <ScenesControls
            state={state}
            onChange={next => {
              setError('')
              setState(next)
            }}
            onScene={changeScene}
            grid={grid}
            time={() => clock.getSnapshot().t}
            presetId={activePreset(state)?.id ?? null}
            onPreset={preset => applyState(preset.state)}
          />
          <ScenesShareTools state={state} clock={clock} />
        </aside>
      </div>
      <ThreeDMathInsight hint={SCENES_INSIGHT_HINTS[state.scene]}>
        {() => <ScenesInsightPanel state={state} grid={grid} clock={clock} />}
      </ThreeDMathInsight>
    </section>
  )
}
