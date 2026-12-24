import { describe, expect, it } from 'vitest'
import { BARNSLEY_FERN } from './geometry/ifs'
import { ESCAPE_PRESETS, JOURNEYS, defaultGeometryState, defaultMandelbrotJuliaState, defaultOrbitsState, journeyState } from './presets'
import {
  MAX_SHARED_URL_LENGTH, geometryHref, mandelbrotJuliaHref, orbitsHref, parseGeometryShare, parseMandelbrotJuliaShare,
  parseOrbitsShare,
} from './sharing'
import type { GeometryState, MandelbrotJuliaState, OrbitsState } from './types'

const search = (href: string) => href.includes('?') ? href.slice(href.indexOf('?')) : ''

function roundTrip(state: MandelbrotJuliaState) {
  const href = mandelbrotJuliaHref(state)
  expect(href.length).toBeLessThanOrEqual(MAX_SHARED_URL_LENGTH)
  const parsed = parseMandelbrotJuliaShare(search(href))
  expect(parsed).toEqual({ ok: true, value: state })
  return href
}

describe('Mandelbrot & Julia links', () => {
  it('omits every default', () => {
    expect(mandelbrotJuliaHref(defaultMandelbrotJuliaState())).toBe('/fractals/mandelbrot-julia')
    expect(parseMandelbrotJuliaShare('')).toEqual({ ok: true, value: defaultMandelbrotJuliaState() })
  })

  it('round-trips every preset', () => {
    for (const preset of ESCAPE_PRESETS) roundTrip(preset.state)
  })

  it('round-trips both cameras, coloring, and toggles in linked mode without losing digits', () => {
    const href = roundTrip({
      ...defaultMandelbrotJuliaState(),
      mandelbrot: { cx: -0.7436438870371587, cy: 0.13182590420531197, zoom: 2e14 },
      julia: { cx: 1e-7, cy: -0.3333333333333333, zoom: 12.5 },
      c: { re: -0.8, im: 0.156 }, iter: 5000, color: 'discrete', palette: 'ember', shift: 0.25,
      interior: '#ff8800', precision: 'f32', inspector: true, lock: true,
    })
    expect(href).toContain('cx=-0.7436438870371587')
    expect(href).toContain('zoom=200000000000000')
    expect(href).toContain('interior=%23ff8800')
  })

  it('round-trips paused journey frames', () => {
    for (const journey of JOURNEYS) {
      const href = roundTrip(journeyState(journey.id, 0.4321))
      expect(href).toContain(`journey=${journey.id}&ju=0.4321`)
      roundTrip(journeyState(journey.id, 1))
    }
  })

  it('accepts explicit defaults from non-canonical links', () => {
    expect(parseMandelbrotJuliaShare('?view=julia&jr=-0.122561&ji=0.744862&iter=300&color=smooth&palette=aurora'))
      .toEqual({ ok: true, value: { ...defaultMandelbrotJuliaState(), view: 'julia' } })
  })

  it.each([
    ['unknown', '?foo=1'],
    ['duplicate', '?iter=300&iter=400'],
    ['out of range', '?iter=6000'],
    ['malformed number', '?zoom=1e'],
    ['huge zoom', '?zoom=1e16'],
    ['half a pair', '?cx=1'],
    ['bad enum', '?view=split'],
    ['bad color', '?interior=red'],
    ['bad encoding', '?palette=%E0%A4%A'],
    ['journey without id', '?ju=0.5'],
    ['journey camera conflict', '?journey=seahorse&cx=0&cy=0'],
    ['oversized', `?jr=${'1'.repeat(2000)}&ji=0`],
    ['fragment', '?iter=300#x'],
    ['empty value', '?iter='],
  ])('rejects %s links with a fallback message', (_, query) => {
    const parsed = parseMandelbrotJuliaShare(query)
    expect(parsed.ok).toBe(false)
    expect(!parsed.ok && parsed.error).toMatch(/default preset will be used\.$/)
  })
})

describe('orbit links', () => {
  const states: OrbitsState[] = [
    defaultOrbitsState(),
    { ...defaultOrbitsState(), c: { re: 1, im: 0 }, step: 2 },
    { ...defaultOrbitsState('complex'), z: { re: -1.25, im: 0.5 }, c: { re: 0.3, im: -0.2 } },
    { ...defaultOrbitsState('patience'), c: { re: 0.25000001, im: 0 }, limit: 100_000 },
  ]

  it('round-trips each mode and keeps the handoff format', () => {
    for (const state of states) expect(parseOrbitsShare(search(orbitsHref(state)))).toEqual({ ok: true, value: state })
    expect(orbitsHref({ ...defaultOrbitsState(), c: { re: 0, im: 1 } })).toBe('/fractals/orbits?cr=0&ci=1')
    expect(orbitsHref(defaultOrbitsState('patience'))).toBe('/fractals/orbits?mode=patience')
    expect(parseOrbitsShare('?mode=patience&cr=0.2501&ci=0&limit=100')).toEqual({ ok: true, value: defaultOrbitsState('patience') })
  })

  it('validates limits per mode and rejects settings from other modes', () => {
    for (const query of ['?limit=201', '?mode=patience&limit=9', '?mode=patience&limit=100001', '?zr=1&zi=1', '?mode=complex&step=1', '?step=33', '?cr=5&ci=0']) {
      expect(parseOrbitsShare(query).ok, query).toBe(false)
    }
  })
})

describe('geometry links', () => {
  const fernEdit = BARNSLEY_FERN.map((map, index) => index === 1 ? { ...map, a: 0.82, p: 0.8 } : map)
  const states: GeometryState[] = [
    defaultGeometryState(),
    { ...defaultGeometryState('coastlines'), coast: 'norway', rulerKm: 7.5 },
    { ...defaultGeometryState('koch'), iterations: 5, boxCounting: true, shape: 'sierpinski', grid: 64 },
    { ...defaultGeometryState('chaos'), sview: 'chaos', vertices: 5, ratio: 0.618, rule: 'no-adjacent', points: 60_000, seed: 999_999, colorMode: 'mono' },
    { ...defaultGeometryState('chaos'), depth: 6, rows: 64 },
    { ...defaultGeometryState('chaos', 'fern'), points: 500, seed: 5, fern: fernEdit },
  ]

  it('round-trips every tab, seeded runs, and edited fern transforms', () => {
    for (const state of states) {
      const href = geometryHref(state)
      expect(parseGeometryShare(search(href)), href).toEqual({ ok: true, value: state })
    }
    expect(geometryHref(states[5])).toBe('/fractals/geometry?tab=chaos&mode=fern&points=500&seed=5&f2=0.82,0.04,-0.04,0.85,0,1.6,0.8')
  })

  it('accepts the documented scene links', () => {
    expect(parseGeometryShare('?tab=coastlines&coast=both&ruler=25')).toEqual({ ok: true, value: defaultGeometryState() })
    expect(parseGeometryShare('?tab=chaos&mode=sierpinski&sview=compare&seed=7')).toEqual({ ok: true, value: defaultGeometryState('chaos') })
  })

  it.each(['?ruler=1', '?ruler=101', '?iter=6', '?grid=10', '?rows=10', '?verts=7', '?ratio=0.9', '?points=100',
    '?seed=0', '?f1=1,2,3', '?f1=0,0,0,0,0,0,0&f2=0,0,0,0,0,0,0&f3=0,0,0,0,0,0,0&f4=0,0,0,0,0,0,0', '?f2=2,0,0,0,0,0,1'])(
    'rejects %s', query => {
      expect(parseGeometryShare(query).ok).toBe(false)
    })
})
