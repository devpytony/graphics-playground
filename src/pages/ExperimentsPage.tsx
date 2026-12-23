import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { UpcomingExperimentCards } from '../components/ExperimentCatalog'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { curatedPresets } from '../modules/curves/presets'
import { curveUrl } from '../modules/curves/sharing'
import { RasterPreviewCanvas } from '../modules/rasterization/components/RasterPreviewCanvas'
import { createRasterScene } from '../modules/rasterization/rendering/scene'
import { defaultLineClippingShareConfig, defaultLineDrawingShareConfig } from '../modules/rasterization/sharing'
import '../styles/home.css'

interface ExperimentCard {
  name: string
  description: string
  href: string
  artwork: ReactNode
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
              <Link className="catalog-card catalog-card-active curve-catalog-card" key={card.href} to={card.href}>
                {card.artwork}
                <h3>{card.name}</h3>
                <p>{card.description}</p>
                <span className="catalog-action">Open experiment <span aria-hidden="true">→</span></span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <section className="experiment-family" id="coming-next" aria-labelledby="coming-next-title">
        <div className="experiment-family-heading">
          <h2 id="coming-next-title">Coming next</h2>
          <p className="muted">More experiments are on the way.</p>
        </div>
        <div className="catalog-grid curve-grid">
          <UpcomingExperimentCards />
        </div>
      </section>
    </section>
  )
}
