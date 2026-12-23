import { describe, expect, it } from 'vitest'
import {
  defaultLineClippingShareConfig, defaultLineDrawingShareConfig, encodeLineClippingShare,
  encodeLineDrawingShare, MAX_SHARED_URL_LENGTH, parseLineClippingShare, parseLineDrawingShare,
} from './sharing'
import type { FreeformShareConfig, LineClippingShareConfig, LineDrawingShareConfig, SharePlaybackState } from './sharing'

const paused: SharePlaybackState = { step: 2, phase: 'paused' }
const drawingPaused: SharePlaybackState = { step: 3, phase: 'paused' }

describe('Line Drawing share URLs', () => {
  it('encodes the default Single Line preset as a readable canonical query', () => {
    const config = defaultLineDrawingShareConfig()
    expect(encodeLineDrawingShare(config)).toBe('?grid=16&a=2,2&b=15,7')
    expect(parseLineDrawingShare('')).toEqual({ ok: true, value: config, step: null })
    expect(parseLineDrawingShare('?')).toEqual({ ok: true, value: config, step: null })
  })

  it('round-trips Single Line geometry, every visual toggle and paused step state', () => {
    const config: LineDrawingShareConfig = {
      mode: 'line', grid: 32, a: { x: 1, y: 2 }, b: { x: 31, y: 30 },
      gridLines: false, coords: false, ideal: false, pixels: false,
    }
    const url = encodeLineDrawingShare(config, drawingPaused)
    expect(url).toBe('?grid=32&a=1,2&b=31,30&gridLines=0&coords=0&ideal=0&pixels=0&step=3')
    expect(parseLineDrawingShare(url)).toEqual({ ok: true, value: config, step: 3 })
  })

  it('round-trips String Art and Radial modes with canonical parameter order', () => {
    const stringArt: LineDrawingShareConfig = {
      mode: 'string-art', grid: 64, layout: 'four-quadrant', lines: 12, palette: 'blue-amber',
      gridLines: true, coords: true,
    }
    expect(encodeLineDrawingShare(stringArt)).toBe(
      '?mode=string-art&grid=64&layout=four-quadrant&lines=12&palette=blue-amber',
    )
    expect(parseLineDrawingShare(encodeLineDrawingShare(stringArt))).toEqual({
      ok: true, value: stringArt, step: null,
    })

    const radial: LineDrawingShareConfig = {
      mode: 'radial', grid: 64, rays: 16, palette: 'spectrum', gridLines: false, coords: false,
    }
    const url = encodeLineDrawingShare(radial, drawingPaused)
    expect(url).toBe('?mode=radial&grid=64&rays=16&palette=spectrum&gridLines=0&coords=0&step=3')
    expect(parseLineDrawingShare(url)).toEqual({ ok: true, value: radial, step: 3 })
  })

  it('omits a completed, terminal, negative or non-integer step', () => {
    const config = defaultLineDrawingShareConfig()
    expect(encodeLineDrawingShare(config, { step: 3, phase: 'completed' })).toBe('?grid=16&a=2,2&b=15,7')
    expect(encodeLineDrawingShare(config, { step: 13, phase: 'paused' })).toBe('?grid=16&a=2,2&b=15,7')
    expect(encodeLineDrawingShare(config, { step: -1, phase: 'paused' })).toBe('?grid=16&a=2,2&b=15,7')
    expect(encodeLineDrawingShare(config, { step: 1.5, phase: 'paused' })).toBe('?grid=16&a=2,2&b=15,7')
    expect(encodeLineDrawingShare(config, { step: 3, phase: 'running' })).toBe('?grid=16&a=2,2&b=15,7')
    expect(parseLineDrawingShare('?grid=16&a=2,2&b=15,7&step=13')).toMatchObject({ ok: false })
  })

  it('accepts explicit default spellings and normalizes them when encoded again', () => {
    const parsed = parseLineDrawingShare('?mode=line&grid=16&a=2,2&b=15,7&gridLines=1&coords=1&ideal=1&pixels=1')
    expect(parsed).toMatchObject({ ok: true, value: defaultLineDrawingShareConfig(), step: null })
    if (parsed.ok) expect(encodeLineDrawingShare(parsed.value)).toBe('?grid=16&a=2,2&b=15,7')
  })
})

describe('Line Clipping share URLs', () => {
  it('encodes and parses the default Rectangle preset', () => {
    const config = defaultLineClippingShareConfig()
    expect(encodeLineClippingShare(config)).toBe('?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,24')
    expect(parseLineClippingShare('')).toEqual({ ok: true, value: config, step: null })
    expect(parseLineClippingShare(encodeLineClippingShare(config))).toEqual({ ok: true, value: config, step: null })
  })

  it('round-trips rectangle display toggles and a valid paused clipping step', () => {
    const config: LineClippingShareConfig = {
      mode: 'rectangle', grid: 32, a: { x: 3, y: 10 }, b: { x: 29, y: 23 },
      rect: { xMin: 8, yMin: 8, xMax: 24, yMax: 24 },
      codes: true, rasterization: true, gridLines: false, coords: false,
    }
    const url = encodeLineClippingShare(config, paused)
    expect(url).toBe('?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,24&codes=1&rast=1&gridLines=0&coords=0&step=2')
    expect(parseLineClippingShare(url)).toEqual({ ok: true, value: config, step: 2 })
  })

  it('round-trips a strictly convex Freeform polygon and exact floating-point clipping state', () => {
    const config: FreeformShareConfig = {
      mode: 'freeform', grid: 32, a: { x: 3, y: 13 }, b: { x: 29, y: 21 },
      poly: [{ x: 7, y: 7 }, { x: 25, y: 7 }, { x: 21, y: 25 }, { x: 11, y: 25 }],
      rasterization: true, gridLines: false, coords: true,
    }
    const url = encodeLineClippingShare(config)
    expect(url).toBe('?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,21,25,11,25&rast=1&gridLines=0')
    expect(parseLineClippingShare(url)).toEqual({ ok: true, value: config, step: null })
  })

  it('includes only mid-run steps and rejects a step at the finished state', () => {
    const config = defaultLineClippingShareConfig()
    expect(encodeLineClippingShare(config, { step: 2, phase: 'running' })).not.toContain('&step=')
    expect(encodeLineClippingShare(config, { step: 3, phase: 'paused' })).not.toContain('&step=')
    expect(encodeLineClippingShare(config, { step: 5, phase: 'completed' })).not.toContain('&step=')
    expect(parseLineClippingShare(`${encodeLineClippingShare(config)}&step=3`)).toMatchObject({ ok: false })
  })

  it.each([[9, 24], [24, 9], [9, 9]])('preserves one-cell extents up to (%i, %i)', (xMax, yMax) => {
    const config = { ...defaultLineClippingShareConfig(), rect: { xMin: 8, yMin: 8, xMax, yMax } }
    expect(parseLineClippingShare(encodeLineClippingShare(config))).toEqual({ ok: true, value: config, step: null })
  })

  it('rejects a collapsed rectangle in both directions', () => {
    const config = { ...defaultLineClippingShareConfig(), rect: { xMin: 8, yMin: 8, xMax: 8, yMax: 24 } }
    expect(() => encodeLineClippingShare(config)).toThrow(RangeError)
    expect(parseLineClippingShare('?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,8,24')).toMatchObject({ ok: false })
  })
})

describe('strict share-link validation', () => {
  it.each([
    ['duplicate raw key', '?grid=16&grid=32&a=2,2&b=15,7', 'appears more than once'],
    ['duplicate decoded key', '?grid=16&%67rid=32&a=2,2&b=15,7', 'appears more than once'],
    ['malformed percent escape', '?grid=%ZZ&a=2,2&b=15,7', 'invalid URL encoding'],
    ['missing endpoint', '?grid=16&a=2,2', 'setting is required'],
    ['out-of-range x coordinate', '?grid=16&a=16,2&b=15,7', 'endpoint is outside'],
    ['negative coordinate', '?grid=16&a=-1,2&b=15,7', 'endpoint is outside'],
    ['fractional coordinate', '?grid=16&a=2.5,2&b=15,7', 'must be an integer'],
    ['unsupported line grid', '?grid=20&a=2,2&b=15,7', 'grid size is not supported'],
    ['invalid boolean encoding', '?grid=16&a=2,2&b=15,7&pixels=false', 'toggle must be 0 or 1'],
    ['unknown setting', '?grid=16&a=2,2&b=15,7&secret=x', 'unsupported setting'],
    ['unsupported mode', '?mode=bezier&grid=16&a=2,2&b=15,7', 'mode is not supported'],
    ['noncanonical integer', '?grid=016&a=2,2&b=15,7', 'must be an integer'],
    ['line missing required field', '?grid=16&a=2,2', 'setting is required'],
  ])('rejects %s and describes the default fallback', (_label, query, message) => {
    expect(parseLineDrawingShare(query)).toMatchObject({
      ok: false,
      error: expect.stringContaining(message),
    })
    const result = parseLineDrawingShare(query)
    if (!result.ok) expect(result.error).toContain('default preset will be used')
  })

  it.each([
    ['malformed pair', '?grid=16&a=2,2&b', 'malformed'],
    ['duplicate parameter', '?mode=rectangle&mode=freeform', 'appears more than once'],
    ['oversized query', `?${'x'.repeat(MAX_SHARED_URL_LENGTH)}`, 'too long'],
    ['unsupported clipping grid', '?mode=rectangle&grid=128&a=3,10&b=29,23&rect=8,8,24,24', 'grid size is not supported'],
    ['out-of-range clipping endpoint', '?mode=rectangle&grid=32&a=3,32&b=29,23&rect=8,8,24,24', 'endpoint is outside'],
    ['unsupported clipping key', '?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,24&ideal=0', 'unsupported setting'],
    ['rectangle outside grid', '?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,32', 'inside the grid'],
    ['invalid rectangle order', '?mode=rectangle&grid=32&a=3,10&b=29,23&rect=24,8,8,24', 'positive width'],
    ['non-convex Freeform polygon', '?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,12,12,11,25', 'strictly convex CCW'],
    ['clockwise Freeform polygon', '?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,25,21,25,25,7,7,7', 'strictly convex CCW'],
    ['incomplete polygon', '?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,21,25', 'four coordinate pairs'],
    ['invalid clipped step', '?mode=rectangle&grid=32&a=3,10&b=29,23&rect=8,8,24,24&step=3', 'step is outside'],
  ])('rejects %s without normalizing invalid scene data', (_label, query, message) => {
    expect(parseLineClippingShare(query)).toMatchObject({
      ok: false,
      error: expect.stringContaining(message),
    })
    const result = parseLineClippingShare(query)
    if (!result.ok) expect(result.error).toContain('default preset will be used')
  })

  it('rejects oversized links before interpreting their contents and accepts queries at the size ceiling', () => {
    const prefix = '?grid=16&a=2,2&b=15,7&unused='
    const exactLimit = `${prefix}${'x'.repeat(MAX_SHARED_URL_LENGTH - prefix.length)}`
    expect(exactLimit.length).toBe(MAX_SHARED_URL_LENGTH)
    const result = parseLineDrawingShare(exactLimit)
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('unsupported setting') })
    expect(parseLineDrawingShare(`${exactLimit}x`)).toMatchObject({ ok: false, error: expect.stringContaining('too long') })
  })

  it('rejects unsupported encodable scene values and returns fresh default fallback configurations', () => {
    const line = defaultLineDrawingShareConfig()
    const clip = defaultLineClippingShareConfig()
    expect(() => encodeLineDrawingShare({ ...line, a: { x: 16, y: 2 } })).toThrow(RangeError)
    expect(() => encodeLineDrawingShare({
      mode: 'radial', grid: 64, rays: 10, palette: 'spectrum', gridLines: true, coords: true,
    })).toThrow(RangeError)
    expect(() => encodeLineClippingShare({ ...clip, b: { x: -1, y: 0 } })).toThrow(RangeError)
    expect(parseLineDrawingShare('?mode=unknown')).toMatchObject({ ok: false })
    expect(parseLineClippingShare('?mode=unknown')).toMatchObject({ ok: false })
    expect(defaultLineDrawingShareConfig()).not.toBe(defaultLineDrawingShareConfig())
    expect(defaultLineClippingShareConfig()).not.toBe(defaultLineClippingShareConfig())
  })
})
