import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useReducedMotion } from '../components/useCurveAnimation'
import { FractalInspector, type InspectorBadge } from '../modules/fractals/components/FractalInspector'
import { FractalMathInsight } from '../modules/fractals/components/FractalMathInsight'
import { FractalHeading } from '../modules/fractals/components/FractalNav'
import { FractalShareTools } from '../modules/fractals/components/FractalShareTools'
import { FractalStage } from '../modules/fractals/components/FractalStage'
import { OrbitsControls } from '../modules/fractals/components/OrbitsControls'
import {
  ComplexPlaneCanvas, OrbitCanvas, PatiencePlot, complexLabel, subscript,
} from '../modules/fractals/components/OrbitsStage'
import '../modules/fractals/components/fractals.css'
import { ORBIT_LIMITS, PATIENCE_LIMITS } from '../modules/fractals/constants'
import {
  PATIENCE_CONTROLS, addI, computeOrbit, detectPeriod, isProvablyBounded, magnitude,
  patienceProduct, patienceTest, square, squarePlus, timesI, type Orbit, type OrbitPreset,
} from '../modules/fractals/engine/orbits'
import { defaultOrbitsState } from '../modules/fractals/presets'
import { mandelbrotHandoffHref, orbitsHref, parseOrbitsShare } from '../modules/fractals/sharing'
import type { Complex, OrbitsMode, OrbitsState } from '../modules/fractals/types'
import { StepTransport } from '../modules/rasterization/components/StepTransport'
import { StepPlaybackController } from '../modules/rasterization/playback/stepController'
import '../modules/rasterization/components/rasterization.css'

const ORBIT_STEPS_PER_SECOND = 2

const controlResults = PATIENCE_CONTROLS.map(control => ({
  ...control, result: patienceTest({ re: control.c, im: 0 }, PATIENCE_LIMITS.max),
}))

function initialState(search: string): { state: OrbitsState; error: string } {
  const shared = parseOrbitsShare(search)
  if (!shared.ok) return { state: defaultOrbitsState(), error: shared.error }
  return { state: shared.value, error: '' }
}

function destiny(orbit: Orbit): { text: string; tone: InspectorBadge['tone'] } {
  if (orbit.escapeStep !== null) return { text: `Escapes on step ${orbit.escapeStep}`, tone: 'danger' }
  const period = detectPeriod(orbit)
  if (period === 1) return { text: 'Fixed point', tone: 'success' }
  if (period !== null) {
    const planar = orbit.points.some(point => point.im !== 0)
    return { text: `${planar ? '2D ' : ''}Period-${period} cycle`, tone: 'success' }
  }
  return { text: 'Bounded so far', tone: 'success' }
}

/** One controller per orbit; `start` is the paused step to open on, or `null` for the whole orbit. */
function useOrbitPlayback(orbit: Orbit, start: number | null, generation: number) {
  const maxStep = orbit.points.length - 1
  const controller = useMemo(
    () => StepPlaybackController.withBrowserClock(
      maxStep, ORBIT_STEPS_PER_SECOND, start !== null && start < maxStep ? start : undefined,
    ),
    [orbit, start, generation, maxStep],
  )
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  useEffect(() => () => controller.dispose(), [controller])
  return { controller, snapshot }
}

function OrbitInspector({ orbit, step, c }: { orbit: Orbit; step: number; c: Complex }) {
  const point = orbit.points[step]
  const escaped = orbit.escapeStep !== null && step >= orbit.escapeStep
  const size = magnitude(point)
  const fate = destiny(orbit)
  return (
    <FractalInspector badges={[
      { text: `Step ${step} / ${orbit.points.length - 1}`, tone: 'accent' },
      { text: `c = ${complexLabel(c)}`, tone: 'orange' },
      { text: `|z${subscript(step)}| = ${size.toFixed(3)} ${escaped ? '> 2 · escaped' : '≤ 2'}`, tone: escaped ? 'danger' : 'success' },
      { text: fate.text, tone: fate.tone },
    ]}>
      <p>z{subscript(step)} = {complexLabel(point, 6)}</p>
      <p>
        {orbit.escapeStep !== null
          ? `Once |z| > 2 the orbit can only run away: c = ${complexLabel(c)} is outside the Mandelbrot set.`
          : 'The orbit stays inside the |z| = 2 horizon for every computed step.'}
      </p>
    </FractalInspector>
  )
}

function ComplexInspector({ z, c }: { z: Complex; c: Complex }) {
  const squared = square(z)
  const degrees = (value: Complex) => (Math.atan2(value.im, value.re) * 180 / Math.PI).toFixed(1)
  const rows: [string, Complex][] = [
    ['z', z], ['z + i', addI(z)], ['iz', timesI(z)], ['z²', squared], ['z² + c', squarePlus(z, c)],
  ]
  return (
    <section className="fractal-inspector" aria-label="Live inspector">
      <dl className="fractal-metrics">
        {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{complexLabel(value)}</dd></div>)}
      </dl>
      <p>
        iz turns z by 90° counter-clockwise. z² squares the modulus ({magnitude(z).toFixed(3)}² = {magnitude(squared).toFixed(3)}) and
        doubles the angle ({degrees(z)}° → {degrees(squared)}°).
      </p>
    </section>
  )
}

export function FractalOrbitsPage() {
  const { search } = useLocation()
  const reducedMotion = useReducedMotion()
  const [initial] = useState(() => initialState(search))
  const [error, setError] = useState(initial.error)
  const [state, setState] = useState(initial.state)
  const [start, setStart] = useState(initial.state.step)
  const [generation, setGeneration] = useState(0)

  const orbit = useMemo(
    () => computeOrbit({ re: state.c.re, im: state.c.im }, Math.min(state.limit, ORBIT_LIMITS.max)),
    [state.c.re, state.c.im, state.limit],
  )
  const { controller, snapshot } = useOrbitPlayback(orbit, start, generation)
  const patience = useMemo(
    () => patienceTest({ re: state.c.re, im: state.c.im }, state.mode === 'patience' ? state.limit : PATIENCE_LIMITS.default),
    [state.c.re, state.c.im, state.limit, state.mode],
  )

  useEffect(() => {
    if (reducedMotion) controller.pause()
  }, [reducedMotion, controller])

  const update = useCallback((patch: Partial<OrbitsState>) => {
    setError('')
    setStart(null)
    setState(current => ({ ...current, ...patch }))
  }, [])

  function selectMode(mode: OrbitsMode) {
    setError('')
    setStart(null)
    setState(current => {
      const next = defaultOrbitsState(mode)
      return mode !== 'patience' && current.mode !== 'patience' ? { ...next, c: current.c } : next
    })
    setGeneration(value => value + 1)
  }

  function selectPreset(preset: OrbitPreset) {
    setError('')
    setState(current => ({ ...current, c: { ...preset.c } }))
    // Presets rewind to z₀ so their destiny can be stepped through, at the default speed.
    setStart(0)
    setGeneration(value => value + 1)
  }

  function loadControl(c: number) {
    update({ c: { re: c, im: 0 } })
  }

  const step = Math.min(snapshot.step, orbit.points.length - 1)
  const href = orbitsHref({
    ...state,
    step: state.mode === 'orbit' && snapshot.phase === 'paused' ? step : null,
  })
  const product = patienceProduct(state.c, patience.escapeStep)
  const count = (value: number) => value.toLocaleString('en-US')

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <FractalHeading workbench="orbits" />
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <FractalStage>
            {state.mode === 'patience' ? (
              <PatiencePlot result={patience} c={state.c} />
            ) : (
              <div className="fractal-canvas-box fractal-plane">
                {state.mode === 'complex' ? (
                  <ComplexPlaneCanvas z={state.z} c={state.c} onZ={z => update({ z })} onC={c => update({ c })} />
                ) : (
                  <OrbitCanvas
                    orbit={orbit}
                    step={step}
                    label={`Orbit of 0 for c = ${complexLabel(state.c)}, step ${step} of ${orbit.points.length - 1}`}
                  />
                )}
              </div>
            )}
          </FractalStage>
          {state.mode === 'complex' && <ComplexInspector z={state.z} c={state.c} />}
          {state.mode === 'orbit' && (
            <>
              <OrbitInspector orbit={orbit} step={step} c={state.c} />
              <StepTransport controller={controller} />
            </>
          )}
          {state.mode === 'patience' && (
            <>
              <FractalInspector badges={[
                { text: `c = ${state.c.im === 0 ? state.c.re : complexLabel(state.c, 8)}`, tone: 'orange' },
                { text: `Limit ${count(state.limit)}`, tone: 'muted' },
                patience.escapeStep === null
                  ? { text: isProvablyBounded(state.c) ? 'Proven bounded' : 'Undecided', tone: isProvablyBounded(state.c) ? 'success' : 'violet' }
                  : { text: 'Escaped', tone: 'danger' },
              ]}>
                <p role="status" className="fractal-verdict">
                  {patience.escapeStep === null
                    ? `Escape not detected after ${count(state.limit)} steps`
                    : `First strict escape |z| > 2 on step ${count(patience.escapeStep)}`}
                </p>
                {product !== null && <p>N · √(c − 0.25) = {product.toFixed(3)} · π = {Math.PI.toFixed(5)}</p>}
                {patience.escapeStep === null && state.c.re === 0.25 && state.c.im === 0 && (
                  <p>At the cusp c = 0.25 the orbit stays in [0, 0.5] and creeps toward 0.5 without ever escaping.</p>
                )}
                {patience.escapeStep === null && !isProvablyBounded(state.c) && (
                  <p>A finite observation cannot prove the orbit is bounded: raise the limit to keep watching.</p>
                )}
                <p>Last value z = {complexLabel(patience.last, 6)}</p>
              </FractalInspector>
              <table className="fractal-table">
                <caption>Control values with strict |z| &gt; 2</caption>
                <thead>
                  <tr><th scope="col">c</th><th scope="col">First escape</th><th scope="col">N·√(c − 0.25)</th></tr>
                </thead>
                <tbody>
                  {controlResults.map(({ c, label, result }) => (
                    <tr key={label}>
                      <th scope="row">
                        <button type="button" className="button" aria-pressed={state.c.re === c && state.c.im === 0} onClick={() => loadControl(c)}>
                          {label}
                        </button>
                      </th>
                      <td>{result.escapeStep === null ? 'Bounded → 0.5' : count(result.escapeStep)}</td>
                      <td>{patienceProduct({ re: c, im: 0 }, result.escapeStep)?.toFixed(c === 0.25000001 ? 4 : 3) ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <div className="fractal-actions">
            <Link className="button" to={mandelbrotHandoffHref(state.c)}>Open in Mandelbrot &amp; Julia <span aria-hidden="true">→</span></Link>
            <button type="button" className="button" onClick={() => {
              update(defaultOrbitsState(state.mode))
              setGeneration(value => value + 1)
            }}>Reset</button>
          </div>
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <OrbitsControls
            state={state}
            onMode={selectMode}
            onZ={z => update({ z })}
            onC={c => update({ c })}
            onLimit={limit => update({ limit })}
            onPreset={selectPreset}
            onRunToEscape={() => update({ limit: PATIENCE_LIMITS.max })}
          />
          <FractalShareTools href={href} />
        </aside>
      </div>
      <FractalMathInsight topic={{ workbench: 'orbits', mode: state.mode }} />
    </section>
  )
}
