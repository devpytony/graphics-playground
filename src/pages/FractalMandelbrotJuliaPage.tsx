import { FractalHeading } from '../modules/fractals/components/FractalNav'
import '../modules/fractals/components/fractals.css'

export function FractalMandelbrotJuliaPage() {
  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <FractalHeading workbench="mandelbrotJulia" />
    </section>
  )
}
