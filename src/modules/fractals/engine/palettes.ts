import type { Coloring, PaletteId } from '../types'

export const PALETTE_IDS: readonly PaletteId[] = ['oceanic', 'blue-amber', 'aurora', 'ember', 'monochrome']

export const PALETTE_LABELS: Record<PaletteId, string> = {
  oceanic: 'Oceanic',
  'blue-amber': 'Blue & Amber',
  aurora: 'Aurora',
  ember: 'Ember',
  monochrome: 'Monochrome',
}

/** Gradient stops; each palette wraps back to its first stop so phase shifts never show a seam. */
export const PALETTE_STOPS: Record<PaletteId, readonly string[]> = {
  oceanic: ['#0b1f3a', '#58a8ef', '#85cefa', '#e9edf2'],
  'blue-amber': ['#0c121a', '#58a8ef', '#ffc284', '#e9edf2'],
  aurora: ['#0c121a', '#45b88a', '#85cefa', '#d7bcff'],
  ember: ['#0c121a', '#9b3a4b', '#ffc284', '#f0eee9'],
  monochrome: ['#141c26', '#5e7084', '#a4b5c8', '#e9edf2'],
}

/** Iterations per full palette cycle in the `discrete` and `smooth` modes. */
export const PALETTE_CYCLE = 32

export const DEFAULT_INTERIOR = '#0c121a'
export const BW_INTERIOR = '#0c121a'
export const BW_EXTERIOR = '#e9edf2'

const LUT_SIZE = 2048
const lookupTables = new Map<PaletteId, Uint8ClampedArray>()

export function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** RGB triples sampled evenly around the cyclic gradient, with cosine easing between stops. */
function lookupTable(palette: PaletteId): Uint8ClampedArray {
  const cached = lookupTables.get(palette)
  if (cached) return cached
  const stops = PALETTE_STOPS[palette].map(hexToRgb)
  const table = new Uint8ClampedArray(LUT_SIZE * 3)
  for (let index = 0; index < LUT_SIZE; index++) {
    const position = index / LUT_SIZE * stops.length
    const from = stops[Math.floor(position) % stops.length]
    const to = stops[(Math.floor(position) + 1) % stops.length]
    const mix = (1 - Math.cos(Math.PI * (position % 1))) / 2
    for (let channel = 0; channel < 3; channel++) table[index * 3 + channel] = from[channel] + (to[channel] - from[channel]) * mix
  }
  lookupTables.set(palette, table)
  return table
}

/** Palette color at phase `t`; only the fractional part of `t` matters. */
export function paletteColor(palette: PaletteId, t: number): [number, number, number] {
  const table = lookupTable(palette)
  const index = Math.floor((t - Math.floor(t)) * LUT_SIZE) % LUT_SIZE
  return [table[index * 3], table[index * 3 + 1], table[index * 3 + 2]]
}

/**
 * Writes opaque RGBA pixels for escape values: `-1` marks points that never escaped, other values are the integer
 * escape count (`discrete`, `bw`) or the continuous count `nu` (`smooth`).
 */
export function colorize(values: Float32Array, pixels: Uint8ClampedArray, coloring: Coloring): void {
  const { mode, palette, shift } = coloring
  const interior = hexToRgb(mode === 'bw' ? BW_INTERIOR : coloring.interior)
  const exterior = hexToRgb(BW_EXTERIOR)
  const table = lookupTable(palette)
  for (let index = 0, offset = 0; index < values.length; index++, offset += 4) {
    const value = values[index]
    if (value < 0) {
      pixels[offset] = interior[0]
      pixels[offset + 1] = interior[1]
      pixels[offset + 2] = interior[2]
    } else if (mode === 'bw') {
      pixels[offset] = exterior[0]
      pixels[offset + 1] = exterior[1]
      pixels[offset + 2] = exterior[2]
    } else {
      let phase = value / PALETTE_CYCLE + shift
      phase -= Math.floor(phase)
      const entry = (Math.floor(phase * LUT_SIZE) % LUT_SIZE) * 3
      pixels[offset] = table[entry]
      pixels[offset + 1] = table[entry + 1]
      pixels[offset + 2] = table[entry + 2]
    }
    pixels[offset + 3] = 255
  }
}
