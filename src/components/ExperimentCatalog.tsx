import { Link } from 'react-router-dom'

const available = [
  { title: 'Mathematical Curves', to: '/experiments#curves', icon: '∿', description: 'Draw intricate paths with circles in motion.', action: 'Explore curves' },
  { title: 'Rasterization', to: '/experiments#rasterization', icon: '▦', description: 'See how lines and shapes become pixels.', action: 'Explore rasterization' },
  { title: '3D Graphics', to: '/experiments#3d', icon: '◇', description: 'Follow a cube from vertices to pixels.', action: 'Explore 3D graphics' },
]

const upcoming = [
  { title: 'Fractal Explorer', status: 'Coming next', icon: '❋', description: 'Discover patterns that repeat across scales.' },
]

export function UpcomingExperimentCards() {
  return upcoming.map(({ title, status, icon, description }) => (
    <article className="catalog-card" key={title}>
      <div className="catalog-card-top">
        <span className="module-icon" aria-hidden="true">{icon}</span>
        <span className="mode-label mode-label-muted">{status}</span>
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </article>
  ))
}

export function ExperimentCatalog() {
  return (
    <section className="catalog" aria-labelledby="experiments-title">
      <div className="section-heading"><h2 id="experiments-title">Experiments</h2></div>
      <div className="catalog-grid">
        {available.map(({ title, to, icon, description, action }) => (
          <Link to={to} className="catalog-card catalog-card-active" key={title}>
            <div className="catalog-card-top">
              <span className="module-icon" aria-hidden="true">{icon}</span>
              <span className="mode-label">Available</span>
            </div>
            <h3>{title}</h3>
            <p>{description}</p>
            <span className="catalog-action">{action} <span aria-hidden="true">→</span></span>
          </Link>
        ))}
        <UpcomingExperimentCards />
      </div>
    </section>
  )
}
