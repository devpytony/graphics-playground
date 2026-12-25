import { useId, useState } from 'react'

interface NumberFieldProps {
  label: string
  value: number
  min: number
  max: number
  integer?: boolean
  step?: number | 'any'
  onCommit: (value: number) => void
}

/** Number input that commits every valid keystroke and keeps an invalid draft visible with an explanation. */
export function NumberField({ label, value, min, max, integer = false, step = 'any', onCommit }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const errorId = useId()
  const shown = draft ?? String(value)
  const valid = (raw: string) => {
    const number = raw.trim() ? Number(raw) : Number.NaN
    return number >= min && number <= max && (!integer || Number.isInteger(number))
  }
  const invalid = draft !== null && !valid(draft)
  return (
    <div className="fractal-field">
      <label>
        {label}
        <input
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          min={min}
          max={max}
          step={step}
          value={shown}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={event => {
            const raw = event.currentTarget.value
            setDraft(raw)
            if (valid(raw)) onCommit(Number(raw))
          }}
          onBlur={() => setDraft(null)}
        />
      </label>
      {invalid && (
        <p className="field-error" id={errorId}>
          Enter {integer ? 'a whole number' : 'a number'} from {min} to {max.toLocaleString('en-US')}.
        </p>
      )}
    </div>
  )
}

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  disabled?: boolean
  onChange: (value: number) => void
  format?: (value: number) => string
}

export function Slider({ label, value, min, max, step, disabled, onChange, format = String }: SliderProps) {
  const id = useId()
  return (
    <div className="fractal-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(value)}</output>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-valuetext={format(value)}
        onChange={event => onChange(event.currentTarget.valueAsNumber)}
      />
    </div>
  )
}

interface SegmentedProps<T extends string | number> {
  legend: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
}

export function Segmented<T extends string | number>({ legend, options, value, onChange }: SegmentedProps<T>) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="fractal-segmented">
        {options.map(([option, label]) => (
          <button key={option} type="button" className="button" aria-pressed={option === value} onClick={() => onChange(option)}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
