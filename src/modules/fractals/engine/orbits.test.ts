import { describe, expect, it } from 'vitest'
import {
  ORBIT_PRESETS, PATIENCE_CONTROLS, addI, computeOrbit, detectPeriod, isProvablyBounded, magnitude, patienceProduct,
  patienceTest, square, squarePlus, timesI,
} from './orbits'

it('applies the four complex-plane transforms', () => {
  const z = { re: 0.6, im: 0.8 }
  expect(addI(z)).toEqual({ re: 0.6, im: 1.8 })
  expect(timesI(z)).toEqual({ re: -0.8, im: 0.6 })
  const squared = square(z)
  expect(magnitude(squared)).toBeCloseTo(magnitude(z) ** 2, 12)
  expect(Math.atan2(squared.im, squared.re)).toBeCloseTo(2 * Math.atan2(z.im, z.re), 12)
  const shifted = squarePlus(z, { re: 1, im: -1 })
  expect(shifted.re).toBeCloseTo(squared.re + 1, 12)
  expect(shifted.im).toBeCloseTo(squared.im - 1, 12)
  expect(timesI({ re: 1, im: 0 })).toEqual({ re: 0, im: 1 })
})

describe('the four orbit destinies', () => {
  const orbit = (id: string, steps = 32) => computeOrbit(ORBIT_PRESETS.find(preset => preset.id === id)!.c, steps)

  it('keeps c = 0 fixed at 0', () => {
    expect(orbit('fixed').points.every(point => point.re === 0 && point.im === 0)).toBe(true)
    expect(detectPeriod(orbit('fixed'))).toBe(1)
  })

  it('alternates 0 ↔ −1 for c = −1', () => {
    expect(orbit('period-two', 4).points.map(point => point.re)).toEqual([0, -1, 0, -1, 0])
    expect(detectPeriod(orbit('period-two'))).toBe(2)
  })

  it('escapes on step 3 for c = 1, where |z2| = 2 is not yet an escape', () => {
    const result = orbit('escape')
    expect(result.escapeStep).toBe(3)
    expect(result.points.map(point => point.re)).toEqual([0, 1, 2, 5])
    expect(detectPeriod(result)).toBeNull()
  })

  it('returns within 1e-5 of 0 after three steps of the Julia Rabbit', () => {
    const result = orbit('rabbit', 3)
    expect(magnitude(result.points[3])).toBeLessThan(1e-5)
    expect(result.points[1].im).toBeCloseTo(0.744862, 6)
    expect(result.points[2].re).toBeCloseTo(-0.662359, 5)
    expect(detectPeriod(orbit('rabbit'))).toBe(3)
  })
})

describe('the Patience Test', () => {
  const real = (re: number) => ({ re, im: 0 })

  it('reproduces the control table with strict |z| > 2', () => {
    expect(PATIENCE_CONTROLS.map(control => patienceTest(real(control.c), 100_000).escapeStep))
      .toEqual([30, 312, 3140, 31414, null])
  })

  it('does not detect the escape of 0.2501 within 100 steps', () => {
    const capped = patienceTest(real(0.2501), 100)
    expect(capped).toMatchObject({ escapeStep: null, steps: 100 })
    expect(patienceTest(real(0.2501), 500)).toMatchObject({ escapeStep: 312, steps: 312 })
    expect(capped.samples.at(-1)!.n).toBe(100)
  })

  it('stays inside [0, 0.5] and creeps toward 0.5 at the cusp', () => {
    const result = patienceTest(real(0.25), 100_000)
    expect(result.escapeStep).toBeNull()
    expect(result.last.re).toBeGreaterThan(0.4999)
    expect(result.samples.every(sample => sample.magnitude >= 0 && sample.magnitude <= 0.5)).toBe(true)
    expect(result.samples.length).toBeLessThanOrEqual(482)
    expect(isProvablyBounded(real(0.25))).toBe(true)
    expect(isProvablyBounded(real(0.2501))).toBe(false)
  })

  it('shows N·√(c − 0.25) approaching π', () => {
    const products = [0.26, 0.2501, 0.250001, 0.25000001].map(c => patienceProduct(real(c), patienceTest(real(c), 100_000).escapeStep)!)
    expect(products[1]).toBeCloseTo(3.12, 9)
    expect(Math.abs(products[3] - Math.PI)).toBeLessThan(Math.abs(products[0] - Math.PI))
    expect(products[3]).toBeCloseTo(Math.PI, 3)
    expect(patienceProduct(real(0.25), null)).toBeNull()
    expect(patienceProduct({ re: 0.3, im: 0.1 }, 10)).toBeNull()
  })
})
