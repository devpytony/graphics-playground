import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { curatedPresets } from '../modules/curves/presets'
import { curveUrl } from '../modules/curves/sharing'
import { LazyFractalCatalogPreview } from '../modules/fractals/components/LazyFractalShowcasePreviews'
import type { FractalCatalogCard } from '../modules/fractals/components/FractalShowcasePreviews'
import { LazyCubeWavePreview, LazyThreeDCatalogPreview } from '../modules/graphics3d/components/LazyShowcasePreviews'
import type { ThreeDCatalogWorkbench } from '../modules/graphics3d/components/ThreeDShowcasePreviews'
import { RasterPreviewCanvas } from '../modules/rasterization/components/RasterPreviewCanvas'
import { createRasterScene } from '../modules/rasterization/rendering/scene'
import { defaultLineClippingShareConfig, defaultLineDrawingShareConfig } from '../modules/rasterization/sharing'
import '../styles/home.css'

interface ExperimentCard {
  name: string
  description: string
  href: string
  artwork: ReactNode
  /** Spans the whole row of its section. */
  featured?: boolean
}

const curveTypes = {
  epicycloid: { name: 'Epicycloid', description: 'Trace a point on the rim of a circle as it rolls around another circle.' },
  epitrochoid: { name: 'Epitrochoid', description: 'Move the tracing point inward or outward to create loops, petals, and arcs.' },
}

const curveCards: ExperimentCard[] = (['epicycloid', 'epitrochoid'] as const).map(kind => {
  const preset = curatedPresets.find(candidate => candidate.config.kind === kind)
  if (!preset) throw new Error(`Missing curated preset for ${kind}.`)
  const { config } = preset
  const plan = createSamplingPlan(config)
  const range = { start: 0, end: plan.totalSteps ?? plan.samplesPerRevolution }
  return {
    ...curveTypes[kind],
    href: curveUrl(config),
    artwork: (
      <div className="artwork-stage curve-catalog-artwork" aria-hidden="true">
        <CurveCanvas config={config} plan={plan} range={range} label={`${preset.name} artwork`} showPoint={false} />
      </div>
    ),
  }
})

const rasterCards: ExperimentCard[] = [
  {
    name: 'Line Drawing',
    href: '/rasterization/line-drawing',
    description: 'Follow Bresenham’s integer decisions from one cell to the next.',
    artwork: rasterArtwork('The Staircase', createRasterScene(defaultLineDrawingShareConfig())),
  },
  {
    name: 'Line Clipping',
    href: '/rasterization/line-clipping',
    description: 'Cut a segment to a rectangle or a convex window, one boundary at a time.',
    artwork: rasterArtwork('Clipped — Both Outside', createRasterScene(defaultLineClippingShareConfig())),
  },
]

const threeDWorkbenches: { workbench: ThreeDCatalogWorkbench; name: string; preview: string; description: string }[] = [
  {
    workbench: 'transforms',
    name: 'Cube & Transforms',
    preview: 'University Assignment',
    description: 'Rotate, scale, and move a cube, then see why the order of transforms matters.',
  },
  {
    workbench: 'camera',
    name: 'Camera & Projection',
    preview: 'Camera Inspector',
    description: 'Follow each vertex onto the projection plane and the screen.',
  },
  {
    workbench: 'visibility',
    name: 'Visibility & Rasterization',
    preview: 'Depth Buffer',
    description: 'See which faces survive culling, which pixels a triangle owns, and what the depth buffer keeps.',
  },
  {
    workbench: 'pipeline',
    name: 'Rendering Pipeline',
    preview: 'Vertex to Pixel',
    description: 'Trace one vertex through every stage, from local space to a single pixel.',
  },
]

const threeDCards: ExperimentCard[] = [
  ...threeDWorkbenches.map(({ workbench, name, preview, description }) => ({
    name,
    description,
    href: `/3d/${workbench}`,
    artwork: (
      <div className="artwork-stage curve-catalog-artwork three-d-catalog-artwork" aria-hidden="true">
        <LazyThreeDCatalogPreview workbench={workbench} label={`${preview} artwork`} />
      </div>
    ),
  })),
  {
    name: '3D Compositions',
    description: 'Animate hundreds of cubes as waves, tunnels, helices, and exploding grids, all on the same software renderer.',
    href: '/3d/scenes',
    featured: true,
    artwork: (
      <div className="artwork-stage curve-catalog-artwork three-d-catalog-artwork three-d-featured-artwork" aria-hidden="true">
        <LazyCubeWavePreview label="Cube Wave artwork" />
      </div>
    ),
  },
]

const fractalCards: ExperimentCard[] = ([
  {
    card: 'mandelbrot-julia',
    name: 'Mandelbrot & Julia',
    href: '/fractals/mandelbrot-julia',
    preview: 'University Coursework',
    description: 'Pick c on the Mandelbrot set, watch its Julia set, take guided zooms, and find where floating point breaks.',
    featured: true,
  },
  {
    card: 'orbits',
    name: 'Complex Plane & Orbits',
    href: '/fractals/orbits',
    preview: 'Orbit Spiral',
    description: 'Turn, square, and iterate complex numbers, then test your patience at the cusp.',
  },
  {
    card: 'geometry',
    name: 'Nature & Geometry',
    href: '/fractals/geometry',
    preview: 'Barnsley Fern',
    description: 'Measure coastlines, grow Koch snowflakes and ferns, and build one triangle three ways.',
  },
] satisfies { card: FractalCatalogCard; name: string; href: string; preview: string; description: string; featured?: boolean }[])
  .map(({ card, preview, ...rest }) => ({
    ...rest,
    artwork: (
      <div
        className={`artwork-stage curve-catalog-artwork fractal-catalog-artwork${card === 'mandelbrot-julia' ? ' fractal-featured-artwork' : ''}`}
        aria-hidden="true"
      >
        <LazyFractalCatalogPreview card={card} label={`${preview} artwork`} />
      </div>
    ),
  }))

const families = [
  {
    id: 'curves',
    icon: '∿',
    title: 'Mathematical Curves',
    description: 'Explore what happens when one circle rolls around another.',
    cards: curveCards,
  },
  {
    id: 'rasterization',
    icon: '▦',
    title: 'Rasterization',
    description: 'See how continuous lines become pixels and how a window decides what stays visible.',
    cards: rasterCards,
  },
  {
    id: '3d',
    icon: '◇',
    title: '3D Graphics',
    description: 'Build a cube from vertices, edges, and faces, then follow it through the camera to the screen.',
    cards: threeDCards,
  },
  {
    id: 'fractals',
    icon: '❋',
    title: 'Fractal Explorer',
    description: 'See how one small rule repeats across scales, and where computers run out of precision.',
    cards: fractalCards,
  },
]

function rasterArtwork(previewName: string, scene: ReturnType<typeof createRasterScene>) {
  return (
    <div className="artwork-stage curve-catalog-artwork raster-catalog-artwork" aria-hidden="true">
      <RasterPreviewCanvas scene={scene} label={`${previewName} artwork`} />
    </div>
  )
}

export function ExperimentsPage() {
  return (
    <section className="panel page-panel experiments-page" aria-labelledby="experiments-page-title">
      <div>
        <h1 id="experiments-page-title">Experiments</h1>
        <p className="muted">Choose an experiment and watch the mathematics take shape.</p>
      </div>
      {families.map(family => (
        <section className="experiment-family" id={family.id} key={family.id} aria-labelledby={`${family.id}-title`}>
          <div className="experiment-family-heading">
            <h2 id={`${family.id}-title`}>
              <span className="module-icon" aria-hidden="true">{family.icon}</span>
              {family.title}
            </h2>
            <p className="muted">{family.description}</p>
          </div>
          <div className="catalog-grid curve-grid curve-catalog">
            {family.cards.map(card => (
              <Link
                className={`catalog-card catalog-card-active curve-catalog-card${card.featured ? ' featured-catalog-card' : ''}`}
                key={card.href}
                to={card.href}
              >
                {card.artwork}
                <h3>{card.name}</h3>
                <p>{card.description}</p>
                <span className="catalog-action">Open experiment <span aria-hidden="true">→</span></span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </section>
  )
}
