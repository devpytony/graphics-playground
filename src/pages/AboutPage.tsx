import { Link } from 'react-router-dom'

export function AboutPage() {
  return (
    <section className="panel page-panel about-page">
      <h1>About Graphics Playground</h1>
      <p className="lead">Where mathematics becomes art.</p>
      <p>Graphics Playground is a browser laboratory for mathematical art and computer graphics. Its first experiments trace paths made by rolling circles and let you watch each drawing take shape.</p>
      <p>Built by <a href="https://devnull.express">DevPyTony</a>. Explore the <a href="https://github.com/devpytony/graphics-playground">source on GitHub</a>.</p>
      <Link className="button button-primary" to="/curves">Explore the curves <span aria-hidden="true">→</span></Link>
    </section>
  )
}
