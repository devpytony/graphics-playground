import type { BoxShape } from './geometry/boxCounting'
import type { FernMap, VertexRule } from './geometry/ifs'

export type FractalSet = 'mandelbrot' | 'julia'

/** IEEE-754 format used for both pixel coordinates and every orbit operation. */
export type Precision = 'f64' | 'f32'

export type ColorMode = 'bw' | 'discrete' | 'smooth'

export type PaletteId = 'oceanic' | 'blue-amber' | 'aurora' | 'ember' | 'monochrome'

export interface Complex {
  re: number
  im: number
}

export interface Camera {
  cx: number
  cy: number
  /** `1` shows the set's base span horizontally. */
  zoom: number
}

export interface FrameSize {
  width: number
  height: number
}

/** Everything that decides the escape values of a frame; colors are applied separately. */
export interface EscapeScene {
  set: FractalSet
  camera: Camera
  /** Julia parameter; ignored for Mandelbrot, whose parameter is the pixel itself. */
  c: Complex
  maxIter: number
  precision: Precision
  /** Iterates until `|z| > 256` and records the continuous escape count `nu` instead of `n`. */
  smooth: boolean
}

export interface RenderStats {
  /** Orbit iterations actually executed across all pixels. */
  totalIterations: number
  interiorPixels: number
  pixelCount: number
  /** `pixelCount * maxIter`. */
  worstCaseIterations: number
  elapsedMs: number
}

export interface Coloring {
  mode: ColorMode
  palette: PaletteId
  /** Palette phase in `[0, 1)`. */
  shift: number
  /** `#rrggbb` color of points that did not escape (ignored in `bw`). */
  interior: string
}

export type ViewMode = 'linked' | 'mandelbrot' | 'julia'

export type JourneyId = 'seahorse' | 'elephant' | 'spiral' | 'mini' | 'rabbit' | 'dragon'

export interface MandelbrotJuliaState {
  view: ViewMode
  mandelbrot: Camera
  julia: Camera
  /** The Julia parameter, chosen on the Mandelbrot plane. */
  c: Complex
  iter: number
  color: ColorMode
  palette: PaletteId
  shift: number
  interior: string
  precision: Precision
  inspector: boolean
  /** While set, the camera of the journey's set is derived from `progress`. */
  journey: JourneyId | null
  progress: number
  /** Drags pan and zoom the Mandelbrot canvas instead of moving `c`. */
  lock: boolean
}

export type OrbitsMode = 'orbit' | 'complex' | 'patience'

export interface OrbitsState {
  mode: OrbitsMode
  /** Draggable point of the Complex Plane mode. */
  z: Complex
  c: Complex
  limit: number
  /** Paused Orbit Explorer step; `null` shows the whole orbit. */
  step: number | null
}

export type GeometryTab = 'coastlines' | 'koch' | 'chaos'
export type CoastView = 'both' | 'georgia' | 'norway'
export type ChaosMode = 'sierpinski' | 'fern'
export type SierpinskiView = 'compare' | 'geometric' | 'pascal' | 'chaos'

export interface GeometryState {
  tab: GeometryTab
  coast: CoastView
  rulerKm: number
  /** Koch Snowflake iteration. */
  iterations: number
  boxCounting: boolean
  shape: BoxShape
  grid: number
  mode: ChaosMode
  sview: SierpinskiView
  /** Geometric Sierpinski subdivision depth. */
  depth: number
  /** Rows of Pascal's Triangle. */
  rows: number
  vertices: number
  ratio: number
  rule: VertexRule
  points: number
  seed: number
  colorMode: 'vertex' | 'mono'
  fern: readonly FernMap[]
}
