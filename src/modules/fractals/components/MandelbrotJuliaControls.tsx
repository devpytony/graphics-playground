import { PALETTE_IDS, PALETTE_LABELS } from '../constants'
import { COORDINATE_LIMIT, ESCAPE_PRESETS, ITERATION_LIMITS, JOURNEYS } from '../presets'
import type { Complex, JourneyId, MandelbrotJuliaState, PaletteId } from '../types'
import { NumberField, Segmented, Slider } from './fields'

interface MandelbrotJuliaControlsProps {
  state: MandelbrotJuliaState
  activePreset: string | null
  cycling: boolean
  animatingC: boolean
  onChange: (patch: Partial<MandelbrotJuliaState>) => void
  onView: (view: MandelbrotJuliaState['view']) => void
  onC: (c: Complex) => void
  onPreset: (state: MandelbrotJuliaState) => void
  onJourney: (id: JourneyId) => void
  onCycle: () => void
  onAnimateC: () => void
}

export function MandelbrotJuliaControls({
  state, activePreset, cycling, animatingC, onChange, onView, onC, onPreset, onJourney, onCycle, onAnimateC,
}: MandelbrotJuliaControlsProps) {
  return (
    <div className="fractal-controls">
      <h2>Parameters</h2>
      <Segmented
        legend="View mode"
        options={[['linked', 'Linked'], ['mandelbrot', 'Mandelbrot'], ['julia', 'Julia']]}
        value={state.view}
        onChange={onView}
      />
      <fieldset>
        <legend>Julia parameter c</legend>
        <div className="fractal-fields-pair">
          <NumberField label="Re(c)" value={state.c.re} min={-COORDINATE_LIMIT} max={COORDINATE_LIMIT} step={0.001} onCommit={re => onC({ re, im: state.c.im })} />
          <NumberField label="Im(c)" value={state.c.im} min={-COORDINATE_LIMIT} max={COORDINATE_LIMIT} step={0.001} onCommit={im => onC({ re: state.c.re, im })} />
        </div>
      </fieldset>
      <NumberField
        label="Max iterations" value={state.iter} min={ITERATION_LIMITS.min} max={ITERATION_LIMITS.max} integer step={1}
        onCommit={iter => onChange({ iter })}
      />
      <Segmented
        legend="Coloring"
        options={[['bw', 'B&W'], ['discrete', 'Discrete'], ['smooth', 'Smooth']]}
        value={state.color}
        onChange={color => onChange({ color })}
      />
      <label className="fractal-field">
        Palette
        <select value={state.palette} disabled={state.color === 'bw'} onChange={event => onChange({ palette: event.currentTarget.value as PaletteId })}>
          {PALETTE_IDS.map(id => <option key={id} value={id}>{PALETTE_LABELS[id]}</option>)}
        </select>
      </label>
      <Slider
        label="Palette shift" value={state.shift} min={0} max={0.999} step={0.001} disabled={state.color === 'bw'}
        onChange={shift => onChange({ shift })} format={value => value.toFixed(3)}
      />
      <label className="fractal-field">
        Interior color
        <input type="color" value={state.interior} disabled={state.color === 'bw'} onChange={event => onChange({ interior: event.currentTarget.value })} />
      </label>
      <div className="fractal-actions">
        <button type="button" className="button" aria-pressed={cycling} disabled={state.color === 'bw'} onClick={onCycle}>Cycle palette</button>
        <button type="button" className="button" aria-pressed={animatingC} disabled={state.view === 'mandelbrot'} onClick={onAnimateC}>Animate c</button>
      </div>

      <details className="disclosure" open={state.journey !== null || undefined}>
        <summary>Guided Journeys</summary>
        <div className="fractal-disclosure-body">
          <div className="fractal-segmented">
            {JOURNEYS.map(journey => (
              <button key={journey.id} type="button" className="button" aria-pressed={state.journey === journey.id} onClick={() => onJourney(journey.id)}>
                {journey.name}
              </button>
            ))}
          </div>
        </div>
      </details>

      <details className="disclosure" open={state.inspector || undefined} onToggle={event => {
        const inspector = event.currentTarget.open
        if (inspector !== state.inspector) onChange({ inspector })
      }}>
        <summary>Precision Inspector</summary>
        <div className="fractal-disclosure-body">
          <Segmented
            legend="Arithmetic and coordinate precision"
            options={[['f64', 'Float64'], ['f32', 'Float32']]}
            value={state.precision}
            onChange={precision => onChange({ precision })}
          />
          <button type="button" className="button" onClick={() => onChange({ precision: state.precision === 'f64' ? 'f32' : 'f64' })}>
            Toggle Float64 ↔ Float32
          </button>
          {ESCAPE_PRESETS.filter(preset => preset.id.endsWith('wall')).map(preset => (
            <button key={preset.id} type="button" className="button fractal-preset" aria-pressed={activePreset === preset.id} onClick={() => onPreset(preset.state)}>
              <strong>{preset.name}</strong>
              <span>{preset.focus}</span>
            </button>
          ))}
        </div>
      </details>

      <details className="disclosure">
        <summary>Presets</summary>
        <div className="fractal-disclosure-body">
          {ESCAPE_PRESETS.filter(preset => !preset.id.endsWith('wall')).map(preset => (
            <button key={preset.id} type="button" className="button fractal-preset" aria-pressed={activePreset === preset.id} onClick={() => onPreset(preset.state)}>
              <strong>{preset.name}</strong>
              <span>{preset.focus}</span>
            </button>
          ))}
        </div>
      </details>
    </div>
  )
}
