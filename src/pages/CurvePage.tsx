import { useCallback, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useCurveAnimation } from '../components/useCurveAnimation'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { ArtworkViewport } from '../modules/curves/components/ArtworkViewport'
import { CurveControls } from '../modules/curves/components/CurveControls'
import { CurveTransport } from '../modules/curves/components/CurveTransport'
import { MathFormula, MathInsight } from '../modules/curves/components/MathInsight'
import { defaultConfig, validateConfig, type CurveConfig, type CurveKind } from '../modules/curves/config'
import '../styles/workbench.css'

function sameTrajectory(current: CurveConfig, next: CurveConfig) {
  return current.kind === next.kind &&
    current.geometry.R === next.geometry.R &&
    current.geometry.r === next.geometry.r &&
    current.geometry.ratio === next.geometry.ratio &&
    current.duration.mode === next.duration.mode &&
    current.duration.revolutions === next.duration.revolutions &&
    current.sampling.samplesPerRevolution === next.sampling.samplesPerRevolution
}

export function CurvePage({ kind }: { kind: CurveKind }) {
  const [{ config, plan }, setExperiment] = useState(() => {
    const configuration = defaultConfig(kind)
    return { config: configuration, plan: createSamplingPlan(configuration) }
  })
  const [error, setError] = useState('')
  const { controller, state, changeSpeed } = useCurveAnimation(plan)
  const name = kind === 'epicycloid' ? 'Epicycloid' : 'Epitrochoid'

  const updateConfig = useCallback((next: CurveConfig) => {
    const validation = validateConfig(next)
    if (!validation.ok) {
      setError(validation.error)
      return false
    }

    setError('')
    setExperiment(current => ({
      config: validation.value,
      plan: sameTrajectory(current.config, validation.value)
        ? current.plan
        : createSamplingPlan(validation.value),
    }))
    return true
  }, [])

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <div className="panel-heading">
        <h1 id="workbench-title">{name}</h1>
        <nav className="curve-nav" aria-label="Mathematical curves">
          <NavLink to="/curves/epicycloid">Epicycloid</NavLink>
          <NavLink to="/curves/epitrochoid">Epitrochoid</NavLink>
        </nav>
      </div>
      <details className="disclosure workbench-description">
        <summary>About the {name.toLowerCase()}</summary>
        <p>{kind === 'epicycloid'
          ? 'A point on the edge of a rolling circle traces this curve as the circle rolls around a fixed circle.'
          : 'A point attached to a rolling circle traces this curve. Moving that point changes the shape of its loops and petals.'}</p>
      </details>
      <div className="workbench-grid">
        <div className="workbench-main">
          <ArtworkViewport config={config} plan={plan} range={state.range} label={`${name} artwork`} showPoint={state.phase !== 'idle'} />
          <CurveTransport controller={controller} state={state} plan={plan} onSpeedChange={changeSpeed} />
          <MathFormula config={config} />
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <CurveControls config={config} plan={plan} onChange={updateConfig} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <details className="disclosure">
            <summary>Presets</summary>
            <button type="button" className="button" onClick={() => updateConfig(defaultConfig(kind))}>Restore default preset</button>
          </details>
        </aside>
      </div>
      <MathInsight config={config} plan={plan} />
    </section>
  )
}
