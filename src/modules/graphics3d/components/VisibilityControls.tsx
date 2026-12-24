import { ROTATION_LIMIT, TRIANGLE_GRIDS, VISIBILITY_MODES, visibilityPresets, type ThreeDPreset } from '../presets'
import type { Rotation, VisibilityMode, VisibilityState } from '../types'
import { ThreeDSegmented, ThreeDSlider, ThreeDToggle, formatDegrees } from './ThreeDFields'

export const VISIBILITY_MODE_LABELS: Record<VisibilityMode, string> = {
  culling: 'Back-face Culling',
  triangle: 'Triangle Rasterization',
  depth: 'Depth Buffer',
}
const MODE_SHORT_LABELS: Record<VisibilityMode, string> = {
  culling: 'Culling',
  triangle: 'Triangle',
  depth: 'Depth Buffer',
}
const CUBE_AXES = [['rx', 'Cube Rotate X'], ['ry', 'Cube Rotate Y'], ['rz', 'Cube Rotate Z']] as const
const SCENE_AXES = [['rx', 'Scene Pitch (X)'], ['ry', 'Scene Yaw (Y)'], ['rz', 'Scene Roll (Z)']] as const
const NUDGES = [
  ['left', '←', -1, 0],
  ['up', '↑', 0, -1],
  ['down', '↓', 0, 1],
  ['right', '→', 1, 0],
] as const

interface PixelNudgeProps {
  title: string
  pixel: { x: number; y: number }
  onNudge: (dx: number, dy: number) => void
}

/** Keyboard and touch equivalent of picking a pixel on the canvas. */
export function PixelNudge({ title, pixel, onNudge }: PixelNudgeProps) {
  return (
    <fieldset>
      <legend>{title}: ({pixel.x}, {pixel.y})</legend>
      <div className="visibility-nudge">
        {NUDGES.map(([direction, arrow, dx, dy]) => (
          <button key={direction} type="button" className="button" aria-label={`Move pixel ${direction}`} onClick={() => onNudge(dx, dy)}>
            {arrow}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

interface VisibilityControlsProps {
  state: VisibilityState
  onChange: (next: VisibilityState) => void
  onMode: (mode: VisibilityMode) => void
  /** Inspected pixel of the zoomed grid or the depth probe (`null` in `Back-face Culling`). */
  pixel: { x: number; y: number } | null
  onNudge: (dx: number, dy: number) => void
  presetId: string | null
  onPreset: (preset: ThreeDPreset<VisibilityState>) => void
}

export function VisibilityControls({ state, onChange, onMode, pixel, onNudge, presetId, onPreset }: VisibilityControlsProps) {
  const { mode } = state
  const setRotation = (patch: Partial<Rotation>) => onChange({ ...state, rotation: { ...state.rotation, ...patch } })
  const axes = mode === 'depth' ? SCENE_AXES : CUBE_AXES

  return (
    <div className="three-d-controls">
      <h2>Parameters</h2>
      <ThreeDSegmented
        label="Experiment"
        hideLabel
        options={VISIBILITY_MODES.map(value => ({ value, label: MODE_SHORT_LABELS[value], name: VISIBILITY_MODE_LABELS[value] }))}
        value={mode}
        onChange={onMode}
      />
      {mode === 'culling' && (
        <div className="three-d-toggles">
          <ThreeDToggle label="Back-face Culling" checked={state.cull} onChange={cull => onChange({ ...state, cull })} />
          <ThreeDToggle label="Face Normals" checked={state.normals} onChange={normals => onChange({ ...state, normals })} />
        </div>
      )}
      {mode === 'depth' && (
        <div className="three-d-toggles">
          <ThreeDToggle label="Depth Buffer (Z-Buffer)" checked={state.zbuffer} onChange={zbuffer => onChange({ ...state, zbuffer })} />
        </div>
      )}
      {mode === 'triangle' && (
        <ThreeDSegmented
          label="Pixel grid"
          options={TRIANGLE_GRIDS.map(value => ({ value, label: `${value} × ${value}` }))}
          value={state.grid}
          onChange={grid => onChange({ ...state, grid })}
        />
      )}
      {axes.map(([key, label]) => (
        <ThreeDSlider
          key={key} label={label} value={state.rotation[key]} min={ROTATION_LIMIT.min} max={ROTATION_LIMIT.max} step={1}
          format={formatDegrees} onChange={value => setRotation({ [key]: value })}
        />
      ))}
      {pixel && <PixelNudge title={mode === 'depth' ? 'Pixel depth probe' : 'Inspected pixel'} pixel={pixel} onNudge={onNudge} />}
      <details className="disclosure">
        <summary>Presets <span>({visibilityPresets[0].name} + {visibilityPresets.length - 1})</span></summary>
        <div className="three-d-presets">
          {visibilityPresets.map(preset => (
            <button
              key={preset.id}
              type="button"
              className="button"
              aria-pressed={preset.id === presetId}
              onClick={() => onPreset(preset)}
            >
              <span className="three-d-preset-name">{preset.name}</span>
              <span className="three-d-preset-focus">{preset.focus}</span>
            </button>
          ))}
        </div>
      </details>
    </div>
  )
}
