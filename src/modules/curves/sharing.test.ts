import { describe, expect, it } from 'vitest'
import { defaultConfig } from './config'
import { curveUrl, decodeSharedConfig, MAX_CONFIG_FILE_BYTES, MAX_SHARED_URL_LENGTH, parseConfig, serializeConfig } from './sharing'

function encodedSearch(value: unknown) {
  return '?config=' + Buffer.from(JSON.stringify(value)).toString('base64url')
}

describe('curve configuration sharing', () => {
  it.each(['epicycloid', 'epitrochoid'] as const)('uses a stable, URL-safe %s route and round trips', kind => {
    const config = defaultConfig(kind)
    const url = curveUrl(config)
    expect(url).toMatch(new RegExp(`^/curves/${kind}\\?config=[A-Za-z0-9_-]+$`))
    expect(url.length).toBeLessThan(MAX_SHARED_URL_LENGTH)
    expect(decodeSharedConfig(new URL(url, 'https://example.test').search)).toEqual({ ok: true, value: config })
    expect(curveUrl({ ...config, appearance: { ...config.appearance, color: config.appearance.color.toUpperCase() } })).toBe(url)
  })

  it('returns null without a configuration parameter', () => {
    expect(decodeSharedConfig('')).toBeNull()
    expect(decodeSharedConfig('?mode=gallery')).toBeNull()
  })

  it.each(['?config=', '?config=%2B', '?config=a', '?config=eyJ9&config=eyJ9'])('rejects malformed share data in %s', search => {
    expect(decodeSharedConfig(search)).toMatchObject({ ok: false, error: /malformed/ })
  })

  it('enforces the share URL size limit before decoding', () => {
    const search = `?config=${'a'.repeat(MAX_SHARED_URL_LENGTH)}`
    expect(decodeSharedConfig(search)).toMatchObject({ ok: false, error: /1800/ })
  })

  it('validates version and appearance data from decoded URLs', () => {
    const config = defaultConfig('epitrochoid')
    expect(decodeSharedConfig(encodedSearch({ ...config, version: 2 }))).toMatchObject({ ok: false, error: /version/ })
    expect(decodeSharedConfig(encodedSearch({
      ...config,
      appearance: { ...config.appearance, color: 'red' },
    }))).toMatchObject({ ok: false, error: /hexadecimal/ })
  })
})

describe('JSON configuration files', () => {
  it('round trips canonical JSON and accepts a byte-order mark', () => {
    const config = defaultConfig('epicycloid')
    const json = serializeConfig(config)
    expect(parseConfig('\uFEFF' + json)).toEqual({ ok: true, value: config })
    expect(parseConfig(JSON.stringify({ ...config, extra: 'data outside the schema' }))).toEqual({ ok: true, value: config })
  })

  it('throws when asked to serialize invalid geometry', () => {
    const config = defaultConfig('epicycloid')
    expect(() => serializeConfig({ ...config, geometry: { ...config.geometry, R: 0 } })).toThrow(/radii/)
  })

  it('rejects malformed JSON separately from unsupported configuration versions', () => {
    expect(parseConfig('{bad json')).toMatchObject({ ok: false, error: /invalid JSON/ })
    expect(parseConfig('null')).toMatchObject({ ok: false, error: /version/ })
  })

  it('enforces both the string and UTF-8 byte limits', () => {
    expect(parseConfig(' '.repeat(MAX_CONFIG_FILE_BYTES + 1))).toMatchObject({ ok: false, error: /size limit/ })
    expect(parseConfig('å'.repeat(MAX_CONFIG_FILE_BYTES / 2 + 1))).toMatchObject({ ok: false, error: /size limit/ })
  })
})
