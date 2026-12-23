import { useEffect, useId, useState } from 'react'

interface CoordinateInputProps {
  label: string
  max: number
  value: number
  onChange: (value: number) => void
  validate?: (value: number) => string
  // Any change to this value, such as an edit elsewhere in the same geometry, clears a stale error.
  resetOn?: unknown
}

export function CoordinateInput({ label, max, value, onChange, validate, resetOn }: CoordinateInputProps) {
  const errorId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    setDraft(null)
  }, [value, max, resetOn])

  function commit() {
    if (draft === null) return
    const next = Number(draft)
    const inRange = draft !== '' && Number.isInteger(next) && next >= 0 && next <= max
    const message = !inRange
      ? `Enter an integer from 0 to ${max}.`
      : next === value ? '' : validate?.(next) ?? ''
    setError(message)
    setDraft(null)
    if (!message && next !== value) onChange(next)
  }

  return (
    <div className="tool-field">
      <label>
        {label}
        <input
          type="number" inputMode="numeric" min={0} max={max} step={1}
          value={draft ?? value}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={event => {
            setError('')
            setDraft(event.currentTarget.value)
          }}
          onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            } else if (event.key === 'Escape') {
              setDraft(null)
              setError('')
            }
          }}
        />
      </label>
      {error && <p id={errorId} className="field-error" role="alert">{error}</p>}
    </div>
  )
}
