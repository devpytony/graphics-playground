import { Link } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { curatedPresets } from '../modules/curves/presets'
import { curveUrl } from '../modules/curves/sharing'
import '../styles/home.css'

const curveTypes = {
  epicycloid: { name: 'Epicycloid', description: 'Trace a point on the rim of a circle as it rolls around another circle.' },
  epitrochoid: { name: 'Epitrochoid', description: 'Move the tracing point inward or outward to create loops, petals, and arcs.' },
}

const curves = (['epicycloid', 'epitrochoid'] as const).map(kind => {
  const preset = curatedPresets.find(candidate => candidate.config.kind === kind)
  if (!preset) throw new Error(`Missing curated preset for ${kind}.`)
  const { config } = preset
  const plan = createSamplingPlan(config)
  return {
    kind,
    config,
    plan,
    previewName: preset.name,
    ...curveTypes[kind],
    range: { start: 0, end: plan.totalSteps ?? plan.samplesPerRevolution },
    href: curveUrl(config),
  }
})

export function CurvesPage() {
  return (
    <section className="panel page-panel">
      <h1>Mathematical Curves</h1>
      <p className="muted">Explore what happens when one circle rolls around another.</p>
      <div className="catalog-grid curve-grid curve-catalog">
        {curves.map(curve => (
          <Link className="catalog-card catalog-card-active curve-catalog-card" key={curve.kind} to={curve.href}>
            <div className="artwork-stage curve-catalog-artwork" aria-hidden="true">
              <CurveCanvas config={curve.config} plan={curve.plan} range={curve.range} label={`${curve.previewName} artwork`} showPoint={false} />
            </div>
            <h2>{curve.name}</h2>
            <p>{curve.description}</p>
            <span className="catalog-action">Open experiment <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </div>
    </section>
  )
}
