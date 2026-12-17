import { describe, expect, it } from 'vitest'
import { defaultConfig, validateConfig } from '../config'
import { curveLimits } from './limits'
import { pointAt } from './rollingCircle'
import { createSamplingPlan, pointAtSample } from './sampling'

describe('curve sampling', () => {
  it('uses exact complete endpoints and includes all steps of the last revolution', () => {
    const config = defaultConfig('epicycloid')
    const plan = createSamplingPlan(config)

    expect(plan.closureRevolutions).toBe(3)
    expect(plan.totalSteps).toBe(2160)
    expect(pointAtSample(config, plan, 2160)).toEqual(pointAtSample(config, plan, 0))
    expect(pointAtSample(config, plan, 2159)).not.toEqual(pointAtSample(config, plan, 0))
    expect(() => pointAtSample(config, plan, 2161)).toThrow(RangeError)
  })

  it('keeps intermediate samples and open finite endpoints on the parametric curve', () => {
    const config = defaultConfig('epicycloid')
    config.duration = { mode: 'custom', revolutions: 1 }
    const plan = createSamplingPlan(config)
    const quarter = pointAtSample(config, plan, 180)

    expect(plan.totalSteps).toBe(720)
    expect(quarter).toEqual(pointAt(Math.PI / 2, 5, 3, 3))
    expect(quarter).toEqual(pointAtSample(config, plan, 180))
    expect(pointAtSample(config, plan, 720)).toEqual(pointAt(2 * Math.PI, 5, 3, 3))
    expect(pointAtSample(config, plan, 720)).not.toEqual(pointAtSample(config, plan, 0))
  })

  it('adapts the density to the fastest tracing turn and bounds infinite retention', () => {
    const config = defaultConfig('epitrochoid')
    config.geometry = { R: 1000, r: 0.1, ratio: 3 }
    config.duration.mode = 'infinite'
    config.sampling.samplesPerRevolution = curveLimits.samplesPerRevolution.min

    const plan = createSamplingPlan(config)
    expect(plan.samplesPerRevolution).toBe(160_016)
    expect(plan.totalSteps).toBeNull()
    expect(plan.maxRetainedSteps).toBe(32_768)
    expect(plan.maxRetainedSteps).toBeLessThan(plan.samplesPerRevolution)

    const farSample = 10_000 * plan.samplesPerRevolution + 53
    expect(pointAtSample(config, plan, farSample)).toEqual(pointAtSample(config, plan, 53))
  })

  it('uses the requested sampling rate for a zero-offset circle', () => {
    const config = defaultConfig('epitrochoid')
    config.geometry = { R: 1000, r: 0.1, ratio: 0 }
    config.sampling.samplesPerRevolution = 48

    const plan = createSamplingPlan(config)
    expect(plan.totalSteps).toBe(48)
    expect(plan.closureRevolutions).toBe(1)
    expect(plan.maxRetainedSteps).toBe(100 * 48)
    expect(pointAtSample(config, plan, 48)).toEqual({ x: 1000.1, y: 0 })
  })

  it('preserves exact cycle phase in long runs beyond the visible closure limit', () => {
    const config = defaultConfig('epicycloid')
    config.geometry = { R: 0.101, r: 0.103, ratio: 1 }
    config.duration.mode = 'infinite'

    const plan = createSamplingPlan(config)
    expect(plan.closureRevolutions).toBeNull()
    const farSample = 103 * plan.samplesPerRevolution * 1_000_000_000 + 5
    expect(pointAtSample(config, plan, farSample)).toEqual(pointAtSample(config, plan, 5))
  })

  it('includes the initial point when enforcing the finite sample limit', () => {
    const config = defaultConfig('epicycloid')
    config.duration = { mode: 'custom', revolutions: 100 }
    config.sampling.samplesPerRevolution = 1999

    expect(validateConfig(config)).toMatchObject({ ok: true })
    expect(createSamplingPlan(config).totalSteps).toBe(199_900)

    config.sampling.samplesPerRevolution = 2000
    expect(validateConfig(config)).toMatchObject({ ok: false, error: expect.stringContaining('200,000 samples') })
  })

  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid indices: %j', index => {
    const config = defaultConfig('epitrochoid')
    config.duration.mode = 'infinite'

    expect(() => pointAtSample(config, createSamplingPlan(config), index)).toThrow(RangeError)
  })
})
