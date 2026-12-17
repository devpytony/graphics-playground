import { describe, expect, it } from 'vitest'
import { defaultConfig, tracerDistance, validateConfig } from './config'

describe('curve configuration', () => {
  it('accepts both defaults and derives the tracing distance from the curve', () => {
    const epicycloid = defaultConfig('epicycloid')
    const epitrochoid = defaultConfig('epitrochoid')

    expect(validateConfig(epicycloid)).toEqual({ ok: true, value: epicycloid })
    expect(validateConfig(epitrochoid)).toEqual({ ok: true, value: epitrochoid })
    expect(tracerDistance(epicycloid)).toBe(epicycloid.geometry.r)
    expect(tracerDistance(epitrochoid)).toBeCloseTo(4.2)
  })

  it('canonicalizes recognized fields and excludes additional data', () => {
    const config = defaultConfig('epicycloid')
    const imported = {
      unexpected: 'extra',
      ...config,
      appearance: { ...config.appearance, color: '#85CEFA', onClick: 'extra' },
    }

    expect(validateConfig(imported)).toEqual({ ok: true, value: config })
  })

  it.each([null, {}, { version: 2 }, { version: '1' }])('rejects an unsupported version: %j', value => {
    expect(validateConfig(value)).toMatchObject({ ok: false, error: expect.stringContaining('version 1') })
  })

  it.each([Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, 0, -1, 1000.001, 0.1001, '1.5'])(
    'rejects an invalid radius: %j',
    R => {
      const config = defaultConfig('epicycloid')
      expect(validateConfig({ ...config, geometry: { ...config.geometry, R } })).toMatchObject({ ok: false })
    },
  )

  it('rejects invalid values independently across config groups', () => {
    const config = defaultConfig('epicycloid')
    const invalid = [
      { ...config, kind: 'circle' },
      { ...config, geometry: { ...config.geometry, ratio: 1.1 } },
      { ...config, duration: { ...config.duration, mode: 'forever' } },
      { ...config, duration: { ...config.duration, revolutions: 1.2 } },
      { ...config, sampling: { samplesPerRevolution: 4001 } },
      { ...config, appearance: { ...config.appearance, mode: 'random' } },
      { ...config, appearance: { ...config.appearance, color: '#abc' } },
      { ...config, appearance: { ...config.appearance, opacity: 1.01 } },
      { ...config, appearance: { ...config.appearance, glow: 'false' } },
      { ...config, viewport: { zoom: 0 } },
    ]
    for (const candidate of invalid) {
      expect(validateConfig(candidate)).toMatchObject({ ok: false })
    }
  })

  it('rejects a complete duration beyond the closure limit and accepts the same radii in custom mode', () => {
    const config = defaultConfig('epicycloid')
    config.geometry = { R: 0.101, r: 0.103, ratio: 1 }

    expect(validateConfig(config)).toMatchObject({
      ok: false,
      error: expect.stringContaining('does not close within 100 revolutions'),
    })
    config.duration.mode = 'custom'
    expect(validateConfig(config)).toEqual({ ok: true, value: config })
  })
})
