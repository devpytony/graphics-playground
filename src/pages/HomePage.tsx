import { Link } from 'react-router-dom'
import { ExperimentCatalog } from '../components/ExperimentCatalog'

export function HomePage() {
  return (
    <>
      <details className="disclosure home-intro">
        <summary>About the project <span>· Where mathematics becomes art.</span></summary>
        <p>Explore mathematical curves, watch them take shape, and turn them into artwork of your own.</p>
      </details>
      <section className="panel live-panel" aria-labelledby="live-title">
        <div className="panel-heading">
          <h2 id="live-title"><span className="status-dot" />Live experiment</h2>
          <Link className="button button-primary" to="/curves/epitrochoid">Open experiment <span aria-hidden="true">↗</span></Link>
        </div>
        <Link className="artwork-stage artwork-placeholder" to="/curves/epitrochoid" aria-label="Open the epitrochoid experiment" />
      </section>
      <ExperimentCatalog />
    </>
  )
}
