import { BASE_SPAN } from './engine/escapeTime'
import { DEFAULT_INTERIOR } from './engine/palettes'
import { ORBIT_LIMITS, PATIENCE_LIMITS } from './engine/orbits'
import { RULER_LIMITS } from './geometry/coastlines'
import { BARNSLEY_FERN } from './geometry/ifs'
import type {
  Camera, ChaosMode, Complex, FractalSet, GeometryState, GeometryTab, JourneyId, MandelbrotJuliaState, OrbitsMode, OrbitsState,
} from './types'

export const OVERVIEW_CAMERA: Readonly<Record<FractalSet, Camera>> = {
  mandelbrot: { cx: -0.5, cy: 0, zoom: 1 },
  julia: { cx: 0, cy: 0, zoom: 1 },
}

export const DOUADY_RABBIT: Complex = { re: -0.122561, im: 0.744862 }

export const ITERATION_LIMITS = { min: 10, max: 5000, default: 300 } as const
export const ZOOM_LIMITS = { min: 0.5, max: 5e14 } as const
/** Largest magnitude accepted for camera centres and complex parameters. */
export const COORDINATE_LIMIT = 4

export function defaultMandelbrotJuliaState(): MandelbrotJuliaState {
  return {
    view: 'linked',
    mandelbrot: { ...OVERVIEW_CAMERA.mandelbrot },
    julia: { ...OVERVIEW_CAMERA.julia },
    c: { ...DOUADY_RABBIT },
    iter: ITERATION_LIMITS.default,
    color: 'smooth',
    palette: 'aurora',
    shift: 0,
    interior: DEFAULT_INTERIOR,
    precision: 'f64',
    inspector: false,
    journey: null,
    progress: 1,
    lock: false,
  }
}

/* ---------------------------------------------------------------- Guided Journeys */

export interface Journey {
  id: JourneyId
  name: string
  set: FractalSet
  /** Parameter of Julia journeys. */
  c?: Complex
  from: Camera
  to: Camera
  iter: number
  palette: MandelbrotJuliaState['palette']
  /** Playback duration at `1×`. */
  seconds: number
}

/** The repelling fixed point `z = (1 − √(1 − 4c)) / 2`, a self-similar point of the Julia set's boundary. */
export function alphaFixedPoint(c: Complex): Complex {
  const re = 1 - 4 * c.re
  const im = -4 * c.im
  const modulus = Math.hypot(re, im)
  const rootRe = Math.sqrt((modulus + re) / 2)
  const rootIm = Math.sign(im || 1) * Math.sqrt((modulus - re) / 2)
  return { re: (1 - rootRe) / 2, im: -rootIm / 2 }
}

function juliaJourney(id: JourneyId, name: string, c: Complex, zoom: number, iter: number, palette: Journey['palette']): Journey {
  const target = alphaFixedPoint(c)
  return {
    id, name, set: 'julia', c, iter, palette, seconds: 10,
    from: { ...OVERVIEW_CAMERA.julia },
    to: { cx: Number(target.re.toFixed(6)), cy: Number(target.im.toFixed(6)), zoom },
  }
}

function mandelbrotJourney(id: JourneyId, name: string, to: Camera, iter: number, palette: Journey['palette'], seconds: number): Journey {
  return { id, name, set: 'mandelbrot', from: { ...OVERVIEW_CAMERA.mandelbrot }, to, iter, palette, seconds }
}

export const JOURNEYS: readonly Journey[] = [
  mandelbrotJourney('seahorse', 'Seahorse Valley', { cx: -0.743643887037, cy: 0.131825904205, zoom: 2500 }, 500, 'oceanic', 14),
  mandelbrotJourney('elephant', 'Elephant Valley', { cx: 0.275, cy: 0.006, zoom: 80 }, 400, 'ember', 10),
  mandelbrotJourney('spiral', 'Double Spiral', { cx: -0.745428, cy: 0.113009, zoom: 1200 }, 500, 'aurora', 13),
  mandelbrotJourney('mini', 'Mini Mandelbrot', { cx: -1.7685, cy: 0, zoom: 35 }, 400, 'blue-amber', 10),
  juliaJourney('rabbit', 'Julia Rabbit', DOUADY_RABBIT, 4.5, 300, 'aurora'),
  juliaJourney('dragon', 'Julia Dragon', { re: -0.8, im: 0.156 }, 5, 350, 'ember'),
]

export function journeyById(id: JourneyId): Journey {
  const journey = JOURNEYS.find(candidate => candidate.id === id)
  if (!journey) throw new Error(`Unknown journey ${id}.`)
  return journey
}

/**
 * Exponential zoom with a centre that converges on the destination, so the target stays in frame the whole way:
 * its on-screen offset shrinks linearly to zero.
 */
export function journeyCamera(journey: Journey, progress: number): Camera {
  const { from, to } = journey
  if (progress >= 1) return { ...to }
  const u = Math.max(0, progress)
  const zoom = from.zoom * (to.zoom / from.zoom) ** u
  const weight = (1 - u) * from.zoom / zoom
  return { cx: to.cx + (from.cx - to.cx) * weight, cy: to.cy + (from.cy - to.cy) * weight, zoom }
}

/** The frame of a journey at `progress`, with the journey's own view and coloring. */
export function journeyState(id: JourneyId, progress: number, base = defaultMandelbrotJuliaState()): MandelbrotJuliaState {
  const journey = journeyById(id)
  const camera = journeyCamera(journey, progress)
  return {
    ...base,
    view: journey.set,
    mandelbrot: journey.set === 'mandelbrot' ? camera : base.mandelbrot,
    julia: journey.set === 'julia' ? camera : base.julia,
    c: journey.c ? { ...journey.c } : base.c,
    iter: journey.iter,
    color: 'smooth',
    palette: journey.palette,
    shift: 0,
    precision: 'f64',
    inspector: false,
    journey: id,
    progress,
  }
}

/* ---------------------------------------------------------------- Mandelbrot & Julia presets */

export interface EscapePreset {
  id: string
  name: string
  focus: string
  state: MandelbrotJuliaState
}

function escapePreset(id: string, name: string, focus: string, overrides: Partial<MandelbrotJuliaState> = {}): EscapePreset {
  return { id, name, focus, state: { ...defaultMandelbrotJuliaState(), ...overrides } }
}

function misiurewicz(id: string, name: string, c: Complex, zoom: number): EscapePreset {
  return escapePreset(id, name, 'Mandelbrot near c resembles the Julia set near z = c', {
    mandelbrot: { cx: c.re, cy: c.im, zoom }, c, iter: 400,
  })
}

const SEAHORSE = { cx: -0.743643887037159, cy: 0.131825904205312 }

export const ESCAPE_PRESETS: readonly EscapePreset[] = [
  escapePreset('coursework', 'University Coursework', 'Pick c on the Mandelbrot set and watch its Julia set'),
  escapePreset('fatou-dust', 'Fatou Dust', 'c outside the set gives a disconnected Julia set', { c: { re: 0.36, im: 0.36 } }),
  misiurewicz('misiurewicz-spiral', 'Misiurewicz Spiral', { re: -0.77568377, im: 0.13646737 }, 250),
  misiurewicz('misiurewicz-antenna', 'Misiurewicz Antenna', { re: -0.10109636, im: 0.95628651 }, 150),
  escapePreset('float32-wall', 'Float32 Wall', 'Binary32 coordinates collapse near 10⁶×', {
    view: 'mandelbrot', mandelbrot: { ...SEAHORSE, zoom: 1e6 }, iter: 600, precision: 'f32', inspector: true,
  }),
  escapePreset('float64-wall', 'Float64 Wall', 'Even binary64 runs out near 2 × 10¹⁴× (takes a few seconds)', {
    view: 'mandelbrot', mandelbrot: { ...SEAHORSE, zoom: 2e14 }, iter: 5000, inspector: true,
  }),
  escapePreset('coloring', 'Coloring Comparison', 'One locked frame: B&W, discrete bands, or smooth', {
    view: 'julia', c: { re: -0.8, im: 0.156 }, iter: 350, color: 'discrete', palette: 'ember',
  }),
]

/** Zoom that frames a Julia view around `z = c` at the same world scale as the Mandelbrot camera. */
export function matchedJuliaCamera(state: MandelbrotJuliaState): Camera {
  return { cx: state.c.re, cy: state.c.im, zoom: state.mandelbrot.zoom * BASE_SPAN.julia / BASE_SPAN.mandelbrot }
}

export function isMisiurewiczFrame(state: MandelbrotJuliaState): boolean {
  return ESCAPE_PRESETS.some(preset =>
    preset.id.startsWith('misiurewicz') && preset.state.c.re === state.c.re && preset.state.c.im === state.c.im)
}

/* ---------------------------------------------------------------- Orbits */

export function defaultOrbitsState(mode: OrbitsMode = 'orbit'): OrbitsState {
  const base = { mode, z: { re: 0.8, im: 0.5 }, step: null }
  switch (mode) {
    case 'orbit':
      return { ...base, c: { ...DOUADY_RABBIT }, limit: ORBIT_LIMITS.default }
    case 'complex':
      return { ...base, c: { re: -0.6, im: 0.4 }, limit: ORBIT_LIMITS.default }
    case 'patience':
      return { ...base, c: { re: 0.2501, im: 0 }, limit: PATIENCE_LIMITS.default }
  }
}

/* ---------------------------------------------------------------- Nature & Geometry */

export function defaultGeometryState(tab: GeometryTab = 'coastlines', mode: ChaosMode = 'sierpinski'): GeometryState {
  return {
    tab,
    coast: 'both',
    rulerKm: RULER_LIMITS.default,
    iterations: 3,
    boxCounting: false,
    shape: 'koch',
    grid: 16,
    mode,
    sview: 'compare',
    depth: 5,
    rows: 32,
    vertices: 3,
    ratio: 0.5,
    rule: 'any',
    points: mode === 'fern' ? 40_000 : 20_000,
    seed: mode === 'fern' ? 42 : 7,
    colorMode: 'vertex',
    fern: BARNSLEY_FERN,
  }
}
