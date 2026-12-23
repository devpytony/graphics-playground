import { Link } from 'react-router-dom'
import { RasterPreviewCanvas } from '../modules/rasterization/components/RasterPreviewCanvas'
import { createRasterScene } from '../modules/rasterization/rendering/scene'
import { defaultLineClippingShareConfig, defaultLineDrawingShareConfig } from '../modules/rasterization/sharing'
import '../styles/home.css'

const workbenches = [
  {
    name: 'Line Drawing',
    href: '/rasterization/line-drawing',
    previewName: 'The Staircase',
    description: 'Follow Bresenham’s integer decisions from one cell to the next.',
    scene: createRasterScene(defaultLineDrawingShareConfig()),
  },
  {
    name: 'Line Clipping',
    href: '/rasterization/line-clipping',
    previewName: 'Clipped — Both Outside',
    description: 'Cut a segment to a rectangle or a convex window, one boundary at a time.',
    scene: createRasterScene(defaultLineClippingShareConfig()),
  },
]

export function RasterizationPage() {
  return (
    <section className="panel page-panel">
      <h1>Rasterization</h1>
      <p className="muted">See how continuous lines become pixels and how a window decides what stays visible.</p>
      <div className="catalog-grid curve-grid curve-catalog">
        {workbenches.map(workbench => (
          <Link className="catalog-card catalog-card-active curve-catalog-card" key={workbench.href} to={workbench.href}>
            <div className="artwork-stage curve-catalog-artwork raster-catalog-artwork" aria-hidden="true">
              <RasterPreviewCanvas scene={workbench.scene} label={`${workbench.previewName} artwork`} />
            </div>
            <h2>{workbench.name}</h2>
            <p>{workbench.description}</p>
            <span className="catalog-action">Open experiment <span aria-hidden="true">→</span></span>
          </Link>
        ))}
      </div>
    </section>
  )
}
