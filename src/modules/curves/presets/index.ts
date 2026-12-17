import { validateConfig, type CurveConfig } from '../config'
import dataset from './curated.json' with { type: 'json' }

export interface CuratedPreset {
  id: string
  name: string
  config: CurveConfig
}

export const curatedPresets: readonly CuratedPreset[] = dataset.map(({ id, name, config }) => {
  const result = validateConfig(config)
  if (!result.ok) throw new Error(`Invalid curated preset "${id}": ${result.error}`)
  return { id, name, config: result.value }
})
