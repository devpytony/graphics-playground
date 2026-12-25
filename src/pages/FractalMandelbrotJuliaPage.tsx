import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useReducedMotion } from '../components/useCurveAnimation'
import type { FrameInfo } from '../modules/fractals/components/EscapeCanvas'
import { FractalInspector, type InspectorBadge } from '../modules/fractals/components/FractalInspector'
import { FractalMathInsight } from '../modules/fractals/components/FractalMathInsight'
import { FractalHeading } from '../modules/fractals/components/FractalNav'
import { FractalShareTools } from '../modules/fractals/components/FractalShareTools'
import { FractalStage } from '../modules/fractals/components/FractalStage'
import { FractalWallpaperStudio, type WallpaperTarget } from '../modules/fractals/components/FractalWallpaperStudio'
import { useAnimationLoop, useDocumentVisible } from '../modules/fractals/components/hooks'
import { MandelbrotJuliaControls } from '../modules/fractals/components/MandelbrotJuliaControls'
import { MandelbrotJuliaStage, classifyParameter, escapeScene, zoomAt } from '../modules/fractals/components/MandelbrotJuliaStage'
import { createValueStore } from '../modules/fractals/components/valueStore'
import '../modules/fractals/components/fractals.css'
import { REFERENCE_4K, probePrecision, ulp } from '../modules/fractals/engine/escapeTime'
import { PALETTE_LABELS } from '../modules/fractals/constants'
import {
  ESCAPE_PRESETS, defaultMandelbrotJuliaState, isMisiurewiczFrame, journeyById, journeyCamera, journeyState,
  matchedJuliaCamera,
} from '../modules/fractals/presets'
import { mandelbrotJuliaHref, orbitHandoffHref, parseMandelbrotJuliaShare } from '../modules/fractals/sharing'
import type { Camera, Complex, FractalSet, JourneyId, MandelbrotJuliaState } from '../modules/fractals/types'

const JOURNEY_SPEEDS = [0.5, 1, 2, 4]
/** Radius of the small circle `c` travels while the Julia set morphs. */
const C_ORBIT_RADIUS = 0.05

const round = (value: number, digits: number) => Number(value.toFixed(digits))

function initialState(search: string): { state: MandelbrotJuliaState; error: string } {
  const shared = parseMandelbrotJuliaShare(search)
  if (!shared.ok) return { state: defaultMandelbrotJuliaState(), error: shared.error }
  return { state: shared.value, error: '' }
}

function withJourneyProgress(state: MandelbrotJuliaState, progress: number): MandelbrotJuliaState {
  if (!state.journey) return state
  const journey = journeyById(state.journey)
  const camera = journeyCamera(journey, progress)
  return journey.set === 'mandelbrot' ? { ...state, progress, mandelbrot: camera } : { ...state, progress, julia: camera }
}

/** A journey keeps its identity only while the view still shows the camera it drives. */
function keepsJourney(journey: JourneyId | null, view: MandelbrotJuliaState['view']): JourneyId | null {
  if (!journey || view === 'linked') return journey
  return journeyById(journey).set === view ? journey : null
}

const activePresetOf = (state: MandelbrotJuliaState) => {
  const href = mandelbrotJuliaHref(state)
  return ESCAPE_PRESETS.find(preset => mandelbrotJuliaHref(preset.state) === href) ?? null
}

function complexText({ re, im }: Complex): string {
  const sign = im < 0 ? '−' : '+'
  return `${re.toFixed(3).replace('-', '−')} ${sign} ${Math.abs(im).toFixed(3)}i`
}

const exponent = (value: number) => value.toExponential(2)
const count = (value: number) => value.toLocaleString('en-US')

function PrecisionPanel({ state, set, frame }: { state: MandelbrotJuliaState; set: FractalSet; frame: FrameInfo | undefined }) {
  const camera = set === 'mandelbrot' ? state.mandelbrot : state.julia
  const width = frame?.size.width ?? 600
  const probes = { f64: probePrecision(set, camera, width, 'f64'), f32: probePrecision(set, camera, width, 'f32') }
  const probe = probes[state.precision]
  const label = state.precision === 'f64' ? 'Float64' : 'Float32'
  const stats = frame?.stats
  // At Re = 0 the spacing is subnormal, so report it at the outermost probed column instead.
  const refRe = camera.cx === 0 ? probe.coordinates[probe.coordinates.length - 1] : camera.cx
  return (
    <section className="fractal-inspector" aria-label="Precision Inspector readout">
      <div className="fractal-badges">
        <span className={`fractal-badge tone-${probe.distinct === probe.total ? 'success' : 'danger'}`}>
          {probe.distinct}/{probe.total} distinct columns · {label}
        </span>
        <span className="fractal-badge tone-muted">Coordinates: {label} · Orbit arithmetic: {label}</span>
      </div>
      <dl className="fractal-metrics">
        <div><dt>Pixel step Δx</dt><dd>{exponent(probe.pixelStep)}</dd></div>
        <div><dt>ULP at Re · Float64</dt><dd>{exponent(ulp(refRe, 'f64'))}</dd></div>
        <div><dt>ULP at Re · Float32</dt><dd>{exponent(ulp(refRe, 'f32'))}</dd></div>
        <div><dt>Distinct neighbours</dt><dd>Float64 {probes.f64.distinct}/21 · Float32 {probes.f32.distinct}/21</dd></div>
        <div><dt>Render time</dt><dd>{stats ? `${Math.round(stats.elapsedMs)} ms` : '…'}</dd></div>
        <div><dt>Frame</dt><dd>{frame ? `${frame.size.width} × ${frame.size.height} · ${state.iter} iter` : '…'}</dd></div>
        <div><dt>Actual iterations</dt><dd>{stats ? count(stats.totalIterations) : '…'}</dd></div>
        <div><dt>Interior pixels</dt><dd>{stats ? `${(100 * stats.interiorPixels / stats.pixelCount).toFixed(1)}%` : '…'}</dd></div>
        <div><dt>Worst case W×H×maxIter</dt><dd>{stats ? count(stats.worstCaseIterations) : '…'}</dd></div>
        <div><dt>4K × 1,000 upper bound</dt><dd>{count(REFERENCE_4K.iterations)}</dd></div>
      </dl>
    </section>
  )
}

export function FractalMandelbrotJuliaPage() {
  const { search } = useLocation()
  const reducedMotion = useReducedMotion()
  const visible = useDocumentVisible()
  const [initial] = useState(() => initialState(search))
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState(initial.state)
  const [journeyPlaying, setJourneyPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [cycling, setCycling] = useState(false)
  const [animatingC, setAnimatingC] = useState(false)
  const [frames, setFrames] = useState<Partial<Record<FractalSet, FrameInfo>>>({})
  const [shift] = useState(() => createValueStore(initial.state.shift))
  const cOrbit = useRef({ origin: initial.state.c, time: 0 })
  // Read synchronously by the stop handler and every tick, so a frame already queued after a pause does nothing.
  const active = useRef({ journey: false, cycling: false, c: false })

  useEffect(() => {
    active.current = { journey: journeyPlaying, cycling, c: animatingC }
  }, [journeyPlaying, cycling, animatingC])

  useEffect(() => {
    shift.set(state.shift)
  }, [shift, state.shift])

  const stopAnimations = useCallback(() => {
    const { journey, cycling, c } = active.current
    if (!journey && !cycling && !c) return
    active.current = { journey: false, cycling: false, c: false }
    setJourneyPlaying(false)
    setAnimatingC(false)
    setCycling(false)
    const cycledShift = round(shift.get(), 3) % 1
    setState(current => {
      const next = cycling ? { ...current, shift: cycledShift } : current
      return journey && next.journey && next.progress < 1 ? withJourneyProgress(next, round(next.progress, 4)) : next
    })
  }, [shift])

  // Hidden tabs and a new reduced-motion preference pause every animation; nothing resumes by itself.
  useEffect(() => {
    if (!visible || reducedMotion) stopAnimations()
  }, [visible, reducedMotion, stopAnimations])

  useAnimationLoop(journeyPlaying, seconds => {
    if (!active.current.journey) return
    setState(current => {
      if (!current.journey) return current
      const progress = Math.min(1, current.progress + seconds * speed / journeyById(current.journey).seconds)
      return withJourneyProgress(current, progress)
    })
  })
  useEffect(() => {
    if (journeyPlaying && (state.progress >= 1 || !state.journey)) setJourneyPlaying(false)
  }, [journeyPlaying, state.progress, state.journey])

  useAnimationLoop(cycling, seconds => {
    if (active.current.cycling) shift.set((shift.get() + seconds * 0.08) % 1)
  })

  useAnimationLoop(animatingC, seconds => {
    if (!active.current.c) return
    const orbit = cOrbit.current
    orbit.time += seconds
    const angle = 0.6 * orbit.time
    setState(current => ({
      ...current,
      c: {
        re: round(orbit.origin.re + C_ORBIT_RADIUS * (Math.cos(angle) - 1), 6),
        im: round(orbit.origin.im + C_ORBIT_RADIUS * Math.sin(angle), 6),
      },
    }))
  })

  /** Loads a whole preset or journey frame with playback reset to its defaults. */
  const apply = useCallback((next: MandelbrotJuliaState) => {
    stopAnimations()
    setError('')
    setSpeed(1)
    shift.set(next.shift)
    setState(next)
  }, [shift, stopAnimations])

  const change = useCallback((patch: Partial<MandelbrotJuliaState>) => {
    setError('')
    let next = patch
    if ('shift' in patch) setCycling(false)
    // B&W has no palette to cycle, so an active cycle stops and keeps the phase it reached.
    if (patch.color === 'bw' && active.current.cycling) {
      active.current.cycling = false
      setCycling(false)
      next = { ...patch, shift: round(shift.get(), 3) % 1 }
    }
    setState(current => ({ ...current, ...next }))
  }, [shift])

  const setC = useCallback((c: Complex) => {
    setError('')
    setAnimatingC(false)
    setState(current => ({
      ...current, c, journey: current.journey && journeyById(current.journey).set === 'julia' ? null : current.journey,
    }))
  }, [])

  const setCamera = useCallback((set: FractalSet, camera: Camera) => {
    setError('')
    setState(current => ({ ...current, [set]: camera, journey: null }))
  }, [])

  const onFrame = useCallback((set: FractalSet, info: FrameInfo) => setFrames(current => ({ ...current, [set]: info })), [])

  function selectView(view: MandelbrotJuliaState['view']) {
    stopAnimations()
    setState(current => ({ ...current, view, journey: keepsJourney(current.journey, view) }))
  }

  function selectJourney(id: JourneyId) {
    apply(journeyState(id, reducedMotion ? 1 : 0, { ...state, lock: false }))
    setJourneyPlaying(!reducedMotion)
  }

  function toggleJourney() {
    if (journeyPlaying) {
      stopAnimations()
      return
    }
    if (state.progress >= 1) setState(current => withJourneyProgress(current, 0))
    setJourneyPlaying(true)
  }

  function toggleCycle() {
    if (cycling) {
      active.current.cycling = false
      setCycling(false)
      setState(current => ({ ...current, shift: round(shift.get(), 3) % 1 }))
    } else {
      setCycling(true)
    }
  }

  function toggleAnimateC() {
    if (!animatingC) cOrbit.current = { origin: state.c, time: 0 }
    setAnimatingC(value => !value)
  }

  function zoomBy(set: FractalSet, factor: number) {
    stopAnimations()
    const camera = state[set]
    const width = frames[set]?.size.width ?? 600
    setCamera(set, zoomAt(set, camera, { re: camera.cx, im: camera.cy }, factor, width))
  }

  const reset = () => apply({ ...defaultMandelbrotJuliaState(), view: state.view })

  const primary: FractalSet = state.view === 'julia' ? 'julia' : 'mandelbrot'
  const preset = activePresetOf(state)
  const membership = classifyParameter(state.c, state.iter)
  const misiurewicz = isMisiurewiczFrame(state)
  const journey = state.journey ? journeyById(state.journey) : null

  const badges: InspectorBadge[] = [
    { text: journey ? `Journey · ${journey.name}` : preset?.name ?? 'Custom frame', tone: 'accent' },
    { text: `c = ${complexText(state.c)}`, tone: 'orange' },
    membership.escaped
      ? { text: `Escaped at step ${membership.iterations} · Fatou dust`, tone: 'danger' }
      : { text: `Bounded ≤ ${state.iter} steps · Connected`, tone: 'success' },
    { text: `Iter: ${state.iter}`, tone: 'muted' },
    { text: state.color === 'bw' ? 'B&W' : `${state.color === 'smooth' ? 'Smooth' : 'Discrete'} · ${PALETTE_LABELS[state.palette]}`, tone: 'violet' },
    { text: state.precision === 'f64' ? 'Float64' : 'Float32', tone: state.precision === 'f64' ? 'muted' : 'orange' },
  ]

  const targets = (): WallpaperTarget[] => {
    const target = (set: FractalSet): WallpaperTarget => {
      const frame = frames[set]
      return {
        id: set,
        label: set === 'julia' ? 'Julia' : 'Mandelbrot',
        frame: {
          scene: escapeScene(state, set),
          coloring: { mode: state.color, palette: state.palette, shift: round(shift.get(), 3) % 1, interior: state.interior },
          viewAspect: frame ? frame.size.height / frame.size.width : state.view === 'linked' ? 1 : 0.75,
        },
      }
    }
    return state.view === 'linked' ? [target('julia'), target('mandelbrot')] : [target(state.view)]
  }

  const zoomButtons = (set: FractalSet, suffix: string) => (
    <>
      <button type="button" className="button" onClick={() => zoomBy(set, 0.5)} aria-label={suffix ? `Zoom out 2× ${suffix}` : undefined}>
        {suffix ? '−' : 'Zoom out 2×'}
      </button>
      <button type="button" className="button" onClick={() => zoomBy(set, 2)} aria-label={suffix ? `Zoom in 2× ${suffix}` : undefined}>
        {suffix ? '+' : 'Zoom in 2×'}
      </button>
    </>
  )

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <FractalHeading workbench="mandelbrotJulia" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <FractalStage>
            <MandelbrotJuliaStage
              state={state}
              shift={shift}
              animating={{
                mandelbrot: journeyPlaying && journey?.set === 'mandelbrot',
                julia: animatingC || (journeyPlaying && journey?.set === 'julia'),
              }}
              markJuliaC={misiurewicz}
              onPickC={setC}
              onCamera={setCamera}
              onManual={stopAnimations}
              onFrame={onFrame}
            />
          </FractalStage>
          <FractalInspector badges={badges}>
            <p>
              {membership.escaped
                ? 'c lies outside the Mandelbrot set, so the filled Julia set breaks into disconnected Fatou dust.'
                : 'c stays bounded, so the filled Julia set is expected to be one connected piece.'}
            </p>
            {misiurewicz && (
              <>
                <p>Misiurewicz point: near c the Mandelbrot set resembles the Julia set near z = c (marked), up to scale and rotation.</p>
                <div className="fractal-actions">
                  <button type="button" className="button" onClick={() => setCamera('julia', matchedJuliaCamera(state))}>Zoom Julia to z = c</button>
                </div>
              </>
            )}
          </FractalInspector>
          {state.inspector && <PrecisionPanel state={state} set={primary} frame={frames[primary]} />}
          {journey && (
            <div className="transport" role="group" aria-label="Journey playback">
              <div className="transport-actions">
                <div className="button-group">
                  <button type="button" className="button button-primary" onClick={toggleJourney}>{journeyPlaying ? 'Pause' : 'Play'}</button>
                </div>
                <span className={`transport-phase ${journeyPlaying ? 'phase-running' : 'phase-paused'}`} role="status">
                  <span className="status-dot" aria-hidden="true" />{journeyPlaying ? 'Playing' : 'Paused'}
                </span>
                <label className="speed-select">
                  Speed
                  <select value={speed} onChange={event => setSpeed(Number(event.currentTarget.value))}>
                    {JOURNEY_SPEEDS.map(value => <option key={value} value={value}>{value}×</option>)}
                  </select>
                </label>
              </div>
              <label className="timeline">
                Progress
                <input
                  type="range" min={0} max={1} step={0.001} value={state.progress}
                  aria-valuetext={`${Math.round(state.progress * 100)}%`}
                  onChange={event => {
                    stopAnimations()
                    const progress = event.currentTarget.valueAsNumber
                    setState(current => withJourneyProgress(current, progress))
                  }}
                />
                <span aria-hidden="true">{Math.round(state.progress * 100)}%</span>
              </label>
            </div>
          )}
          <div className="fractal-actions">
            {state.view !== 'julia' && (
              <button type="button" className="button" aria-pressed={state.lock} onClick={() => change({ lock: !state.lock })}>
                Lock c (Zoom Mode): {state.lock ? 'On' : 'Off'}
              </button>
            )}
            <Link className="button" to={orbitHandoffHref(state.c)}>Inspect Orbit <span aria-hidden="true">→</span></Link>
            <FractalWallpaperStudio getTargets={targets} onOpen={stopAnimations} />
          </div>
          <div className="fractal-actions">
            {state.view === 'linked' ? (
              <>
                <div className="fractal-zoom-group" role="group" aria-label="Mandelbrot zoom">
                  <span>Mandelbrot</span>
                  {zoomButtons('mandelbrot', 'Mandelbrot')}
                </div>
                <div className="fractal-zoom-group" role="group" aria-label="Julia zoom">
                  <span>Julia</span>
                  {zoomButtons('julia', 'Julia')}
                </div>
              </>
            ) : zoomButtons(primary, '')}
            <button type="button" className="button" onClick={reset}>Reset</button>
          </div>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <MandelbrotJuliaControls
            state={state}
            activePreset={preset?.id ?? null}
            cycling={cycling}
            animatingC={animatingC}
            onChange={change}
            onView={selectView}
            onC={setC}
            onPreset={apply}
            onJourney={selectJourney}
            onCycle={toggleCycle}
            onAnimateC={toggleAnimateC}
          />
          <FractalShareTools href={mandelbrotJuliaHref(state)} />
        </aside>
      </div>
      <FractalMathInsight topic={{ workbench: 'mandelbrot-julia' }} />
    </section>
  )
}
