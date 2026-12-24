import { NavLink } from 'react-router-dom'
import { THREE_D_ROUTES, type ThreeDWorkbench } from '../sharing'

export const THREE_D_TITLES: Record<ThreeDWorkbench, string> = {
  transforms: 'Cube & Transforms',
  camera: 'Camera & Projection',
  visibility: 'Visibility & Rasterization',
  pipeline: 'Rendering Pipeline',
  scenes: '3D Compositions',
}

const TABS: Record<ThreeDWorkbench, string> = {
  transforms: 'Transforms',
  camera: 'Camera',
  visibility: 'Visibility',
  pipeline: 'Pipeline',
  scenes: 'Scenes',
}

const WORKBENCHES = Object.keys(THREE_D_ROUTES) as ThreeDWorkbench[]

/** Workbench heading with the five-tab switcher; tabs always open the target's curated default preset. */
export function ThreeDHeading({ workbench }: { workbench: ThreeDWorkbench }) {
  return (
    <div className="panel-heading">
      <h1 id="workbench-title">{THREE_D_TITLES[workbench]}</h1>
      <nav className="curve-nav three-d-nav" aria-label="3D Graphics workbenches">
        {WORKBENCHES.map(id => <NavLink key={id} to={THREE_D_ROUTES[id]}>{TABS[id]}</NavLink>)}
      </nav>
    </div>
  )
}
