import { describe, expect, it, vi } from 'vitest'
import { defaultConfig } from './config'
import { readSavedPresets, removeSavedPreset, savePreset, SAVED_PRESET_KEY_PREFIX, SAVED_PRESET_LIMIT } from './savedPresets'

class MemoryStorage {
  private values = new Map<string, string>()

  get length() {
    return this.values.size
  }

  key(index: number) {
    return [...this.values.keys()][index] ?? null
  }

  getItem(key: string) {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string) {
    this.values.set(key, value)
  }

  removeItem(key: string) {
    this.values.delete(key)
  }
}

const config = defaultConfig('epitrochoid')

describe('local preset storage', () => {
  it('saves normalized configurations to independent keys and removes a named entry by id', () => {
    const storage = new MemoryStorage()
    storage.setItem('unrelated-setting', 'value')
    const first = savePreset('  First preset  ', config, storage)
    const second = savePreset('First preset', { ...config, viewport: { zoom: 2 } }, storage)
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(first.preset.name).toBe('First preset')
    expect(first.preset.id).not.toBe(second.preset.id)
    expect(readSavedPresets(storage).presets).toEqual(expect.arrayContaining([first.preset, second.preset]))
    expect(removeSavedPreset(first.preset.id, storage)).toEqual({ ok: true })
    expect(removeSavedPreset(first.preset.id, storage)).toEqual({ ok: true })
    expect(readSavedPresets(storage)).toEqual({ presets: [second.preset] })
    expect(storage.getItem('unrelated-setting')).toBe('value')
  })

  it('keeps valid presets and reports unreadable records', () => {
    const storage = new MemoryStorage()
    const saved = savePreset('Valid preset', config, storage)
    const key = SAVED_PRESET_KEY_PREFIX + 'a'.repeat(32)
    storage.setItem(key, 'corrupt')
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(readSavedPresets(storage)).toEqual({
      presets: [saved.preset],
      error: 'Some saved presets could not be restored.',
    })
    expect(storage.getItem(key)).toBe('corrupt')
  })

  it('rejects invalid names, identifiers, and configurations before writing', () => {
    const storage = new MemoryStorage()
    const invalidGeometry = { ...config, geometry: { ...config.geometry, r: 0 } }
    expect(savePreset('  ', config, storage)).toMatchObject({ ok: false, error: /name/ })
    expect(savePreset('x'.repeat(49), config, storage)).toMatchObject({ ok: false, error: /48/ })
    expect(savePreset('broken config', invalidGeometry, storage)).toMatchObject({ ok: false, error: /radii/ })
    expect(removeSavedPreset('unrelated-setting', storage)).toMatchObject({ ok: false, error: /identifier/ })
    expect(storage.length).toBe(0)
  })

  it('returns actionable errors when reads, writes, or removals are blocked', () => {
    const storage = new MemoryStorage()
    const throwQuotaError = () => { throw new DOMException('Full', 'QuotaExceededError') }
    const throwSecurityError = () => { throw new DOMException('Blocked', 'SecurityError') }
    vi.spyOn(storage, 'length', 'get').mockImplementationOnce(throwSecurityError)
    vi.spyOn(storage, 'setItem').mockImplementationOnce(throwQuotaError)
    vi.spyOn(storage, 'removeItem').mockImplementationOnce(throwSecurityError)

    expect(readSavedPresets(storage)).toMatchObject({ presets: [], error: /unavailable/ })
    expect(savePreset('Valid', config, storage)).toMatchObject({ ok: false, error: /blocked or full/ })
    expect(removeSavedPreset('a'.repeat(32), storage)).toMatchObject({ ok: false, error: /blocked/ })
    expect(storage.length).toBe(0)
  })

  it('preserves existing presets if another tab fills the final slot during a save', () => {
    const storage = new MemoryStorage()
    for (let index = 0; index < SAVED_PRESET_LIMIT - 1; index++) {
      expect(savePreset(`Preset ${index + 1}`, config, storage).ok).toBe(true)
    }
    const setItem = storage.setItem.bind(storage)
    vi.spyOn(storage, 'setItem').mockImplementationOnce((key, value) => {
      setItem(SAVED_PRESET_KEY_PREFIX + 'a'.repeat(32), JSON.stringify({
        name: 'From another tab',
        config,
        createdAt: Date.now(),
      }))
      setItem(key, value)
    })

    expect(savePreset('Overflow', config, storage)).toMatchObject({ ok: false, error: /limit/ })
    expect(storage.length).toBe(SAVED_PRESET_LIMIT)
    const { presets } = readSavedPresets(storage)
    expect(presets.map(preset => preset.name)).toContain('From another tab')
    expect(presets.map(preset => preset.name)).not.toContain('Overflow')
    expect(savePreset('Already full', config, storage)).toMatchObject({ ok: false, error: /limit/ })
  })
})
