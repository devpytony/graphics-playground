import { Link } from 'react-router-dom'

const available = [
  { title: 'Mathematical Curves', to: '/curves', icon: '∿', description: 'Draw intricate paths with circles in motion.', action: 'Explore curves' },
  { title: 'Rasterization', to: '/rasterization', icon: '▦', description: 'See how lines and shapes become pixels.', action: 'Explore rasterization' },
]

const upcoming = [
  { title: '3D Playground', status: 'Coming next', icon: '◇', description: 'Build a scene from points, edges, and faces.' },
  { title: 'Fractal Explorer', status: 'Planned', icon: '❋', description: 'Discover patterns that repeat across scales.' },
]

export function ExperimentCatalog({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? 'h1' : 'h2'
  const Title = standalone ? 'h2' : 'h3'
  return (
    <section className={standalone ? 'panel page-panel' : 'catalog'} aria-labelledby="experiments-title">
      <div className="section-heading"><Heading id="experiments-title">Experiments</Heading></div>
      {standalone && <p className="muted">Choose an experiment and watch the mathematics take shape.</p>}
      <div className="catalog-grid">
        {available.map(({ title, to, icon, description, action }) => (
          <Link to={to} className="catalog-card catalog-card-active" key={title}>
            <div className="catalog-card-top">
              <span className="module-icon" aria-hidden="true">{icon}</span>
              <span className="mode-label">Available</span>
            </div>
            <Title>{title}</Title>
            <p>{description}</p>
            <span className="catalog-action">{action} <span aria-hidden="true">→</span></span>
          </Link>
        ))}
        {upcoming.map(({ title, status, icon, description }) => (
          <article className="catalog-card" key={title}>
            <div className="catalog-card-top">
              <span className="module-icon" aria-hidden="true">{icon}</span>
              <span className="mode-label mode-label-muted">{status}</span>
            </div>
            <Title>{title}</Title>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </section>
  )
}
