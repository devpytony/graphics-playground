import type { Mat4, WaveGrid, WavePalette, WavePattern } from '../types'
import { CUBE_FACES, hexToRgb } from '../engine/geometry'
import type { CubeBatch } from '../engine/renderer'

export type { WaveGrid, WavePalette, WavePattern } from '../types'

export const WAVE_PATTERNS: readonly WavePattern[] = ['linear', 'radial', 'interference', 'spiral']
export const WAVE_PATTERN_LABELS: Record<WavePattern, string> = {
  linear: 'Linear Wave',
  radial: 'Radial Wave',
  interference: 'Interference',
  spiral: 'Spiral',
}
export const WAVE_PALETTES: readonly WavePalette[] = ['oceanic', 'blue-amber', 'aurora', 'spectrum']
export const WAVE_PALETTE_LABELS: Record<WavePalette, string> = {
  oceanic: 'Oceanic',
  'blue-amber': 'Blue Amber',
  aurora: 'Aurora',
  spectrum: 'Spectrum',
}
export const WAVE_GRIDS: readonly WaveGrid[] = [12, 16, 24, 32]
export const DESKTOP_WAVE_GRID: WaveGrid = 32
export const MOBILE_WAVE_GRID: WaveGrid = 16
const WAVE_BREAKPOINT = 768

/** World-space side length covered by the wave grid, independent of density. */
export const WAVE_SPAN = 8
/** Cube edge length divided by grid pitch (a `22%` gap keeps cubes separable). */
export const CUBE_PITCH_RATIO = 0.78

/** Fixed face luminance multipliers (no lighting engine): `+Y 1.00`, `±X/+Z 0.78`, `-X/-Z 0.58`, `-Y 0.42`. */
export const FACE_TONE_BY_AXIS: Record<string, number> = { '+Y': 1, '+X': 0.78, '+Z': 0.78, '-X': 0.58, '-Z': 0.58, '-Y': 0.42 }
export const FACE_TONES: readonly number[] = CUBE_FACES.map(({ axis }) => FACE_TONE_BY_AXIS[axis])

const PALETTE_STOPS: Record<WavePalette, readonly number[]> = {
  oceanic: ['#1d4f7a', '#2f7fc4', '#58a8ef', '#85cefa', '#c4ecff'].map(hexToRgb),
  'blue-amber': ['#2f6fb0', '#58a8ef', '#9fd3f4', '#ffd7a8', '#ffc284'].map(hexToRgb),
  aurora: ['#2e8f84', '#6ee7b7', '#85cefa', '#a99cf0', '#d7bcff'].map(hexToRgb),
  spectrum: ['#ffa4a4', '#ffc284', '#6ee7b7', '#85cefa', '#d7bcff'].map(hexToRgb),
}

export interface WaveSettings {
  pattern: WavePattern
  grid: WaveGrid
  /** Peak height in world units. */
  amplitude: number
  /** Spatial frequency: number of `π` half-turns across the normalized `[-1, 1]` grid. */
  frequency: number
  palette: WavePalette
}

export const DEFAULT_WAVE: Omit<WaveSettings, 'grid'> = { pattern: 'linear', amplitude: 1.4, frequency: 2.2, palette: 'oceanic' }

export function defaultWaveGrid(viewportWidth: number): WaveGrid {
  return viewportWidth >= WAVE_BREAKPOINT ? DESKTOP_WAVE_GRID : MOBILE_WAVE_GRID
}

/** Normalized wave height `h ∈ [-1, 1]` for grid coordinates `u, v ∈ [-1, 1]` at time `t` (seconds). */
export function waveHeight(pattern: WavePattern, u: number, v: number, t: number, frequency: number): number {
  switch (pattern) {
    case 'linear':
      return Math.sin(frequency * u * Math.PI - t)
    case 'radial':
      return Math.sin(frequency * Math.hypot(u, v) * Math.PI - t)
    case 'interference':
      return 0.5 * (Math.sin(frequency * Math.hypot(u - 0.45, v) * Math.PI - t) + Math.sin(frequency * Math.hypot(u + 0.45, v) * Math.PI - t))
    case 'spiral':
      return Math.sin(frequency * Math.hypot(u, v) * Math.PI + 2 * Math.atan2(v, u) - t)
  }
}

/** Palette color for `s ∈ [0, 1]` (piecewise-linear between the palette stops). */
export function paletteColor(palette: WavePalette, s: number): number {
  const stops = PALETTE_STOPS[palette]
  const position = Math.min(1, Math.max(0, s)) * (stops.length - 1)
  const index = Math.min(stops.length - 2, Math.floor(position))
  const a = stops[index]
  const b = stops[index + 1]
  const f = position - index
  const r = Math.round(((a >> 16) & 255) * (1 - f) + ((b >> 16) & 255) * f)
  const g = Math.round(((a >> 8) & 255) * (1 - f) + ((b >> 8) & 255) * f)
  const bl = Math.round((a & 255) * (1 - f) + (b & 255) * f)
  return (r << 16) | (g << 8) | bl
}

/** Cells with odd `ix + iz` darken their base color by this factor, so neighboring columns stay separable in `Solid`. */
export const WAVE_PARITY_TONE = 0.88

/** Base color of grid cell `(ix, iz)` with normalized height `h`: `palette((h + 1) / 2)`, checkerboard-toned by parity. */
export function waveCellColor(palette: WavePalette, h: number, ix: number, iz: number): number {
  const base = paletteColor(palette, (h + 1) / 2)
  if ((ix + iz) % 2 === 0) return base
  const r = Math.round(((base >> 16) & 255) * WAVE_PARITY_TONE)
  const g = Math.round(((base >> 8) & 255) * WAVE_PARITY_TONE)
  const b = Math.round((base & 255) * WAVE_PARITY_TONE)
  return (r << 16) | (g << 8) | b
}

/** Writes the six toned face colors of `base` (in `CUBE_FACES` order) into `out[offset..offset + 5]`. */
export function writeFaceTones(base: number, out: { [index: number]: number }, offset = 0): void {
  const r = (base >> 16) & 255
  const g = (base >> 8) & 255
  const b = base & 255
  for (let face = 0; face < 6; face++) {
    const tone = FACE_TONES[face]
    out[offset + face] = (Math.round(r * tone) << 16) | (Math.round(g * tone) << 8) | Math.round(b * tone)
  }
}

export function faceTones(base: number): number[] {
  const out: number[] = []
  writeFaceTones(base, out)
  return out
}

/** Relative luminance-like grey level used to verify face-tone separation. */
export function luminance(rgb: number): number {
  return 0.2126 * ((rgb >> 16) & 255) + 0.7152 * ((rgb >> 8) & 255) + 0.0722 * (rgb & 255)
}

export function wavePitch(grid: number): number {
  return WAVE_SPAN / grid
}

export interface WaveFrame {
  cubes: number
  vertices: number
  /** Lowest and highest column top `A · h` in this frame. */
  minHeight: number
  maxHeight: number
}

const scratchModel = new Float32Array(16)
const scratchFaces = new Uint32Array(6)

/** Floor of every column: one cube edge below the lowest possible top face `-A`. */
export function waveFloor(amplitude: number, grid: number): number {
  return -amplitude - CUBE_PITCH_RATIO * wavePitch(grid)
}

/**
 * Fills `batch` with the Cube Wave at time `t`. Each cell is the unit cube scaled into a column,
 * `M = T(x, (y_top + y_floor) / 2, z) · S(e / 2, (y_top - y_floor) / 2, e / 2)` with edge `e = 0.78 · pitch`, top face
 * `y_top = A · h` and the shared floor `y_floor = -A - e`, so a cell at the trough is exactly one cube.
 */
export function buildCubeWave(settings: WaveSettings, t: number, batch: CubeBatch): WaveFrame {
  const { grid, pattern, amplitude, frequency, palette } = settings
  const pitch = wavePitch(grid)
  const half = (CUBE_PITCH_RATIO * pitch) / 2
  const floor = waveFloor(amplitude, grid)
  batch.clear()
  batch.reserve(grid * grid)
  const model: Mat4 = scratchModel
  model.fill(0)
  model[0] = half
  model[10] = half
  model[15] = 1
  let minHeight = Infinity
  let maxHeight = -Infinity
  for (let iz = 0; iz < grid; iz++) {
    const v = (iz / (grid - 1)) * 2 - 1
    for (let ix = 0; ix < grid; ix++) {
      const u = (ix / (grid - 1)) * 2 - 1
      const h = waveHeight(pattern, u, v, t, frequency)
      const top = amplitude * h
      if (top < minHeight) minHeight = top
      if (top > maxHeight) maxHeight = top
      model[5] = (top - floor) / 2
      model[12] = (ix - (grid - 1) / 2) * pitch
      model[13] = (top + floor) / 2
      model[14] = (iz - (grid - 1) / 2) * pitch
      const base = waveCellColor(palette, h, ix, iz)
      writeFaceTones(base, scratchFaces)
      batch.add(model, scratchFaces, base)
    }
  }
  return { cubes: batch.count, vertices: batch.count * 8, minHeight, maxHeight }
}
