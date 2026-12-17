import type { CurveConfig } from '../config'
import { curveLimits } from './limits'
import { closureRevolutions, pointAt } from './rollingCircle'
import type { Point } from './rollingCircle'

const fullTurn = 2 * Math.PI
const minimumSamplesPerTracingTurn = 16

export interface SamplingPlan {
  samplesPerRevolution: number
  totalSteps: number | null
  closureRevolutions: number | null
  maxRetainedOrbits: number
  cycleSteps: number
}

export function tracerDistance(config: CurveConfig): number {
  const { r, ratio } = config.geometry
  return config.kind === 'epicycloid' ? r : r * ratio
}

// A step joins two consecutive samples. The initial point at index zero
// counts toward the sample limit, including when a finite path closes.
export function createSamplingPlan(config: CurveConfig): SamplingPlan {
  const { R, r } = config.geometry
  const d = tracerDistance(config)
  const exactPeriod = closureRevolutions(R, r, d, Infinity)
  if (exactPeriod === null) {
    throw new RangeError('The radii and tracing distance are outside the supported numeric range.')
  }
  const period = exactPeriod <= curveLimits.revolutions.max ? exactPeriod : null
  const minimumDensity = d === 0 ? 0 : Math.ceil(minimumSamplesPerTracingTurn * (1 + R / r))
  const samplesPerRevolution = Math.max(config.sampling.samplesPerRevolution, minimumDensity)
  const maxRetainedOrbits = Math.min(
    curveLimits.revolutions.max,
    Math.floor((curveLimits.maxSamples - 1) / samplesPerRevolution),
  )

  const revolutions = config.duration.mode === 'complete' ? period : config.duration.revolutions
  if (revolutions === null) {
    throw new RangeError(`This curve does not close within ${curveLimits.revolutions.max} revolutions. Choose Custom revolutions or Infinite.`)
  }

  const totalSteps = config.duration.mode === 'infinite' ? null : revolutions * samplesPerRevolution

  if (totalSteps !== null && totalSteps + 1 > curveLimits.maxSamples) {
    throw new RangeError('This drawing exceeds 200,000 samples. Reduce revolutions, sample density, or the ratio between the two radii.')
  }

  return {
    samplesPerRevolution,
    totalSteps,
    closureRevolutions: period,
    maxRetainedOrbits,
    cycleSteps: exactPeriod * samplesPerRevolution,
  }
}

export function pointAtSample(config: CurveConfig, plan: SamplingPlan, sampleIndex: number): Point {
  if (!Number.isSafeInteger(sampleIndex) || sampleIndex < 0 ||
      (plan.totalSteps !== null && sampleIndex > plan.totalSteps)) {
    throw new RangeError('Sample index is outside the trajectory.')
  }
  // Wrap by the exact rational cycle even when the UI cannot animate a whole period.
  const cycleIndex = sampleIndex % plan.cycleSteps
  const angle = fullTurn * (cycleIndex / plan.samplesPerRevolution)
  return pointAt(angle, config.geometry.R, config.geometry.r, tracerDistance(config))
}
