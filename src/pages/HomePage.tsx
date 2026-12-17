import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { ExperimentCatalog } from '../components/ExperimentCatalog'
import { useCurveAnimation } from '../components/useCurveAnimation'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { curatedPresets } from '../modules/curves/presets'
import { curveUrl } from '../modules/curves/sharing'
import '../styles/home.css'

const finishedDwell = 1650

const featured = curatedPresets.slice(0, 4).map(preset => ({
  ...preset,
  plan: createSamplingPlan(preset.config),
  href: curveUrl(preset.config),
}))

function subscribeVisibility(listener: () => void) {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

function isVisible() {
  return !document.hidden
}

function LiveCurvePreview() {
  const [activeIndex, setActiveIndex] = useState(0)
  const [playback, setPlayback] = useState<'automatic' | 'paused' | 'playing'>('automatic')
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, () => true)
  const { config, href, name, plan } = featured[activeIndex]
  const { state, controller, reducedMotion } = useCurveAnimation(plan)
  const shouldPlay = reducedMotion ? playback === 'playing' : playback !== 'paused'
  const canPause = shouldPlay && !(reducedMotion && state.phase === 'completed')
  const curveName = config.kind === 'epicycloid' ? 'Epicycloid' : 'Epitrochoid'
  const revolutions = (plan.totalSteps ?? plan.samplesPerRevolution) / plan.samplesPerRevolution
  const phaseLabel = state.phase === 'completed' ? 'Finished' : state.phase === 'running' ? 'Drawing' : 'Paused'

  useEffect(() => {
    // The animation hook suspends its clock in a hidden tab. Resume from its retained range.
    if (visible && shouldPlay && state.phase === 'paused') controller.play()
  }, [controller, shouldPlay, state.phase, visible])

  useEffect(() => {
    if (!visible || reducedMotion || !shouldPlay || state.phase !== 'completed') return

    const timer = window.setTimeout(() => {
      if (isVisible()) setActiveIndex(index => (index + 1) % featured.length)
    }, finishedDwell)
    return () => window.clearTimeout(timer)
  }, [reducedMotion, shouldPlay, state.phase, visible])

  function togglePreview() {
    if (canPause) {
      setPlayback('paused')
      controller.pause()
    } else {
      setPlayback('playing')
      if (reducedMotion || state.phase !== 'completed') controller.play()
    }
  }

  return (
    <section className="panel live-panel" aria-labelledby="live-title">
      <div className="panel-heading">
        <h2 id="live-title"><span className="status-dot" aria-hidden="true" />Live experiment</h2>
        <Link className="button button-primary" to={href}>Open experiment <span aria-hidden="true">↗</span></Link>
      </div>
      <div className="live-workbench">
        <Link className="artwork-stage live-artwork" to={href} aria-label={`Open ${name} in ${curveName}`}>
          <CurveCanvas config={config} plan={plan} range={state.range} label={`${name} artwork`} showPoint={state.phase === 'running' || state.phase === 'paused'} />
        </Link>
        <div className="live-parameters">
          <div className="live-preset">
            <p className="live-curve-kind">{curveName}</p>
            <h3>{name}</h3>
          </div>
          <dl className="live-settings">
            <div><dt>Fixed radius <var>R</var></dt><dd>{config.geometry.R}</dd></div>
            <div><dt>Rolling radius <var>r</var></dt><dd>{config.geometry.r}</dd></div>
            <div><dt>Tracing ratio <var>d/r</var></dt><dd>{config.geometry.ratio}</dd></div>
            <div><dt>Revolutions</dt><dd>{revolutions}</dd></div>
          </dl>
          <div className="live-preview-controls">
            <p className="live-phase">{phaseLabel}</p>
            <button type="button" className="button" onClick={togglePreview}>{canPause ? 'Pause preview' : 'Play preview'}</button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function HomePage() {
  return (
    <>
      <details className="disclosure home-intro">
        <summary>About the project <span>· Where mathematics becomes art.</span></summary>
        <p>Explore mathematical curves, watch them take shape, and turn them into artwork of your own.</p>
      </details>
      <LiveCurvePreview />
      <ExperimentCatalog />
    </>
  )
}
