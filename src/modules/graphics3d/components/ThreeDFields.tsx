import { useId, type ReactNode } from 'react'

interface ThreeDSliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  /** Readout formatter, e.g. degrees or a fixed number of decimals. */
  format?: (value: number) => string
  onChange: (value: number) => void
  disabled?: boolean
}

/** Labeled range input with a live numeric readout; values snap to the step's decimals. */
export function ThreeDSlider({ label, value, min, max, step, format = String, onChange, disabled }: ThreeDSliderProps) {
  const id = useId()
  const decimals = (String(step).split('.')[1] ?? '').length
  return (
    <div className="three-d-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(value)}</output>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={format(value)}
        onChange={event => onChange(Number(event.currentTarget.valueAsNumber.toFixed(decimals)))}
      />
    </div>
  )
}

export interface SegmentOption<Value extends string | number> {
  value: Value
  label: ReactNode
  /** Accessible name when `label` is an icon or abbreviation. */
  name?: string
}

interface ThreeDSegmentedProps<Value extends string | number> {
  label: string
  options: readonly SegmentOption<Value>[]
  value: Value
  onChange: (value: Value) => void
  /** Keeps the group label for assistive technology only. */
  hideLabel?: boolean
}

/** Mutually exclusive `aria-pressed` buttons inside a labeled fieldset. */
export function ThreeDSegmented<Value extends string | number>({ label, options, value, onChange, hideLabel }: ThreeDSegmentedProps<Value>) {
  return (
    <fieldset>
      <legend className={hideLabel ? 'visually-hidden' : undefined}>{label}</legend>
      <div className="three-d-segmented" data-count={options.length}>
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            className="button"
            aria-pressed={option.value === value}
            aria-label={option.name}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

interface ThreeDToggleProps {
  label: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
}

export function ThreeDToggle({ label, checked, onChange }: ThreeDToggleProps) {
  return (
    <label className="three-d-toggle">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.currentTarget.checked)} />
      {label}
    </label>
  )
}

export const formatDegrees = (value: number) => `${value}°`

export function formatFixed(digits: number) {
  return (value: number) => value.toFixed(digits)
}
