import { Link } from 'react-router-dom'

const planned = [
  { title: 'Rasterization', status: 'Coming next', icon: '▦', description: 'See how lines and shapes become pixels.' },
  { title: '3D Playground', status: 'Planned', icon: '◇', description: 'Build a scene from points, edges, and faces.' },
  { title: 'Fractal Explorer', status: 'Planned', icon: '❋', description: 'Discover patterns that repeat across scales.' },
]

export function ExperimentCatalog() {
  return (
    <section className="catalog" aria-labelledby="experiments-title">
      <div className="section-heading"><h2 id="experiments-title">Experiments</h2></div>
      <div className="catalog-grid">
        <Link to="/curves" className="catalog-card catalog-card-active">
          <div className="catalog-card-top">
            <span className="module-icon" aria-hidden="true">∿</span>
            <span className="mode-label">Available</span>
          </div>
          <h3>Mathematical Curves</h3>
          <p>Draw intricate paths with circles in motion.</p>
          <span className="catalog-action">Explore curves <span aria-hidden="true">→</span></span>
        </Link>
        {planned.map(({ title, status, icon, description }) => (
          <article className="catalog-card" key={title}>
            <div className="catalog-card-top">
              <span className="module-icon" aria-hidden="true">{icon}</span>
              <span className="mode-label mode-label-muted">{status}</span>
            </div>
            <h3>{title}</h3>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </section>
  )
}
