import { NavLink } from 'react-router-dom'
import { FRACTAL_ROUTES } from '../sharing'

export type FractalWorkbench = keyof typeof FRACTAL_ROUTES

export const FRACTAL_TITLES: Record<FractalWorkbench, string> = {
  mandelbrotJulia: 'Mandelbrot & Julia',
  orbits: 'Complex Plane & Orbits',
  geometry: 'Nature & Geometry',
}

const TABS: Record<FractalWorkbench, string> = {
  mandelbrotJulia: 'Mandelbrot & Julia',
  orbits: 'Orbits',
  geometry: 'Geometry',
}

/** Workbench heading with the three-tab switcher; tabs always open the target's curated default. */
export function FractalHeading({ workbench }: { workbench: FractalWorkbench }) {
  return (
    <div className="panel-heading">
      <h1 id="workbench-title">{FRACTAL_TITLES[workbench]}</h1>
      <nav className="curve-nav fractal-nav" aria-label="Fractal Explorer workbenches">
        {(Object.keys(TABS) as FractalWorkbench[]).map(id => (
          <NavLink key={id} to={FRACTAL_ROUTES[id]} end>{TABS[id]}</NavLink>
        ))}
      </nav>
    </div>
  )
}
