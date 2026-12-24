import { useEffect, useMemo, useState } from 'react'
import type { ShowcaseCycleController } from '../../graphics3d/playback/showcaseCycle'
import { barnsleyFern, chaosGame } from '../geometry/ifs'
import { defaultGeometryState, defaultMandelbrotJuliaState } from '../presets'
import type { FractalShowcase } from '../showcase'
import type { Camera, FractalSet, GeometryState, MandelbrotJuliaState } from '../types'
import { EscapeCanvas } from './EscapeCanvas'
import { ChaosCanvas, FernCanvas, KochCanvas } from './GeometryStage'
import { escapeScene } from './MandelbrotJuliaStage'
import { PaintCanvas } from './PaintCanvas'
import { createValueStore, type ValueStore } from './valueStore'
import './fractalPreview.css'

/** Overviews in wide, short artwork boxes are zoomed out a little to keep each whole set. */
function previewCamera(camera: Camera, wide: boolean): Camera {
  return wide && camera.zoom === 1 ? { ...camera, zoom: 0.75 } : camera
}

function EscapeView({ state, set, label, shift, wide }: {
  state: MandelbrotJuliaState
  set: FractalSet
  label: string
  shift?: ValueStore
  wide: boolean
}) {
  const scene = escapeScene(state, set)
  return (
    <EscapeCanvas
      scene={{ ...scene, camera: previewCamera(scene.camera, wide) }}
      coloring={{ mode: state.color, palette: state.palette, shift: state.shift, interior: state.interior }}
      shift={shift}
      marker={state.view === 'linked' && set === 'mandelbrot' ? { point: state.c } : null}
      role="img"
      aria-label={label}
    />
  )
}

/** Palette phase follows one showcase cycle: `0 → 1` returns to the curated frame. */
function useCycleShift(initial: number, cycle: ShowcaseCycleController | null | undefined, seconds: number) {
  const [shift] = useState(() => createValueStore(initial))
  useEffect(() => {
    if (!cycle) return
    const update = () => shift.set((initial + cycle.getSnapshot().t / seconds) % 1)
    update()
    return cycle.subscribe(update)
  }, [cycle, shift, initial, seconds])
  return cycle ? shift : undefined
}

function EscapePreview({ state, label, cycle, cycleSeconds, wideLinked = false }: {
  state: MandelbrotJuliaState
  label: string
  cycle?: ShowcaseCycleController | null
  cycleSeconds: number
  /** Whether each half of a linked preview is wider than it is tall. */
  wideLinked?: boolean
}) {
  const shift = useCycleShift(state.shift, cycle, cycleSeconds)
  if (state.view !== 'linked') {
    return <div className="fractal-preview"><EscapeView state={state} set={state.view} label={label} shift={shift} wide /></div>
  }
  return (
    <div className="fractal-preview fractal-preview-linked">
      <EscapeView state={state} set="mandelbrot" label={label} shift={shift} wide={wideLinked} />
      <EscapeView state={state} set="julia" label={`${label} (Julia)`} shift={shift} wide={wideLinked} />
    </div>
  )
}

function GeometryPreview({ state, label }: { state: GeometryState; label: string }) {
  const run = useMemo(() => state.tab !== 'chaos' ? null : state.mode === 'fern'
    ? barnsleyFern(state.fern, state.points, state.seed)
    : chaosGame({ vertices: state.vertices, ratio: state.ratio, rule: state.rule, points: state.points, seed: state.seed }), [state])
  let canvas
  if (!run) canvas = <KochCanvas iterations={state.iterations} label={label} />
  else if (state.mode === 'fern') canvas = <FernCanvas run={run} shown={state.points} label={label} />
  else canvas = <ChaosCanvas run={run} shown={state.points} vertices={state.vertices} colorMode={state.colorMode} label={label} />
  return <div className="fractal-preview">{canvas}</div>
}

export function FractalShowcasePreview({ showcase, label, cycle, cycleSeconds = 5 }: {
  showcase: FractalShowcase
  label: string
  cycle?: ShowcaseCycleController | null
  cycleSeconds?: number
}) {
  const { preview } = showcase
  if (preview.kind === 'escape') return <EscapePreview state={preview.state} label={label} cycle={cycle} cycleSeconds={cycleSeconds} />
  return <GeometryPreview state={preview.state} label={label} />
}

/** Orbits spiralling into an attracting fixed point near the period-3 bulb. */
function OrbitSpiral({ label }: { label: string }) {
  return (
    <PaintCanvas
      role="img"
      aria-label={label}
      paint={(context, size) => {
        // Three parameters inside the main cardioid, so every orbit spirals inward.
        const spirals: [number, number, string][] = [[-0.118, 0.63, '#85cefa'], [0.27, 0.42, '#ffc284'], [-0.45, 0.52, '#d7bcff']]
        const orbits = spirals.map(([cr, ci, color]) => {
          let [x, y] = [0, 0]
          const points = Array.from({ length: 160 }, () => {
            [x, y] = [x * x - y * y + cr, 2 * x * y + ci]
            return [x, y] as const
          })
          return { points, color }
        })
        const all = orbits.flatMap(orbit => orbit.points)
        const [minX, maxX] = [Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[0]))]
        const [minY, maxY] = [Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[1]))]
        const scale = Math.min((size.width - 24) / (maxX - minX), (size.height - 24) / (maxY - minY))
        const toX = (value: number) => size.width / 2 + (value - (minX + maxX) / 2) * scale
        const toY = (value: number) => size.height / 2 - (value - (minY + maxY) / 2) * scale
        for (const { points, color } of orbits) {
          context.strokeStyle = color
          context.globalAlpha = 0.45
          context.beginPath()
          points.forEach(([x, y], index) => index ? context.lineTo(toX(x), toY(y)) : context.moveTo(toX(x), toY(y)))
          context.stroke()
          context.globalAlpha = 1
          context.fillStyle = color
          for (const [x, y] of points) context.fillRect(toX(x) - 1.5, toY(y) - 1.5, 3, 3)
        }
      }}
    />
  )
}

export type FractalCatalogCard = 'mandelbrot-julia' | 'orbits' | 'geometry'

export function FractalCatalogPreview({ card, label }: { card: FractalCatalogCard; label: string }) {
  const [coursework] = useState(defaultMandelbrotJuliaState)
  const [fern] = useState(() => defaultGeometryState('chaos', 'fern'))
  if (card === 'mandelbrot-julia') return <EscapePreview state={coursework} label={label} cycleSeconds={5} wideLinked />
  if (card === 'geometry') return <GeometryPreview state={fern} label={label} />
  return <div className="fractal-preview"><OrbitSpiral label={label} /></div>
}
