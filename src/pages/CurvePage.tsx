import { useMemo } from 'react'
import { NavLink } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { defaultConfig, type CurveKind } from '../modules/curves/config'

export function CurvePage({ kind }: { kind: CurveKind }) {
  const config = useMemo(() => defaultConfig(kind), [kind])
  const plan = useMemo(() => createSamplingPlan(config), [config])
  const name = kind === 'epicycloid' ? 'Epicycloid' : 'Epitrochoid'

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <div className="panel-heading">
        <h1 id="workbench-title">{name}</h1>
        <nav className="curve-nav" aria-label="Mathematical curves">
          <NavLink to="/curves/epicycloid">Epicycloid</NavLink>
          <NavLink to="/curves/epitrochoid">Epitrochoid</NavLink>
        </nav>
      </div>
      <div className="workbench-grid">
        <div className="artwork-stage artwork-placeholder">
          <CurveCanvas config={config} plan={plan} range={{ start: 0, end: plan.totalSteps ?? 0 }} label={`${name} artwork`} />
        </div>
        <aside className="workbench-controls" aria-label="Experiment controls">
          <h2>Parameters</h2>
          <h2>Appearance</h2>
          <h2>Presets</h2>
        </aside>
      </div>
      <details className="disclosure">
        <summary>Mathematical Insight</summary>
        <p>A point traces a curve as its circle rolls around a fixed circle.</p>
      </details>
    </section>
  )
}
