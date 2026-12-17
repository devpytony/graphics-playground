import { NavLink } from 'react-router-dom'

type CurveKind = 'epicycloid' | 'epitrochoid'

export function CurvePage({ kind }: { kind: CurveKind }) {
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
        <div className="artwork-stage artwork-placeholder" aria-label="Artwork canvas" />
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
