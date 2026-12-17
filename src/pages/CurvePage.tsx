import { useCallback, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useCurveAnimation } from '../components/useCurveAnimation'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { ArtworkViewport } from '../modules/curves/components/ArtworkViewport'
import { CurveControls } from '../modules/curves/components/CurveControls'
import { CurveTransport } from '../modules/curves/components/CurveTransport'
import { MathFormula, MathInsight } from '../modules/curves/components/MathInsight'
import { PresetTools } from '../modules/curves/components/PresetTools'
import { ShareTools } from '../modules/curves/components/ShareTools'
import { defaultConfig, validateConfig, type CurveConfig, type CurveKind } from '../modules/curves/config'
import { curatedPresets } from '../modules/curves/presets'
import { decodeSharedConfig } from '../modules/curves/sharing'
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

function initialExperiment(kind: CurveKind, search: string) {
  const shared = decodeSharedConfig(search)
  const fallback = curatedPresets.find(preset => preset.config.kind === kind)?.config ?? defaultConfig(kind)
  if (!shared) return { config: fallback, error: '' }
  if (!shared.ok) return { config: fallback, error: shared.error }
  if (shared.value.kind !== kind) return { config: fallback, error: 'This link is for a different curve.' }
  return { config: shared.value, error: '' }
}

export function CurvePage({ kind }: { kind: CurveKind }) {
  const { search } = useLocation()
  const [initial] = useState(() => initialExperiment(kind, search))
  const [{ config, plan }, setExperiment] = useState(() => ({
    config: initial.config,
    plan: createSamplingPlan(initial.config),
  }))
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

  const loadPreset = useCallback((next: CurveConfig) => {
    setError('')
    setExperiment({ config: next, plan: createSamplingPlan(next) })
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
      {initial.error && <p className="share-error field-error" role="alert">{initial.error} Showing the default preset.</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <ArtworkViewport config={config} plan={plan} range={state.range} label={`${name} artwork`} showPoint={state.phase !== 'idle'} />
          <CurveTransport controller={controller} state={state} plan={plan} onSpeedChange={changeSpeed} />
          <MathFormula config={config} />
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <CurveControls config={config} plan={plan} onChange={updateConfig} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <PresetTools config={config} onSelect={loadPreset} />
          <ShareTools config={config} />
        </aside>
      </div>
      <MathInsight config={config} plan={plan} />
    </section>
  )
}
