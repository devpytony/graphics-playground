import { ORBIT_LIMITS, PATIENCE_LIMITS } from '../constants'
import { ORBIT_PRESETS, type OrbitPreset } from '../engine/orbits'
import { COORDINATE_LIMIT } from '../presets'
import type { Complex, OrbitsMode, OrbitsState } from '../types'
import { NumberField, Segmented } from './fields'

interface OrbitsControlsProps {
  state: OrbitsState
  onMode: (mode: OrbitsMode) => void
  onZ: (z: Complex) => void
  onC: (c: Complex) => void
  onLimit: (limit: number) => void
  onPreset: (preset: OrbitPreset) => void
  onRunToEscape: () => void
}

function ComplexInputs({ name, value, onChange }: { name: string; value: Complex; onChange: (value: Complex) => void }) {
  return (
    <fieldset>
      <legend>{name === 'c' ? 'Parameter c' : 'Point z'}</legend>
      <div className="fractal-fields-pair">
        <NumberField label={`Re(${name})`} value={value.re} min={-COORDINATE_LIMIT} max={COORDINATE_LIMIT} step={0.01} onCommit={re => onChange({ re, im: value.im })} />
        <NumberField label={`Im(${name})`} value={value.im} min={-COORDINATE_LIMIT} max={COORDINATE_LIMIT} step={0.01} onCommit={im => onChange({ re: value.re, im })} />
      </div>
    </fieldset>
  )
}

export function OrbitsControls({ state, onMode, onZ, onC, onLimit, onPreset, onRunToEscape }: OrbitsControlsProps) {
  return (
    <div className="fractal-controls">
      <h2>Mode &amp; presets</h2>
      <Segmented
        legend="Mode"
        options={[['complex', 'Complex Plane'], ['orbit', 'Orbit Explorer'], ['patience', 'Patience Test']]}
        value={state.mode}
        onChange={onMode}
      />
      {state.mode === 'complex' && <ComplexInputs name="z" value={state.z} onChange={onZ} />}
      {state.mode === 'orbit' && (
        <fieldset>
          <legend>Four destinies from z₀ = 0</legend>
          <div className="fractal-stack">
            {ORBIT_PRESETS.map(preset => (
              <button
                key={preset.id} type="button" className="button fractal-preset"
                aria-pressed={preset.c.re === state.c.re && preset.c.im === state.c.im}
                onClick={() => onPreset(preset)}
              >
                <strong>{preset.name}</strong>
                <span>{preset.summary}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <ComplexInputs name="c" value={state.c} onChange={onC} />
      {state.mode === 'orbit' && (
        <NumberField label="Max steps" value={state.limit} min={ORBIT_LIMITS.min} max={ORBIT_LIMITS.max} integer step={1} onCommit={onLimit} />
      )}
      {state.mode === 'patience' && (
        <>
          <NumberField label="Iteration limit" value={state.limit} min={PATIENCE_LIMITS.min} max={PATIENCE_LIMITS.max} integer step={1} onCommit={onLimit} />
          <button type="button" className="button button-primary" onClick={onRunToEscape}>Run to escape</button>
          <p className="muted">Iterates a single point, so no image is recomputed.</p>
        </>
      )}
    </div>
  )
}
