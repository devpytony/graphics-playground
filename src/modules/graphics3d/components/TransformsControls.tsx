import type { Axis, Pose, Projection, TransformsMode, TransformsState, VertexIndex } from '../types'
import { vertexLabel } from '../engine/geometry'
import {
  AXES, PROJECTION_LABELS, PROJECTIONS, RENDER_MODE_LABELS, RENDER_MODES, TRANSFORMS_LIMITS, VERTEX_INDICES, transformsPresets,
  type ThreeDPreset,
} from '../presets'
import { ThreeDSegmented, ThreeDSlider, ThreeDToggle, formatDegrees, formatFixed } from './ThreeDFields'

export const TRANSFORMS_MODE_LABELS: Record<TransformsMode, string> = { single: 'Single Cube', order: 'Order Matters' }
const ROTATION_AXES = [['rx', 'Rotate X'], ['ry', 'Rotate Y'], ['rz', 'Rotate Z']] as const
const SCALE_AXES = [['sx', 'Scale X'], ['sy', 'Scale Y'], ['sz', 'Scale Z']] as const
const TRANSLATE_AXES = [['tx', 'Translate X'], ['ty', 'Translate Y'], ['tz', 'Translate Z']] as const

const { rotation, scale, translation, offset, angle } = TRANSFORMS_LIMITS
const formatScale = formatFixed(2)
const formatShift = formatFixed(2)

interface TransformsControlsProps {
  state: TransformsState
  onChange: (next: TransformsState) => void
  onMode: (mode: TransformsMode) => void
  presetId: string | null
  onPreset: (preset: ThreeDPreset<TransformsState>) => void
}

export function TransformsControls({ state, onChange, onMode, presetId, onPreset }: TransformsControlsProps) {
  const { pose } = state
  const single = state.mode === 'single'
  const setPose = (patch: Partial<Pose>) => onChange({ ...state, pose: { ...pose, ...patch } })
  const uniform = Number(((pose.sx + pose.sy + pose.sz) / 3).toFixed(2))

  return (
    <div className="three-d-controls">
      <h2>Parameters</h2>
      <ThreeDSegmented
        label="Experiment"
        hideLabel
        options={(['single', 'order'] as const).map(value => ({ value, label: TRANSFORMS_MODE_LABELS[value] }))}
        value={state.mode}
        onChange={onMode}
      />
      <ThreeDSegmented
        label="Render mode (keeps pose)"
        options={RENDER_MODES.map(value => ({ value, label: RENDER_MODE_LABELS[value] }))}
        value={state.render}
        onChange={render => onChange({ ...state, render })}
      />
      {single ? (
        ROTATION_AXES.map(([key, label]) => (
          <ThreeDSlider
            key={key} label={label} value={pose[key]} min={rotation.min} max={rotation.max} step={1} format={formatDegrees}
            onChange={value => setPose({ [key]: value })}
          />
        ))
      ) : (
        <>
          <ThreeDSegmented
            label="Rotation axis"
            options={AXES.map(value => ({ value, label: value.toUpperCase(), name: `${value.toUpperCase()} axis` }))}
            value={state.axis}
            onChange={(axis: Axis) => onChange({ ...state, axis })}
          />
          <ThreeDSlider
            label="Offset |d| ⟂ axis" value={state.offset} min={offset.min} max={offset.max} step={0.1} format={formatShift}
            onChange={value => onChange({ ...state, offset: value })}
          />
          <ThreeDSlider
            label="Sweep angle θmax" value={state.angle} min={angle.min} max={angle.max} step={5} format={formatDegrees}
            onChange={value => onChange({ ...state, angle: value })}
          />
        </>
      )}
      <div className="three-d-toggles">
        <ThreeDToggle label="Triangle Diagonals" checked={state.diagonals} onChange={diagonals => onChange({ ...state, diagonals })} />
      </div>
      <ThreeDSegmented
        label="Projection"
        options={PROJECTIONS.map(value => ({ value, label: PROJECTION_LABELS[value] }))}
        value={state.projection}
        onChange={(projection: Projection) => onChange({ ...state, projection })}
      />
      {single && (
        <details className="disclosure">
          <summary>Scale, Translate &amp; Vertex Trail</summary>
          <div className="three-d-disclosure-body">
            <ThreeDSlider
              label="Uniform scale" value={uniform} min={scale.min} max={scale.max} step={0.05} format={formatScale}
              onChange={value => setPose({ sx: value, sy: value, sz: value })}
            />
            {SCALE_AXES.map(([key, label]) => (
              <ThreeDSlider
                key={key} label={label} value={pose[key]} min={scale.min} max={scale.max} step={0.05} format={formatScale}
                onChange={value => setPose({ [key]: value })}
              />
            ))}
            {TRANSLATE_AXES.map(([key, label]) => (
              <ThreeDSlider
                key={key} label={label} value={pose[key]} min={translation.min} max={translation.max} step={0.1} format={formatShift}
                onChange={value => setPose({ [key]: value })}
              />
            ))}
            <div className="three-d-toggles">
              <ThreeDToggle label="World Axes" checked={state.axes} onChange={axes => onChange({ ...state, axes })} />
              <ThreeDToggle label="Ghost Silhouette" checked={state.ghost} onChange={ghost => onChange({ ...state, ghost })} />
              <ThreeDToggle
                label="Vertex Trail"
                checked={state.trail}
                onChange={trail => onChange({ ...state, trail, vertex: trail ? state.vertex ?? 6 : state.vertex })}
              />
            </div>
            <label className="tool-field">
              Inspected vertex
              <select
                value={state.vertex ?? ''}
                onChange={event => {
                  const value = event.currentTarget.value
                  onChange({ ...state, vertex: value === '' ? null : Number(value) as VertexIndex })
                }}
              >
                <option value="">None</option>
                {VERTEX_INDICES.map(vertex => <option key={vertex} value={vertex}>{vertexLabel(vertex)}</option>)}
              </select>
            </label>
          </div>
        </details>
      )}
      <details className="disclosure">
        <summary>Presets <span>(University Assignment + {transformsPresets.length - 1})</span></summary>
        <div className="three-d-presets">
          {transformsPresets.map(preset => (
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
