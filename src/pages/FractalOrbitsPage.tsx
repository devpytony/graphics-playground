import { FractalHeading } from '../modules/fractals/components/FractalNav'
import '../modules/fractals/components/fractals.css'

export function FractalOrbitsPage() {
  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <FractalHeading workbench="orbits" />
    </section>
  )
}
