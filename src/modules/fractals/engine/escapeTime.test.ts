import { describe, expect, it } from 'vitest'
import type { EscapeScene, FractalSet, Precision } from '../types'
import { BASE_SPAN } from '../constants'
import {
  REFERENCE_4K, complexToCanvas, pixelToComplex, probePrecision, renderRows, samplePoint, ulp,
} from './escapeTime'
import { PALETTE_STOPS, colorize, hexToRgb, paletteColor } from './palettes'

const seahorse = { cx: -0.7436438870371587, cy: 0.131825904205312 }

function scene(overrides: Partial<EscapeScene> = {}): EscapeScene {
  return {
    set: 'mandelbrot', camera: { cx: -0.5, cy: 0, zoom: 1 }, c: { re: 0, im: 0 }, maxIter: 200, precision: 'f64', smooth: false,
    ...overrides,
  }
}

describe.each<Precision>(['f64', 'f32'])('%s set membership', precision => {
  const mandelbrot = (re: number, im: number) => samplePoint(scene({ precision }), { re, im })

  it('keeps 0, -1, i and the cusp 0.25 bounded', () => {
    for (const [re, im] of [[0, 0], [-1, 0], [0, 1], [0.25, 0]]) {
      expect(mandelbrot(re, im)).toEqual({ escaped: false, iterations: 200, value: -1 })
    }
  })

  it('escapes c = 1 on the third iteration (0 → 1 → 2 → 5)', () => {
    expect(mandelbrot(1, 0)).toEqual({ escaped: true, iterations: 3, value: 3 })
  })

  it('uses the pixel as z0 and the parameter as c for Julia sets', () => {
    const julia = scene({ set: 'julia', c: { re: 0, im: 0 }, precision })
    expect(samplePoint(julia, { re: 0.5, im: 0.5 }).escaped).toBe(false)
    expect(samplePoint(julia, { re: 2.5, im: 0 })).toEqual({ escaped: true, iterations: 0, value: 0 })
  })
})

it('keeps the continuous escape count smooth where the integer count jumps', () => {
  const smooth = scene({ smooth: true, maxIter: 500 })
  let jumps = 0
  // A scan outside the set, away from the boundary where nu is continuous but very steep.
  let previous = samplePoint(smooth, { re: 0.45, im: 0.5 })
  for (let step = 1; step <= 10_000; step++) {
    const next = samplePoint(smooth, { re: 0.45 + step * 1e-4, im: 0.5 })
    if (next.iterations !== previous.iterations) {
      jumps++
      expect(Math.abs(next.value - previous.value)).toBeLessThan(0.01)
    }
    previous = next
  }
  expect(jumps).toBeGreaterThanOrEqual(3)
})

describe('adjacent-pixel precision probe', () => {
  const probe = (zoom: number, precision: Precision, width = 600) =>
    probePrecision('mandelbrot', { ...seahorse, zoom }, width, precision)

  it('collapses Float32 near 10⁶× while Float64 stays distinct', () => {
    expect(probe(1e6, 'f64').distinct).toBe(21)
    expect(probe(1e6, 'f32').distinct).toBe(3)
    expect(probe(1e6, 'f32').pixelStep).toBeCloseTo(BASE_SPAN.mandelbrot / 1e6 / 600, 15)
  })

  it('stays at or below 5 distinct Float32 values at every interactive frame width', () => {
    for (const width of [300, 420, 720]) expect(probe(1e6, 'f32', width).distinct).toBeLessThanOrEqual(5)
  })

  it('collapses Float64 too at 2 × 10¹⁴×', () => {
    expect(probe(2e14, 'f64').distinct).toBeLessThanOrEqual(8)
    expect(probe(2e14, 'f64').distinct).toBeGreaterThan(1)
  })

  it('reports the spacing of representable numbers', () => {
    expect(ulp(seahorse.cx, 'f64')).toBe(2 ** -53)
    expect(ulp(seahorse.cx, 'f32')).toBe(2 ** -24)
    expect(ulp(1, 'f64')).toBe(2 ** -52)
    expect(ulp(-1, 'f32')).toBe(2 ** -23)
  })

  it('never underflows to 0 at zero or in the subnormal range', () => {
    for (const value of [0, -0, 2 ** -140]) expect(ulp(value, 'f32')).toBe(2 ** -149)
    for (const value of [0, -0, Number.MIN_VALUE, 2 ** -1040]) expect(ulp(value, 'f64')).toBe(Number.MIN_VALUE)
    expect(Math.fround(ulp(0, 'f32'))).toBeGreaterThan(0)
  })
})

it('counts executed iterations, interior pixels, and the worst case exactly', () => {
  const size = { width: 24, height: 16 }
  const frame = scene({ maxIter: 64 })
  const values = new Float32Array(size.width * size.height)
  const tally = { totalIterations: 0, interiorPixels: 0 }
  renderRows(frame, size, 0, 7, values, tally)
  renderRows(frame, size, 7, size.height, values, tally)

  let total = 0
  let interior = 0
  for (let py = 0; py < size.height; py++) {
    for (let px = 0; px < size.width; px++) {
      const sample = samplePoint(frame, pixelToComplex(frame.set, frame.camera, size, px, py))
      total += sample.iterations
      if (!sample.escaped) interior++
      expect(values[py * size.width + px]).toBe(sample.value)
    }
  }
  expect(tally).toEqual({ totalIterations: total, interiorPixels: interior })
  expect(interior).toBeGreaterThan(0)
  expect(total).toBeLessThan(size.width * size.height * frame.maxIter)
  expect(REFERENCE_4K.iterations).toBe(8_294_400_000)
})

it.each<FractalSet>(['mandelbrot', 'julia'])('maps %s pixels with square pixels and +Im up', set => {
  const camera = { cx: 0.1, cy: -0.2, zoom: 4 }
  const size = { width: 200, height: 100 }
  const corner = pixelToComplex(set, camera, size, 0, 0)
  const next = pixelToComplex(set, camera, size, 1, 1)
  expect(next.re - corner.re).toBeCloseTo(BASE_SPAN[set] / 4 / 200, 15)
  expect(corner.im - next.im).toBeCloseTo(BASE_SPAN[set] / 4 / 200, 15)
  const center = complexToCanvas(set, camera, size, { re: camera.cx, im: camera.cy })
  expect(center).toEqual({ x: 100, y: 50 })
})

it('colors membership, contour bands, and continuous gradients from the same values', () => {
  const values = new Float32Array([-1, 1, 2, 1.5])
  const pixels = new Uint8ClampedArray(values.length * 4)
  const color = (index: number) => Array.from(pixels.slice(index * 4, index * 4 + 3))

  colorize(values, pixels, { mode: 'bw', palette: 'ember', shift: 0, interior: '#ff0000' })
  expect(color(0)).toEqual(hexToRgb('#0c121a'))
  expect(color(1)).toEqual(color(2))

  colorize(values, pixels, { mode: 'smooth', palette: 'ember', shift: 0, interior: '#ff0000' })
  expect(color(0)).toEqual([255, 0, 0])
  expect(color(1)).not.toEqual(color(2))
  expect(color(3)).toEqual(paletteColor('ember', 1.5 / 32))
})

it('wraps every palette back to its first stop', () => {
  for (const palette of Object.keys(PALETTE_STOPS) as (keyof typeof PALETTE_STOPS)[]) {
    expect(paletteColor(palette, 1)).toEqual(hexToRgb(PALETTE_STOPS[palette][0]))
    const [r, g, b] = paletteColor(palette, 0.9999)
    const [r0, g0, b0] = paletteColor(palette, 0)
    expect(Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(b - b0)).toBeLessThan(8)
  }
})
