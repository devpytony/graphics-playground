import { curveLimits, radiusDecimalPlaces } from './algorithms/limits'
import { createSamplingPlan } from './algorithms/sampling'

export { curveLimits }
export { tracerDistance } from './algorithms/sampling'

const curveKinds = ['epicycloid', 'epitrochoid'] as const
const durationModes = ['complete', 'custom', 'infinite'] as const
const colorModes = ['monochrome', 'gradient', 'spectrum', 'per-revolution'] as const

export type CurveKind = typeof curveKinds[number]

export interface CurveConfig {
  version: 1
  kind: CurveKind
  geometry: {
    R: number
    r: number
    ratio: number
  }
  duration: {
    mode: typeof durationModes[number]
    revolutions: number
  }
  sampling: {
    samplesPerRevolution: number
  }
  appearance: {
    mode: typeof colorModes[number]
    color: string
    secondaryColor: string
    background: string
    lineWidth: number
    opacity: number
    glow: boolean
    grid: boolean
    geometry: boolean
    tracingPoint: boolean
  }
  viewport: {
    zoom: number
  }
}

export type ConfigValidation =
  | { ok: true; value: CurveConfig }
  | { ok: false; error: string }

export function defaultConfig(kind: CurveKind): CurveConfig {
  return {
    version: 1,
    kind,
    geometry: kind === 'epicycloid' ? { R: 5, r: 3, ratio: 1 } : { R: 7, r: 3, ratio: 1.4 },
    duration: { mode: 'complete', revolutions: 3 },
    sampling: { samplesPerRevolution: 720 },
    appearance: {
      mode: 'gradient',
      color: '#85cefa',
      secondaryColor: '#d7bcff',
      background: '#101923',
      lineWidth: 1.2,
      opacity: 0.9,
      glow: false,
      grid: false,
      geometry: false,
      tracingPoint: true,
    },
    viewport: { zoom: 1 },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValueOf<const Entry extends string>(
  value: unknown,
  choices: readonly Entry[],
): value is Entry {
  return choices.some(choice => choice === value)
}

function inRange(value: unknown, limits: { min: number; max: number }): value is number {
  return typeof value === 'number' && value >= limits.min && value <= limits.max
}

const preciseDecimal = new RegExp(`^\\d+(?:\\.\\d{1,${radiusDecimalPlaces}})?$`)

function isPrecise(value: unknown, limits: { min: number; max: number }): value is number {
  return inRange(value, limits) && preciseDecimal.test(String(value))
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
}

export function validateConfig(value: unknown): ConfigValidation {
  if (!isRecord(value) || value.version !== 1) {
    return { ok: false, error: 'This configuration must use version 1.' }
  }
  const { kind, geometry, duration, sampling, appearance, viewport } = value
  if (!isValueOf(kind, curveKinds)) {
    return { ok: false, error: 'Choose a supported curve.' }
  }
  if (!isRecord(geometry) ||
      !isPrecise(geometry.R, curveLimits.radius) ||
      !isPrecise(geometry.r, curveLimits.radius) ||
      !isPrecise(geometry.ratio, curveLimits.ratio)) {
    return { ok: false, error: 'Use radii from 0.1 to 1000 and a tracing ratio from 0 to 3, with up to three decimal places.' }
  }
  if (kind === 'epicycloid' && geometry.ratio !== 1) {
    return { ok: false, error: 'The epicycloid tracing ratio must equal 1.' }
  }
  if (!isRecord(duration) ||
      !isValueOf(duration.mode, durationModes) ||
      !inRange(duration.revolutions, curveLimits.revolutions) ||
      !Number.isInteger(duration.revolutions)) {
    return { ok: false, error: 'Choose a duration mode and an integer from 1 to 100 revolutions.' }
  }
  if (!isRecord(sampling) ||
      !inRange(sampling.samplesPerRevolution, curveLimits.samplesPerRevolution) ||
      !Number.isInteger(sampling.samplesPerRevolution)) {
    return { ok: false, error: 'Choose an integer from 48 to 4000 samples per revolution.' }
  }
  if (!isRecord(appearance) ||
      !isValueOf(appearance.mode, colorModes) ||
      !isColor(appearance.color) ||
      !isColor(appearance.secondaryColor) ||
      !isColor(appearance.background) ||
      !inRange(appearance.lineWidth, curveLimits.lineWidth) ||
      !inRange(appearance.opacity, curveLimits.opacity) ||
      typeof appearance.glow !== 'boolean' ||
      typeof appearance.grid !== 'boolean' ||
      typeof appearance.geometry !== 'boolean' ||
      typeof appearance.tracingPoint !== 'boolean') {
    return { ok: false, error: 'Choose a supported color mode, six-digit hexadecimal colors, and valid appearance settings.' }
  }
  if (!isRecord(viewport) || !inRange(viewport.zoom, curveLimits.zoom)) {
    return { ok: false, error: 'Use a zoom factor from 0.25 to 5.' }
  }

  const config: CurveConfig = {
    version: 1,
    kind,
    geometry: { R: geometry.R, r: geometry.r, ratio: geometry.ratio },
    duration: { mode: duration.mode, revolutions: duration.revolutions },
    sampling: { samplesPerRevolution: sampling.samplesPerRevolution },
    appearance: {
      mode: appearance.mode,
      color: appearance.color.toLowerCase(),
      secondaryColor: appearance.secondaryColor.toLowerCase(),
      background: appearance.background.toLowerCase(),
      lineWidth: appearance.lineWidth,
      opacity: appearance.opacity,
      glow: appearance.glow,
      grid: appearance.grid,
      geometry: appearance.geometry,
      tracingPoint: appearance.tracingPoint,
    },
    viewport: { zoom: viewport.zoom },
  }

  try {
    createSamplingPlan(config)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return { ok: false, error: error.message }
  }
  return { ok: true, value: config }
}
