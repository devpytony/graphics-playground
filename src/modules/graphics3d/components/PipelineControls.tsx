import { vertexLabel } from '../engine/geometry'
import {
  PARALLEL_EXECS, PIPELINE_LIMITS, PIPELINE_MODES, PROJECTION_LABELS, PROJECTIONS, VERTEX_INDICES, pipelinePresets, type ThreeDPreset,
} from '../presets'
import { PARALLEL_BATCH_SIZES, PARALLEL_CUBE_COUNTS, PARALLEL_EXEC_LABELS } from '../scenes/parallelSim'
import type { PipelineMode, PipelineState, Projection, Rotation, Translation } from '../types'
import { ThreeDSegmented, ThreeDSlider, formatDegrees, formatFixed } from './ThreeDFields'
import { PixelNudge } from './VisibilityControls'

export const PIPELINE_MODE_LABELS: Record<PipelineMode, string> = { pipeline: 'Vertex to Pixel', parallel: 'Parallel Vertices' }
const ROTATION_AXES = [['rx', 'Rotate X'], ['ry', 'Rotate Y'], ['rz', 'Rotate Z']] as const
const TRANSLATE_AXES = [['tx', 'Translate X'], ['ty', 'Translate Y'], ['tz', 'Translate Z']] as const
const formatTwo = formatFixed(2)

interface PipelineControlsProps {
  state: PipelineState
  onChange: (next: PipelineState) => void
  onMode: (mode: PipelineMode) => void
  /** Step 7 inspected pixel, `null` elsewhere. */
  pixel: { x: number; y: number } | null
  onNudge: (dx: number, dy: number) => void
  presetId: string | null
  onPreset: (preset: ThreeDPreset<PipelineState>) => void
}

export function PipelineControls({ state, onChange, onMode, pixel, onNudge, presetId, onPreset }: PipelineControlsProps) {
  const setRotation = (patch: Partial<Rotation>) => onChange({ ...state, rotation: { ...state.rotation, ...patch } })
  const setTranslation = (patch: Partial<Translation>) => onChange({ ...state, translation: { ...state.translation, ...patch } })
  const { sx, sy, sz } = state.scale
  const uniform = Number(((sx + sy + sz) / 3).toFixed(2))
  const { rotation, scale } = PIPELINE_LIMITS

  return (
    <div className="three-d-controls">
      <h2>Parameters</h2>
      <ThreeDSegmented
        label="Experiment"
        hideLabel
        options={PIPELINE_MODES.map(value => ({ value, label: PIPELINE_MODE_LABELS[value] }))}
        value={state.mode}
        onChange={onMode}
      />
      {state.mode === 'pipeline' ? (
        <>
          <ThreeDSegmented
            label="Tracked vertex"
            options={VERTEX_INDICES.map(value => ({ value, label: vertexLabel(value) }))}
            value={state.vertex}
            onChange={vertex => onChange({ ...state, vertex, pixel: null })}
          />
          <ThreeDSegmented
            label="Projection"
            options={PROJECTIONS.map(value => ({ value, label: PROJECTION_LABELS[value] }))}
            value={state.projection}
            onChange={(projection: Projection) => onChange({ ...state, projection })}
          />
          {ROTATION_AXES.map(([key, label]) => (
            <ThreeDSlider
              key={key} label={label} value={state.rotation[key]} min={rotation.min} max={rotation.max} step={1}
              format={formatDegrees} onChange={value => setRotation({ [key]: value })}
            />
          ))}
          {pixel && <PixelNudge title="Inspected pixel" pixel={pixel} onNudge={onNudge} />}
          <details className="disclosure">
            <summary>Translate &amp; Scale</summary>
            <div className="three-d-disclosure-body">
              {TRANSLATE_AXES.map(([key, label]) => (
                <ThreeDSlider
                  key={key} label={label} value={state.translation[key]} min={PIPELINE_LIMITS[key].min} max={PIPELINE_LIMITS[key].max}
                  step={0.1} format={formatTwo} onChange={value => setTranslation({ [key]: value })}
                />
              ))}
              <ThreeDSlider
                label="Uniform scale" value={uniform} min={scale.min} max={scale.max} step={0.05} format={formatTwo}
                onChange={value => onChange({ ...state, scale: { sx: value, sy: value, sz: value } })}
              />
            </div>
          </details>
        </>
      ) : (
        <>
          <ThreeDSegmented
            label="Execution"
            options={PARALLEL_EXECS.map(value => ({ value, label: PARALLEL_EXEC_LABELS[value] }))}
            value={state.exec}
            onChange={exec => onChange({ ...state, exec })}
          />
          <ThreeDSegmented
            label="Cubes N"
            options={PARALLEL_CUBE_COUNTS.map(value => ({ value, label: String(value), name: `${value} ${value === 1 ? 'cube' : 'cubes'}` }))}
            value={state.cubes}
            onChange={cubes => onChange({ ...state, cubes })}
          />
          {state.exec === 'batch' && (
            <ThreeDSegmented
              label="Batch width (vertices per tick)"
              options={PARALLEL_BATCH_SIZES.map(value => ({ value, label: String(value), name: `${value} vertices per tick` }))}
              value={state.batch}
              onChange={batch => onChange({ ...state, batch })}
            />
          )}
        </>
      )}
      <details className="disclosure">
        <summary>Presets <span>({pipelinePresets[0].name} + {pipelinePresets.length - 1})</span></summary>
        <div className="three-d-presets">
          {pipelinePresets.map(preset => (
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
