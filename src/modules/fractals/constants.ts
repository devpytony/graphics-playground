/*
 * Limits, labels, and catalog data with no compute code. Home and Gallery load eagerly and reach these through the
 * presets and share codec, so keeping them here leaves every fractal kernel in the lazy chunks.
 */
import type { BoxShape } from './geometry/boxCounting'
import type { FernMap } from './geometry/ifs'
import type { FractalSet, PaletteId } from './types'

/** Horizontal world span at zoom `1`. */
export const BASE_SPAN: Readonly<Record<FractalSet, number>> = { mandelbrot: 3.5, julia: 3.2 }

export const PALETTE_IDS: readonly PaletteId[] = ['oceanic', 'blue-amber', 'aurora', 'ember', 'monochrome']

export const PALETTE_LABELS: Record<PaletteId, string> = {
  oceanic: 'Oceanic',
  'blue-amber': 'Blue & Amber',
  aurora: 'Aurora',
  ember: 'Ember',
  monochrome: 'Monochrome',
}

export const DEFAULT_INTERIOR = '#0c121a'

export const ORBIT_LIMITS = { min: 1, max: 200, default: 32 } as const
export const PATIENCE_LIMITS = { min: 10, max: 100_000, default: 100 } as const

export const RULER_LIMITS = { min: 2, max: 100, default: 25 } as const

export const KOCH_MAX_ITERATION = 5
export const BOX_SHAPES: readonly BoxShape[] = ['line', 'koch', 'sierpinski', 'square']
export const GRID_SIZES = [4, 8, 16, 32, 64] as const

export const CHAOS_LIMITS = {
  vertices: { min: 3, max: 6 },
  ratio: { min: 0.25, max: 0.75 },
  points: { min: 500, max: 60_000 },
  seed: { min: 1, max: 999_999 },
} as const

export const BARNSLEY_FERN: readonly FernMap[] = [
  { a: 0, b: 0, c: 0, d: 0.16, e: 0, f: 0, p: 0.01 },
  { a: 0.85, b: 0.04, c: -0.04, d: 0.85, e: 0, f: 1.6, p: 0.85 },
  { a: 0.2, b: -0.26, c: 0.23, d: 0.22, e: 0, f: 1.6, p: 0.07 },
  { a: -0.15, b: 0.28, c: 0.26, d: 0.24, e: 0, f: 0.44, p: 0.07 },
]
