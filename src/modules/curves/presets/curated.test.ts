import { expect, it } from 'vitest'
import { createSamplingPlan } from '../algorithms/sampling'
import { curatedPresets } from './index'

it('provides 12–15 distinct, bounded presets and a short featured rotation for both curves', () => {
  expect(curatedPresets.length).toBeGreaterThanOrEqual(12)
  expect(curatedPresets.length).toBeLessThanOrEqual(15)
  expect(new Set(curatedPresets.map(preset => preset.id)).size).toBe(curatedPresets.length)
  expect(curatedPresets[0].name).toBe('Aurora')

  const featured = curatedPresets.slice(0, 4)
  expect(new Set(featured.map(preset => preset.config.kind))).toEqual(new Set(['epicycloid', 'epitrochoid']))
  for (const preset of curatedPresets) {
    const plan = createSamplingPlan(preset.config)
    expect(plan.totalSteps).toBeGreaterThan(0)
    if (featured.includes(preset)) {
      expect(plan.totalSteps).toBeLessThanOrEqual(7 * plan.samplesPerRevolution)
    }
  }
})
