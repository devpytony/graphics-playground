import { curveLimits, radiusDecimalPlaces } from './limits'

export type Point = { x: number; y: number }

export function pointAt(t: number, R: number, r: number, d: number): Point {
  const finite = Number.isFinite(t) && Number.isFinite(R) && Number.isFinite(r) && Number.isFinite(d)
  if (!finite || R <= 0 || r <= 0 || d < 0) {
    throw new RangeError('The angle and distances must be finite, with positive radii and a nonnegative tracing distance.')
  }

  const centerDistance = R + r
  const rollingAngle = d === 0 ? 0 : centerDistance / r * t
  const x = centerDistance * Math.cos(t) - d * Math.cos(rollingAngle)
  const y = centerDistance * Math.sin(t) - d * Math.sin(rollingAngle)

  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new RangeError('The curve point exceeds the supported numeric range.')
  }

  return { x, y }
}

function scaledRadius(radius: number): number | null {
  const { min, max } = curveLimits.radius
  if (!Number.isFinite(radius) || radius < min || radius > max) return null

  // Canonical decimal digits give an exact scaled integer.
  const [whole, fraction = ''] = String(radius).split('.')
  if (fraction.length > radiusDecimalPlaces) return null
  return Number(whole + fraction.padEnd(radiusDecimalPlaces, '0'))
}

function gcd(a: number, b: number): number {
  while (b !== 0) [a, b] = [b, a % b]
  return a
}

export function closureRevolutions(
  R: number,
  r: number,
  d: number,
  maxRevolutions: number = curveLimits.revolutions.max,
): number | null {
  const fixed = scaledRadius(R)
  const rolling = scaledRadius(r)
  if (fixed === null || rolling === null || !Number.isFinite(d) || d < 0) return null
  if (d === 0) return 1

  const denominator = rolling / gcd(fixed, rolling)
  return denominator <= maxRevolutions ? denominator : null
}
