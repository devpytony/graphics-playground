import type { Complex } from '../types'

export const ESCAPE_RADIUS = 2
export const ORBIT_LIMITS = { min: 1, max: 200, default: 32 } as const
export const PATIENCE_LIMITS = { min: 10, max: 100_000, default: 100 } as const

const zero = (value: number) => value === 0 ? 0 : value

export function addI(z: Complex): Complex {
  return { re: z.re, im: z.im + 1 }
}

/** Multiplication by `i`: a 90° counter-clockwise rotation. */
export function timesI(z: Complex): Complex {
  return { re: zero(-z.im), im: z.re }
}

export function square(z: Complex): Complex {
  return { re: z.re * z.re - z.im * z.im, im: zero(2 * z.re * z.im) }
}

export function squarePlus(z: Complex, c: Complex): Complex {
  const squared = square(z)
  return { re: squared.re + c.re, im: squared.im + c.im }
}

export function magnitude(z: Complex): number {
  return Math.hypot(z.re, z.im)
}

/** Strict escape test `|z| > 2`, evaluated without a square root. */
export function hasEscaped(z: Complex): boolean {
  return z.re * z.re + z.im * z.im > ESCAPE_RADIUS * ESCAPE_RADIUS
}

export interface Orbit {
  /** `z0 = 0` followed by every computed iterate; stops at the first escaped point. */
  points: Complex[]
  /** Index of the first iterate with `|z| > 2`, or `null` if none was seen. */
  escapeStep: number | null
}

export function computeOrbit(c: Complex, maxSteps: number): Orbit {
  const points: Complex[] = [{ re: 0, im: 0 }]
  let z = points[0]
  for (let step = 1; step <= maxSteps; step++) {
    z = squarePlus(z, c)
    points.push(z)
    if (hasEscaped(z)) return { points, escapeStep: step }
  }
  return { points, escapeStep: null }
}

/** Shortest period `p ≤ 8` the end of a bounded orbit repeats with, within `tolerance`. */
export function detectPeriod(orbit: Orbit, tolerance = 1e-5): number | null {
  const { points, escapeStep } = orbit
  if (escapeStep !== null) return null
  const last = points.length - 1
  for (let period = 1; period <= 8 && last - 2 * period >= 0; period++) {
    const repeats = [0, period].every(offset => {
      const a = points[last - offset]
      const b = points[last - offset - period]
      return Math.hypot(a.re - b.re, a.im - b.im) < tolerance
    })
    if (repeats) return period
  }
  return null
}

export interface OrbitPreset {
  id: 'fixed' | 'period-two' | 'escape' | 'rabbit'
  name: string
  c: Complex
  summary: string
}

export const ORBIT_PRESETS: readonly OrbitPreset[] = [
  { id: 'fixed', name: 'Fixed Point (c = 0)', c: { re: 0, im: 0 }, summary: '0 → 0 → 0' },
  { id: 'period-two', name: 'Period-2 Cycle (c = −1)', c: { re: -1, im: 0 }, summary: '0 → −1 → 0 → −1' },
  { id: 'escape', name: 'Fast Escape (c = 1)', c: { re: 1, im: 0 }, summary: '0 → 1 → 2 → 5' },
  { id: 'rabbit', name: 'Julia Rabbit (c ≈ −0.122561 + 0.744862i)', c: { re: -0.122561, im: 0.744862 }, summary: '2D period-3 triangle' },
]

/** Verified first strict escape steps near the cardioid cusp. */
export const PATIENCE_CONTROLS: readonly { c: number; label: string; escapeStep: number | null }[] = [
  { c: 0.26, label: '0.26', escapeStep: 30 },
  { c: 0.2501, label: '0.2501', escapeStep: 312 },
  { c: 0.250001, label: '0.250001', escapeStep: 3140 },
  { c: 0.25000001, label: '0.25000001', escapeStep: 31414 },
  { c: 0.25, label: '0.25', escapeStep: null },
]

export interface PatienceSample {
  n: number
  re: number
  im: number
  magnitude: number
}

export interface PatienceResult {
  escapeStep: number | null
  /** Iterations executed: the escape step, or the full limit. */
  steps: number
  last: Complex
  /** At most about `maxSamples` evenly spaced iterates, always including the last one. */
  samples: PatienceSample[]
}

/** Single-point Float64 orbit from `z0 = 0` with the strict `|z| > 2` test. */
export function patienceTest(c: Complex, limit: number, maxSamples = 480): PatienceResult {
  const stride = Math.max(1, Math.ceil(limit / maxSamples))
  const samples: PatienceSample[] = [{ n: 0, re: 0, im: 0, magnitude: 0 }]
  let zr = 0
  let zi = 0
  for (let n = 1; n <= limit; n++) {
    const next = zr * zr - zi * zi + c.re
    zi = 2 * zr * zi + c.im
    zr = next
    const escaped = zr * zr + zi * zi > 4
    if (escaped || n === limit || n % stride === 0) samples.push({ n, re: zr, im: zi, magnitude: Math.hypot(zr, zi) })
    if (escaped) return { escapeStep: n, steps: n, last: { re: zr, im: zi }, samples }
  }
  return { escapeStep: null, steps: limit, last: { re: zr, im: zi }, samples }
}

/** `N · √(c − 0.25)` for real `c` just above the cusp; it approaches π as `c → 0.25⁺`. */
export function patienceProduct(c: Complex, escapeStep: number | null): number | null {
  if (escapeStep === null || c.im !== 0 || c.re <= 0.25) return null
  return escapeStep * Math.sqrt(c.re - 0.25)
}

/** Real parameters in `[−2, 0.25]` are proven to stay bounded, so no limit can ever detect an escape. */
export function isProvablyBounded(c: Complex): boolean {
  return c.im === 0 && c.re >= -2 && c.re <= 0.25
}
