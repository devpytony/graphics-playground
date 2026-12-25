import { Link } from 'react-router-dom'
import { newTab } from '../components/newTab'

export function AboutPage() {
  return (
    <section className="panel page-panel about-page">
      <h1>About Graphics Playground</h1>
      <p className="lead">Where mathematics becomes art.</p>
      <p>Graphics Playground grew from an experiment in drawing an epicycloid one point at a time. It now has four families of experiments. Each shows the animation, the mathematics and the controls side by side, and you can share any scene as a link.</p>
      <p><strong>Mathematical Curves</strong> trace epicycloids and epitrochoids as one circle rolls around another. <strong>Rasterization</strong> shows how Bresenham’s algorithm turns a line into pixels, and how Cohen–Sutherland and Cyrus–Beck clip a line to a rectangle or a convex window, one step at a time. <strong>3D Graphics</strong> follows a cube through transforms, the camera, visibility, and rasterization on a small software renderer written for the browser, and ends with animated compositions of hundreds of cubes. <strong>Fractal Explorer</strong> links the Mandelbrot set to its Julia sets, follows orbits on the complex plane, shows where floating point runs out, and measures coastlines, snowflakes, and ferns that repeat across scales.</p>
      <p>Built by <a href="https://devnull.express" {...newTab}>DevPyTony</a>. Explore the <a href="https://github.com/devpytony/graphics-playground" {...newTab}>source on GitHub</a>.</p>
      <Link className="button button-primary" to="/experiments">Explore the experiments <span aria-hidden="true">→</span></Link>
    </section>
  )
}
