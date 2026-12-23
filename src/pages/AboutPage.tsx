import { Link } from 'react-router-dom'
import { newTab } from '../components/newTab'

export function AboutPage() {
  return (
    <section className="panel page-panel about-page">
      <h1>About Graphics Playground</h1>
      <p className="lead">Where mathematics becomes art.</p>
      <p>Graphics Playground grew from an experiment in drawing an epicycloid one point at a time. This browser edition adds epitrochoids and puts the animation, equations, and artwork controls side by side.</p>
      <p>Built by <a href="https://devnull.express" {...newTab}>DevPyTony</a>. Explore the <a href="https://github.com/devpytony/graphics-playground" {...newTab}>source on GitHub</a>.</p>
      <Link className="button button-primary" to="/experiments">Explore the experiments <span aria-hidden="true">→</span></Link>
    </section>
  )
}
