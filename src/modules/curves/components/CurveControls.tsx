import { memo, useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { radiusDecimalPlaces } from '../algorithms/limits'
import { createSamplingPlan, type SamplingPlan } from '../algorithms/sampling'
import { curveLimits, type CurveConfig } from '../config'
import './controls.css'

type NumericLimits = { min: number; max: number; step: number }

interface NumberControlProps {
  label: string
  limits: NumericLimits
  value: number
  onChange: (value: number) => boolean
  sliderStops?: number[]
}

const radiusSliderStops: number[] = [curveLimits.radius.min]
for (const scale of [0.1, 1, 10, 100]) {
  const increment = scale / 10
  for (let index = 1; index <= 90; index++) {
    radiusSliderStops.push(Number((scale + index * increment).toFixed(radiusDecimalPlaces)))
  }
}

function getRadiusStops(config: CurveConfig, key: 'R' | 'r') {
  const currentRadius = config.geometry[key]
  const candidates = [...new Set([...radiusSliderStops, currentRadius])].sort((a, b) => a - b)

  return candidates.filter(radius => {
    if (radius === currentRadius || config.duration.mode === 'infinite') return true
    try {
      createSamplingPlan({ ...config, geometry: { ...config.geometry, [key]: radius } })
      return true
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      return false
    }
  })
}

function NumberControl({ label, limits, value, onChange, sliderStops }: NumberControlProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const { min, max, step } = limits

  function updateSlider(next: number) {
    setDraft(null)
    onChange(sliderStops ? sliderStops[next] : next)
  }

  function commitDraft() {
    if (draft === null) return
    const next = draft.trim() === '' ? Number.NaN : Number(draft)
    if (next !== value) onChange(next)
    setDraft(null)
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitDraft()
    } else if (event.key === 'Escape' && draft !== null) {
      event.stopPropagation()
      setDraft(null)
    }
  }

  return (
    <div className="curve-value-field">
      <label htmlFor={id}>{label}</label>
      <div className="curve-value-inputs">
        <input
          type="range"
          min={sliderStops ? 0 : min}
          max={sliderStops ? sliderStops.length - 1 : max}
          step={sliderStops ? 1 : step}
          value={sliderStops ? sliderStops.indexOf(value) : value}
          disabled={sliderStops?.length === 1}
          aria-label={`${label} slider`}
          aria-valuetext={sliderStops ? String(value) : undefined}
          onChange={event => updateSlider(event.currentTarget.valueAsNumber)}
        />
        <input
          type="number"
          id={id}
          min={min}
          max={max}
          step={step}
          inputMode={step < 1 ? 'decimal' : 'numeric'}
          value={draft ?? value}
          onChange={event => setDraft(event.currentTarget.value)}
          onBlur={commitDraft}
          onKeyDown={handleKey}
        />
      </div>
    </div>
  )
}

interface ColorControlProps {
  label: string
  value: string
  onChange: (value: string) => boolean
}

function ColorControl({ label, value, onChange }: ColorControlProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)

  function commitDraft() {
    if (draft === null) return
    const next = draft.trim()
    if (next !== value) onChange(next)
    setDraft(null)
  }

  return (
    <div className="curve-value-field">
      <label htmlFor={id}>{label}</label>
      <div className="curve-color-inputs">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          onChange={event => onChange(event.currentTarget.value)}
        />
        <input
          type="text"
          id={id}
          value={draft ?? value}
          maxLength={7}
          spellCheck={false}
          autoCapitalize="off"
          onChange={event => setDraft(event.currentTarget.value)}
          onBlur={commitDraft}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commitDraft()
            } else if (event.key === 'Escape' && draft !== null) {
              event.stopPropagation()
              setDraft(null)
            }
          }}
        />
      </div>
    </div>
  )
}

interface CurveControlsProps {
  config: CurveConfig
  plan: SamplingPlan
  onChange: (next: CurveConfig) => boolean
}

const appearanceToggles = [
  ['glow', 'Glow'],
  ['grid', 'Grid'],
  ['geometry', 'Geometry'],
  ['tracingPoint', 'Tracing point'],
] as const

const durationModes = [
  ['complete', 'Complete curve'],
  ['custom', 'Custom revolutions'],
  ['infinite', 'Infinite'],
] as const

const colorModes = [
  ['monochrome', 'Monochrome'],
  ['gradient', 'Gradient'],
  ['spectrum', 'Spectrum'],
  ['per-revolution', 'Per revolution'],
] as const

export const CurveControls = memo(function CurveControls({ config, plan, onChange }: CurveControlsProps) {
  const headingId = useId()
  const durationId = useId()
  const colorModeId = useId()
  const { geometry, duration, sampling, appearance, viewport } = config
  const changeGeometry = (next: Partial<CurveConfig['geometry']>) =>
    onChange({ ...config, geometry: { ...geometry, ...next } })
  const changeDuration = (next: Partial<CurveConfig['duration']>) =>
    onChange({ ...config, duration: { ...duration, ...next } })
  const changeAppearance = (next: Partial<CurveConfig['appearance']>) =>
    onChange({ ...config, appearance: { ...appearance, ...next } })
  const changeZoom = (zoom: number) => onChange({ ...config, viewport: { zoom } })

  return (
    <>
      <section className="curve-controls-section" aria-labelledby={headingId}>
        <h2 id={headingId}>Parameters</h2>
        <NumberControl
          label="Fixed radius (R)"
          limits={curveLimits.radius}
          value={geometry.R}
          onChange={R => changeGeometry({ R })}
          sliderStops={getRadiusStops(config, 'R')}
        />
        <NumberControl
          label="Rolling radius (r)"
          limits={curveLimits.radius}
          value={geometry.r}
          onChange={r => changeGeometry({ r })}
          sliderStops={getRadiusStops(config, 'r')}
        />
        {config.kind === 'epitrochoid' && (
          <NumberControl
            label="Tracing offset (d/r)"
            limits={curveLimits.ratio}
            value={geometry.ratio}
            onChange={ratio => changeGeometry({ ratio })}
          />
        )}
        <div className="curve-value-field">
          <label htmlFor={durationId}>Duration</label>
          <select id={durationId} value={duration.mode} onChange={event => changeDuration({
            mode: event.currentTarget.value as CurveConfig['duration']['mode'],
          })}>
            {durationModes.map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
          </select>
        </div>
        {duration.mode === 'custom' && (
          <NumberControl
            label="Revolutions"
            limits={curveLimits.revolutions}
            value={duration.revolutions}
            onChange={revolutions => changeDuration({ revolutions })}
          />
        )}
        <NumberControl
          label="Samples per revolution"
          limits={curveLimits.samplesPerRevolution}
          value={sampling.samplesPerRevolution}
          onChange={samplesPerRevolution => onChange({ ...config, sampling: { samplesPerRevolution } })}
        />
        {plan.samplesPerRevolution > sampling.samplesPerRevolution && (
          <p className="curve-controls-hint">Sampling increased to {plan.samplesPerRevolution.toLocaleString('en-US')} per revolution for this radius ratio.</p>
        )}
      </section>

      <details className="disclosure curve-appearance">
        <summary>Appearance</summary>
        <div className="curve-controls-section">
          <div className="curve-value-field">
            <label htmlFor={colorModeId}>Color mode</label>
            <select id={colorModeId} value={appearance.mode} onChange={event => changeAppearance({
              mode: event.currentTarget.value as CurveConfig['appearance']['mode'],
            })}>
              {colorModes.map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          </div>
          <ColorControl label="Stroke color" value={appearance.color} onChange={color => changeAppearance({ color })} />
          {appearance.mode === 'gradient' && (
            <ColorControl
              label="Gradient end color"
              value={appearance.secondaryColor}
              onChange={secondaryColor => changeAppearance({ secondaryColor })}
            />
          )}
          <ColorControl
            label="Background color"
            value={appearance.background}
            onChange={background => changeAppearance({ background })}
          />
          <NumberControl
            label="Line width"
            limits={curveLimits.lineWidth}
            value={appearance.lineWidth}
            onChange={lineWidth => changeAppearance({ lineWidth })}
          />
          <NumberControl
            label="Opacity"
            limits={curveLimits.opacity}
            value={appearance.opacity}
            onChange={opacity => changeAppearance({ opacity })}
          />
          <div className="curve-toggle-grid">
            {appearanceToggles.map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={appearance[key]}
                  onChange={event => changeAppearance({ [key]: event.currentTarget.checked })}
                />
                {label}
              </label>
            ))}
          </div>
          <NumberControl label="Zoom" limits={curveLimits.zoom} value={viewport.zoom} onChange={changeZoom} />
          <button className="button curve-fit" type="button" onClick={() => changeZoom(1)}>Fit</button>
        </div>
      </details>
    </>
  )
})
