import { vertexLabel } from '../engine/geometry'
import { formatNumber } from '../format'
import {
  CAMERA_LIMITS, CAMERA_MODES, PROJECTION_LABELS, PROJECTION_REFERENCE_DEPTH, PROJECTIONS, RELATIVE_ACTIONS, VERTEX_INDICES,
  cameraDistanceLimit, cameraPresets, type ThreeDPreset,
} from '../presets'
import type { CameraMode, CameraState, Projection, Rotation } from '../types'
import { RELATIVE_ACTION_LABELS } from './CameraInspectorStage'
import { ThreeDSegmented, ThreeDSlider, ThreeDToggle, formatDegrees, formatFixed } from './ThreeDFields'

export const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  inspector: 'Camera Inspector',
  projections: 'Perspective vs Ortho',
  relative: 'Object vs Camera',
}
const ROTATION_AXES = [['rx', 'Cube Rotate X'], ['ry', 'Cube Rotate Y'], ['rz', 'Cube Rotate Z']] as const

const { rotation, fov, ortho, dz } = CAMERA_LIMITS
const formatDistance = formatFixed(2)
const formatViewZ = (value: number) => formatNumber(-value)

/** Orthographic half-height that matches the perspective view slice at `z_ref` in `Perspective vs Ortho`. */
export function calibratedOrthoHalfHeight(fovY: number): number {
  return Math.tan((fovY * Math.PI) / 360) * PROJECTION_REFERENCE_DEPTH
}

interface CameraControlsProps {
  state: CameraState
  onChange: (next: CameraState) => void
  onMode: (mode: CameraMode) => void
  presetId: string | null
  onPreset: (preset: ThreeDPreset<CameraState>) => void
}

export function CameraControls({ state, onChange, onMode, presetId, onPreset }: CameraControlsProps) {
  const { mode } = state
  const setRotation = (patch: Partial<Rotation>) => onChange({ ...state, rotation: { ...state.rotation, ...patch } })
  const distance = cameraDistanceLimit(mode)
  const orthographic = mode !== 'projections' && state.projection === 'orthographic'

  return (
    <div className="three-d-controls">
      <h2>Parameters</h2>
      <ThreeDSegmented
        label="Experiment"
        hideLabel
        options={CAMERA_MODES.map(value => ({ value, label: CAMERA_MODE_LABELS[value] }))}
        value={mode}
        onChange={onMode}
      />
      {mode !== 'projections' && (
        <ThreeDSegmented
          label={mode === 'inspector' ? 'Projection rays' : 'Projection'}
          options={PROJECTIONS.map(value => ({ value, label: PROJECTION_LABELS[value] }))}
          value={state.projection}
          onChange={(projection: Projection) => onChange({ ...state, projection })}
        />
      )}
      {mode === 'relative' && (
        <>
          <ThreeDSegmented
            label="Relative motion"
            options={RELATIVE_ACTIONS.map(value => ({ value, label: RELATIVE_ACTION_LABELS[value] }))}
            value={state.action}
            onChange={action => onChange({ ...state, action })}
          />
          <ThreeDSlider
            label="Shift Δz" value={state.dz} min={dz.min} max={dz.max} step={0.05} format={formatDistance}
            onChange={value => onChange({ ...state, dz: value })}
          />
          <div className="three-d-toggles">
            <ThreeDToggle
              label="Show Observer View"
              checked={state.showObserver}
              onChange={showObserver => onChange({ ...state, showObserver })}
            />
          </div>
        </>
      )}
      {mode === 'inspector' && (
        <ThreeDSlider
          label="Camera distance" value={state.dist} min={distance.min} max={distance.max} step={0.1} format={formatDistance}
          onChange={value => onChange({ ...state, dist: value })}
        />
      )}
      {mode === 'projections' && (
        <ThreeDSlider
          label="Test Cube Z" value={state.dist} min={distance.min} max={distance.max} step={0.1} format={formatViewZ}
          onChange={value => onChange({ ...state, dist: value })}
        />
      )}
      {orthographic ? (
        <ThreeDSlider
          label="Ortho half-height" value={state.ortho} min={ortho.min} max={ortho.max} step={0.05} format={formatDistance}
          onChange={value => onChange({ ...state, ortho: value })}
        />
      ) : (
        <ThreeDSlider
          label="Field of view (FOV)" value={state.fov} min={fov.min} max={fov.max} step={1} format={formatDegrees}
          onChange={value => onChange({ ...state, fov: value })}
        />
      )}
      {mode === 'projections' && (
        <p className="muted">
          Both projections stay fixed while the test cube moves: Orthographic h = tan(FOV / 2) · |z_ref| ={' '}
          {formatNumber(calibratedOrthoHalfHeight(state.fov))}.
        </p>
      )}
      {ROTATION_AXES.map(([key, label]) => (
        <ThreeDSlider
          key={key} label={label} value={state.rotation[key]} min={rotation.min} max={rotation.max} step={1} format={formatDegrees}
          onChange={value => setRotation({ [key]: value })}
        />
      ))}
      {mode !== 'relative' && (
        <ThreeDSegmented
          label="Tracked vertex"
          options={VERTEX_INDICES.map(value => ({ value, label: vertexLabel(value) }))}
          value={state.vertex}
          onChange={vertex => onChange({ ...state, vertex })}
        />
      )}
      <details className="disclosure">
        <summary>Presets <span>({cameraPresets[0].name} + {cameraPresets.length - 1})</span></summary>
        <div className="three-d-presets">
          {cameraPresets.map(preset => (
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
