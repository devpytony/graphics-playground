import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { ExperimentCatalog } from '../components/ExperimentCatalog'
import { useCurveAnimation, useReducedMotion } from '../components/useCurveAnimation'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import { curatedPresets } from '../modules/curves/presets'
import { curveUrl } from '../modules/curves/sharing'
import { LazyFractalShowcasePreview } from '../modules/fractals/components/LazyFractalShowcasePreviews'
import { escapeShowcaseSettings, homeFractalShowcases } from '../modules/fractals/showcase'
import { LazyCompositionPreview } from '../modules/graphics3d/components/LazyShowcasePreviews'
import { useViewportWidth } from '../modules/graphics3d/components/useViewportWidth'
import { ShowcaseCycleController, type ShowcaseCyclePhase } from '../modules/graphics3d/playback/showcaseCycle'
import { THREE_D_SHOWCASE_CYCLE_MS, compositionSettings, homeThreeDShowcases } from '../modules/graphics3d/showcase'
import { RasterPreviewCanvas } from '../modules/rasterization/components/RasterPreviewCanvas'
import { StepPlaybackController, type StepPlaybackSnapshot } from '../modules/rasterization/playback/stepController'
import { rasterShowcases } from '../modules/rasterization/showcase'
import '../styles/home.css'

const finishedDwell = 1650

const [aurora, goldenOrbit, sakura, prism] = curatedPresets.slice(0, 4).map(preset => ({
  kind: 'curve' as const,
  ...preset,
  category: preset.config.kind === 'epicycloid' ? 'Epicycloid' : 'Epitrochoid',
  plan: createSamplingPlan(preset.config),
  href: curveUrl(preset.config),
}))
const [stringArt, trapezoidClip] = rasterShowcases.map(showcase => ({ kind: 'raster' as const, ...showcase }))
const [cubeWave, infiniteTunnel] = homeThreeDShowcases.map(showcase => ({ kind: 'three-d' as const, ...showcase }))
const [seahorse, juliaSpiral] = homeFractalShowcases.map(showcase => ({ kind: 'fractal' as const, ...showcase }))
const featured = [aurora, seahorse, cubeWave, stringArt, goldenOrbit, juliaSpiral, infiniteTunnel, trapezoidClip, sakura, prism]

type Showcase = (typeof featured)[number]
type RasterItem = Extract<Showcase, { kind: 'raster' }>
type CycleItem = Extract<Showcase, { kind: 'three-d' | 'fractal' }>

const FRACTAL_SHOWCASE_CYCLE_MS = 5000

function subscribeVisibility(listener: () => void) {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

function isVisible() {
  return !document.hidden
}

function subscribeNothing() {
  return () => {}
}

function noSnapshot(): StepPlaybackSnapshot | null {
  return null
}

function noPhase(): ShowcaseCyclePhase | null {
  return null
}

function useRasterPlayback(item: RasterItem | null, startPlaying: boolean, visible: boolean) {
  // Each Rasterization item gets a fresh controller; it animates only if the showcase was playing when it appeared.
  const controller = useMemo(() => item && StepPlaybackController.withBrowserClock(
    item.scene.maxStep, item.stepsPerSecond, startPlaying && item.scene.maxStep > 0 ? 0 : undefined,
  ), [item])
  const state = useSyncExternalStore(controller?.subscribe ?? subscribeNothing, controller?.getSnapshot ?? noSnapshot)

  useEffect(() => () => controller?.dispose(), [controller])
  useEffect(() => controller?.setHidden(!visible), [controller, visible])

  return { controller, state }
}

function useCyclePlayback(item: CycleItem | null, startPlaying: boolean, visible: boolean) {
  // Each 3D or fractal item runs one timed cycle on a fresh clock; React only follows its phase, the canvas reads `t`.
  const controller = useMemo(() => item && ShowcaseCycleController.withBrowserClock(
    (item.kind === 'three-d' ? THREE_D_SHOWCASE_CYCLE_MS : FRACTAL_SHOWCASE_CYCLE_MS) / 1000,
    { stillTime: item.kind === 'three-d' ? item.stillTime : 0, playing: startPlaying },
  ), [item])
  const phase = useSyncExternalStore(controller?.subscribe ?? subscribeNothing, controller ? () => controller.getSnapshot().phase : noPhase)

  useEffect(() => () => controller?.dispose(), [controller])
  useEffect(() => controller?.setHidden(!visible), [controller, visible])

  return { controller, phase }
}

function LiveExperimentPreview() {
  const [activeIndex, setActiveIndex] = useState(0)
  const [playback, setPlayback] = useState<'automatic' | 'paused' | 'playing'>('automatic')
  const visible = useSyncExternalStore(subscribeVisibility, isVisible, () => true)
  const reducedMotion = useReducedMotion()
  const item = featured[activeIndex]
  const shouldPlay = reducedMotion ? playback === 'playing' : playback !== 'paused'
  const viewportWidth = useViewportWidth()
  const curveItem = item.kind === 'curve' ? item : null
  const threeDItem = item.kind === 'three-d' ? item : null
  const fractalItem = item.kind === 'fractal' ? item : null
  const curve = useCurveAnimation(curveItem?.plan ?? aurora.plan, curveItem !== null)
  const raster = useRasterPlayback(item.kind === 'raster' ? item : null, !reducedMotion && shouldPlay, visible)
  const cycle = useCyclePlayback(threeDItem ?? fractalItem, !reducedMotion && shouldPlay, visible)
  const player = curveItem ? curve.controller : raster.controller ?? cycle.controller
  const phase = curveItem ? curve.state.phase : raster.state?.phase ?? cycle.phase ?? 'completed'
  const canPause = shouldPlay && !(reducedMotion && phase === 'completed')
  const running = threeDItem || fractalItem ? 'Animating' : item.kind === 'raster' && item.category === 'Line Clipping' ? 'Clipping' : 'Drawing'
  const phaseLabel = phase === 'completed' ? 'Finished' : phase === 'running' ? running : 'Paused'
  const settings = item.kind === 'raster' ? item.settings
    : threeDItem ? compositionSettings(threeDItem.state, viewportWidth)
      : fractalItem?.preview.kind === 'escape' ? escapeShowcaseSettings(fractalItem.preview.state) : []

  useLayoutEffect(() => {
    // A curve reached with Next preview while paused is shown complete instead of starting to draw.
    if (curveItem && !reducedMotion && !shouldPlay) curve.controller.configure(curveItem.plan, 'complete')
  }, [curve.controller, curveItem])

  useEffect(() => {
    // Hidden tabs suspend both animation clocks. Resume from the retained frame.
    if (visible && shouldPlay && phase === 'paused') player?.play()
  }, [player, shouldPlay, phase, visible])

  useEffect(() => {
    if (!visible || reducedMotion || !shouldPlay || phase !== 'completed') return

    const timer = window.setTimeout(() => {
      if (isVisible()) setActiveIndex(index => (index + 1) % featured.length)
    }, finishedDwell)
    return () => window.clearTimeout(timer)
  }, [activeIndex, reducedMotion, shouldPlay, phase, visible])

  function togglePreview() {
    if (canPause) {
      setPlayback('paused')
      player?.pause()
    } else {
      setPlayback('playing')
      if (reducedMotion || phase !== 'completed') player?.play()
    }
  }

  function nextPreview() {
    setActiveIndex(index => (index + 1) % featured.length)
  }

  return (
    <section className="panel live-panel" aria-labelledby="live-title">
      <div className="panel-heading">
        <h2 id="live-title"><span className="status-dot" aria-hidden="true" />Live experiment</h2>
        <Link className="button button-primary" to={item.href}>Open experiment <span aria-hidden="true">↗</span></Link>
      </div>
      <div className="live-workbench">
        <Link className="artwork-stage live-artwork" to={item.href} aria-label={`Open ${item.name} in ${item.category}`}>
          {curveItem ? (
            <CurveCanvas
              config={curveItem.config} plan={curveItem.plan} range={curve.state.range} label={`${item.name} artwork`}
              showPoint={phase === 'running' || phase === 'paused'}
            />
          ) : item.kind === 'raster' ? (
            <RasterPreviewCanvas scene={item.scene} step={raster.state?.step} label={`${item.name} artwork`} />
          ) : threeDItem ? (
            <LazyCompositionPreview showcase={threeDItem} label={`${item.name} artwork`} cycle={cycle.controller} />
          ) : fractalItem && (
            <LazyFractalShowcasePreview
              key={fractalItem.id} showcase={fractalItem} label={`${item.name} artwork`} cycle={cycle.controller}
              cycleSeconds={FRACTAL_SHOWCASE_CYCLE_MS / 1000}
            />
          )}
        </Link>
        <div className="live-parameters">
          <div className="live-preset">
            <p className="live-curve-kind">{item.category}</p>
            <h3>{item.name}</h3>
          </div>
          <dl className="live-settings">
            {curveItem ? (
              <>
                <div><dt>Fixed radius <var>R</var></dt><dd>{curveItem.config.geometry.R}</dd></div>
                <div><dt>Rolling radius <var>r</var></dt><dd>{curveItem.config.geometry.r}</dd></div>
                <div><dt>Tracing ratio <var>d/r</var></dt><dd>{curveItem.config.geometry.ratio}</dd></div>
                <div>
                  <dt>Revolutions</dt>
                  <dd>{(curveItem.plan.totalSteps ?? curveItem.plan.samplesPerRevolution) / curveItem.plan.samplesPerRevolution}</dd>
                </div>
              </>
            ) : settings.map(({ label, value }) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <div className="live-preview-controls">
            <p className="live-phase">{phaseLabel}</p>
            <div className="live-preview-actions">
              <button type="button" className="button" onClick={togglePreview}>{canPause ? 'Pause preview' : 'Play preview'}</button>
              <button type="button" className="button" onClick={nextPreview}>Next preview</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function HomePage() {
  return (
    <>
      <details className="disclosure home-intro">
        <summary>About the project <span>· Where mathematics becomes art.</span></summary>
        <p>Explore mathematical curves, see how lines become pixels, follow a cube from vertices to the screen, and zoom into fractals. Watch each experiment take shape, and turn curves and fractals into artwork of your own.</p>
      </details>
      <LiveExperimentPreview />
      <ExperimentCatalog />
    </>
  )
}
