import { memo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { CurveConfig } from '../config'
import { curatedPresets } from '../presets'
import { readSavedPresets, savePreset } from '../savedPresets'

interface PresetToolsProps {
  config: CurveConfig
  onSelect: (config: CurveConfig) => void
}

export const PresetTools = memo(function PresetTools({ config, onSelect }: PresetToolsProps) {
  const [saved, setSaved] = useState(readSavedPresets)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const curated = curatedPresets.filter(preset => preset.config.kind === config.kind)
  const local = saved.presets.filter(preset => preset.config.kind === config.kind)

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    const result = savePreset(name, config)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError('')
    setName('')
    setSaved(readSavedPresets())
    setMessage(`Saved “${result.preset.name}” in this browser.`)
  }

  function choosePreset(id: string) {
    const preset = [...curated, ...local].find(candidate => candidate.id === id)
    if (preset) onSelect(preset.config)
  }

  return (
    <details className="disclosure preset-tools">
      <summary>Presets</summary>
      <div className="tool-fields">
        <label className="tool-field">
          Load a preset
          <select value="" onChange={event => choosePreset(event.currentTarget.value)}>
            <option value="" disabled>Choose a preset</option>
            <optgroup label="Curated presets">
              {curated.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            </optgroup>
            {!!local.length && <optgroup label="Saved in this browser">
              {local.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            </optgroup>}
          </select>
        </label>
        <form className="tool-fields" onSubmit={handleSave}>
          <label className="tool-field">
            Preset name
            <input value={name} onChange={event => setName(event.currentTarget.value)} maxLength={48} required />
          </label>
          <button type="submit" className="button">Save preset</button>
        </form>
        {(error || saved.error) && <p className="field-error" role="alert">{error || saved.error}</p>}
        {message && <p className="tool-message" role="status">{message}</p>}
        <Link to="/gallery">Browse the gallery <span aria-hidden="true">→</span></Link>
      </div>
    </details>
  )
})
