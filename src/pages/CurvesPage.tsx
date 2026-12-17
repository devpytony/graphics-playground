import { Link } from 'react-router-dom'

const curves = [
  { kind: 'epicycloid', name: 'Epicycloid', description: 'Trace a point on the rim of a circle as it rolls around another circle.' },
  { kind: 'epitrochoid', name: 'Epitrochoid', description: 'Move the tracing point inward or outward to create loops, petals, and arcs.' },
]

export function CurvesPage() {
  return (
    <section className="panel page-panel">
      <h1>Mathematical Curves</h1>
      <p className="muted">Explore what happens when one circle rolls around another.</p>
      <div className="catalog-grid curve-grid">
        {curves.map(curve => (
          <Link className="catalog-card catalog-card-active" key={curve.kind} to={`/curves/${curve.kind}`}>
            <span className="module-icon" aria-hidden="true">∿</span>
            <h2>{curve.name}</h2>
            <p>{curve.description}</p>
            <span className="catalog-action">Open experiment <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </div>
    </section>
  )
}
