import { validateConfig, type CurveConfig } from './config'
import { MAX_CONFIG_FILE_BYTES } from './sharing'

export const SAVED_PRESET_KEY_PREFIX = 'graphics-playground:preset:v1:'
export const SAVED_PRESET_LIMIT = 40
export const SAVED_PRESET_NAME_LIMIT = 48

export interface SavedPreset {
  id: string
  name: string
  config: CurveConfig
}

type PresetStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
type PresetEntry = SavedPreset & { createdAt: number }
type StorageError = { ok: false; error: string }

function presetName(value: unknown) {
  if (typeof value !== 'string') return null
  const name = value.trim()
  if (!name || [...name].length > SAVED_PRESET_NAME_LIMIT || /[\u0000-\u001f\u007f]/.test(name)) return null
  return name
}

function isId(id: string) {
  return /^[0-9a-f]{32}$/.test(id)
}

function readEntry(id: string, text: string): PresetEntry | null {
  if (!isId(id) || text.length > MAX_CONFIG_FILE_BYTES) return null

  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null
  const { name: rawName, config, createdAt } = data as Record<string, unknown>
  const name = presetName(rawName)
  if (!name || typeof createdAt !== 'number' || !Number.isSafeInteger(createdAt) || createdAt < 0) return null
  const validation = validateConfig(config)
  return validation.ok ? { id, name, config: validation.value, createdAt } : null
}

function collectEntries(storage: PresetStorage) {
  const entries: PresetEntry[] = []
  let skipped = false
  const keys = storage.length
  for (let index = 0; index < keys; index++) {
    const key = storage.key(index)
    if (!key?.startsWith(SAVED_PRESET_KEY_PREFIX)) continue
    const text = storage.getItem(key)
    if (text === null) continue
    const entry = readEntry(key.slice(SAVED_PRESET_KEY_PREFIX.length), text)
    if (entry) entries.push(entry)
    else skipped = true
  }
  return { entries, skipped }
}

export function readSavedPresets(storage?: PresetStorage): { presets: SavedPreset[]; error?: string } {
  try {
    const { entries, skipped } = collectEntries(storage ?? window.localStorage)
    entries.sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
    const presets = entries.slice(0, SAVED_PRESET_LIMIT).map(({ id, name, config }) => ({ id, name, config }))
    return skipped ? { presets, error: 'Some saved presets could not be restored.' } : { presets }
  } catch {
    return { presets: [], error: 'Saved presets are unavailable in this browser.' }
  }
}

export function savePreset(
  name: string,
  config: CurveConfig,
  storage?: PresetStorage,
): { ok: true; preset: SavedPreset } | StorageError {
  const normalizedName = presetName(name)
  if (!normalizedName) {
    return { ok: false, error: `Enter a preset name from 1 to ${SAVED_PRESET_NAME_LIMIT} characters.` }
  }
  const validation = validateConfig(config)
  if (!validation.ok) return validation

  try {
    const local = storage ?? window.localStorage
    const full: StorageError = { ok: false, error: `Remove a saved preset before adding another. The limit is ${SAVED_PRESET_LIMIT}.` }
    if (collectEntries(local).entries.length >= SAVED_PRESET_LIMIT) return full

    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
    const key = SAVED_PRESET_KEY_PREFIX + id
    const preset = { id, name: normalizedName, config: validation.value }
    local.setItem(key, JSON.stringify({ name: preset.name, config: preset.config, createdAt: Date.now() }))

    // Independent writes from multiple tabs keep separate keys. Roll back this
    // entry if another tab filled the last slot while this save was in progress.
    if (collectEntries(local).entries.length > SAVED_PRESET_LIMIT) {
      local.removeItem(key)
      return full
    }
    return { ok: true, preset }
  } catch {
    return { ok: false, error: 'The preset could not be saved. Browser storage may be blocked or full.' }
  }
}

export function removeSavedPreset(id: string, storage?: PresetStorage): { ok: true } | StorageError {
  if (!isId(id)) return { ok: false, error: 'The preset identifier is invalid.' }

  try {
    const local = storage ?? window.localStorage
    local.removeItem(SAVED_PRESET_KEY_PREFIX + id)
    return { ok: true }
  } catch {
    return { ok: false, error: 'The preset could not be removed. Browser storage may be blocked.' }
  }
}
