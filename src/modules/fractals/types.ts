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
