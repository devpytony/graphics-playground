/*
 * Descriptors for the Home `Live experiment` and Gallery. They hold no compute kernels: previews are drawn by the
 * lazily loaded preview component.
 */
import { PALETTE_LABELS } from './engine/palettes'
import { defaultGeometryState, defaultMandelbrotJuliaState } from './presets'
import { geometryHref, mandelbrotJuliaHref } from './sharing'
import type { GeometryState, MandelbrotJuliaState } from './types'

export interface FractalShowcaseSetting {
  label: string
  value: string
}

export type FractalPreview =
  | { kind: 'escape'; state: MandelbrotJuliaState }
  | { kind: 'geometry'; state: GeometryState }

export interface FractalShowcase {
  id: 'seahorse' | 'julia-spiral' | 'koch' | 'fern' | 'chaos' | 'rabbit' | 'linked'
  name: string
  category: 'Fractal Explorer'
  href: string
  preview: FractalPreview
}

function escapeShowcase(id: FractalShowcase['id'], name: string, overrides: Partial<MandelbrotJuliaState>): FractalShowcase {
  const state = { ...defaultMandelbrotJuliaState(), ...overrides }
  return { id, name, category: 'Fractal Explorer', href: mandelbrotJuliaHref(state), preview: { kind: 'escape', state } }
}

function geometryShowcase(id: FractalShowcase['id'], name: string, state: GeometryState): FractalShowcase {
  return { id, name, category: 'Fractal Explorer', href: geometryHref(state), preview: { kind: 'geometry', state } }
}

export const seahorseShowcase = escapeShowcase('seahorse', 'Seahorse Valley', {
  view: 'mandelbrot', mandelbrot: { cx: -0.743643887037, cy: 0.131825904205, zoom: 800 }, iter: 500, palette: 'oceanic',
})

export const juliaSpiralShowcase = escapeShowcase('julia-spiral', 'Julia Spiral', {
  view: 'julia', c: { re: -0.77568377, im: 0.13646737 }, iter: 400, palette: 'blue-amber',
})

export const homeFractalShowcases: readonly FractalShowcase[] = [seahorseShowcase, juliaSpiralShowcase]

export const galleryFractalShowcases: readonly FractalShowcase[] = [
  geometryShowcase('koch', 'Koch Snowflake', { ...defaultGeometryState('koch'), iterations: 4 }),
  geometryShowcase('fern', 'Barnsley Fern', defaultGeometryState('chaos', 'fern')),
  geometryShowcase('chaos', 'Sierpiński Chaos', { ...defaultGeometryState('chaos'), sview: 'chaos' }),
  seahorseShowcase,
  escapeShowcase('rabbit', 'Douady’s Rabbit', { view: 'julia' }),
  escapeShowcase('linked', 'Mandelbrot × Julia', { c: { re: -0.745428, im: 0.113009 }, palette: 'blue-amber' }),
]

function complexLabel(re: number, im: number): string {
  const sign = im < 0 ? '−' : '+'
  return `${re.toFixed(4).replace('-', '−')} ${sign} ${Math.abs(im).toFixed(4)}i`
}

/** Home parameter rows for an escape-time showcase. */
export function escapeShowcaseSettings(state: MandelbrotJuliaState): FractalShowcaseSetting[] {
  const julia = state.view === 'julia'
  const camera = julia ? state.julia : state.mandelbrot
  return [
    { label: 'Set', value: julia ? 'Julia' : 'Mandelbrot' },
    julia ? { label: 'c', value: complexLabel(state.c.re, state.c.im) } : { label: 'Center', value: complexLabel(camera.cx, camera.cy) },
    { label: 'Zoom · iterations', value: `${camera.zoom.toLocaleString('en-US')}× · ${state.iter}` },
    { label: 'Palette', value: `${PALETTE_LABELS[state.palette]}, smooth` },
  ]
}
