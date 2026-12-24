import type { ScenesState } from './types'
import { CURATED_SCENE_TIME, PROJECTION_LABELS, scenesPresets } from './presets'
import { WAVE_PALETTE_LABELS, WAVE_PATTERN_LABELS } from './scenes/cubeWave'
import { resolveWaveGrid } from './scenes/compositions'
import { formatCount } from './scenes/parallelSim'

export interface ShowcaseSetting {
  label: string
  value: string
}

export interface ThreeDShowcase {
  id: 'cube-wave' | 'infinite-tunnel' | 'double-helix' | 'exploded-cube'
  name: string
  category: '3D Graphics'
  href: string
  state: ScenesState
  /** Curated frame shown in still thumbnails and under `prefers-reduced-motion`. */
  stillTime: number
}

/** Duration of one timed 3D showcase cycle on Home before the shared finished dwell. */
export const THREE_D_SHOWCASE_CYCLE_MS = 5000

function showcase(id: ThreeDShowcase['id'], name: string): ThreeDShowcase {
  const preset = scenesPresets.find(candidate => candidate.id === id)
  if (!preset) throw new Error(`Missing 3D preset ${id}.`)
  return { id, name, category: '3D Graphics', href: preset.href, state: preset.state, stillTime: CURATED_SCENE_TIME[preset.state.scene] }
}

export const cubeWaveShowcase = showcase('cube-wave', 'Cube Wave')
export const infiniteTunnelShowcase = showcase('infinite-tunnel', 'Infinite Tunnel')
export const doubleHelixShowcase = showcase('double-helix', 'Double Helix')
export const explodedCubeShowcase = showcase('exploded-cube', 'Exploded Cube')

export const homeThreeDShowcases: readonly ThreeDShowcase[] = [cubeWaveShowcase, infiniteTunnelShowcase]
export const galleryThreeDShowcases: readonly ThreeDShowcase[] = [
  cubeWaveShowcase, infiniteTunnelShowcase, doubleHelixShowcase, explodedCubeShowcase,
]

function cubeSummary(cubes: number) {
  return `${formatCount(cubes)} · ${formatCount(cubes * 8)} vertices`
}

/** Parameter summary for a composition; Cube Wave density depends on the viewport unless `grid=` is explicit. */
export function compositionSettings(state: ScenesState, viewportWidth: number): ShowcaseSetting[] {
  const palette = { label: 'Palette', value: WAVE_PALETTE_LABELS[state.palette] }
  switch (state.scene) {
    case 'wave': {
      const grid = resolveWaveGrid(state, viewportWidth)
      return [
        { label: 'Pattern', value: WAVE_PATTERN_LABELS[state.pattern] },
        { label: 'Grid', value: `${grid} × ${grid}` },
        { label: 'Cubes', value: cubeSummary(grid * grid) },
        palette,
      ]
    }
    case 'tunnel':
      return [
        { label: 'Cubes', value: `${state.count} concentric` },
        { label: 'Twist', value: `${state.twist}° per cube` },
        { label: 'Projection', value: PROJECTION_LABELS[state.projection] },
        palette,
      ]
    case 'helix':
      return [
        { label: 'Pairs', value: String(state.count) },
        { label: 'Turns', value: String(state.turns) },
        { label: 'Cubes', value: cubeSummary(state.count * 3) },
        palette,
      ]
    case 'exploded':
      return [
        { label: 'Pieces', value: '3 × 3 × 3 = 27' },
        { label: 'Separation', value: state.explode === null ? 'Oscillating 0–1' : state.explode.toFixed(2) },
        { label: 'Tracked piece', value: state.track ? 'Corner (+1, +1, +1)' : 'Off' },
        palette,
      ]
  }
}
