import { describe, expect, it } from 'vitest'
import { createSamplingPlan } from '../../modules/curves/algorithms/sampling'
import { defaultConfig } from '../../modules/curves/config'
import { completedStrokeEnd, strokeChunks, strokeColor } from './strokes'
import { artworkBounds, createTransform } from './viewport'

describe('curve viewport', () => {
  it('centers the mathematical origin and inverts the vertical axis', () => {
    const config = defaultConfig('epitrochoid')
    const transform = createTransform(config, { width: 800, height: 400 })
    expect(transform.point({ x: 0, y: 0 })).toEqual({ x: 400, y: 200 })
    expect(transform.point({ x: 1, y: 1 }).x).toBeGreaterThan(400)
    expect(transform.point({ x: 1, y: 1 }).y).toBeLessThan(200)
  })

  it('fits the outer rolling circle when geometry is visible', () => {
    const config = defaultConfig('epitrochoid')
    config.geometry = { R: 8, r: 3, ratio: .25 }
    config.appearance.geometry = true
    expect(artworkBounds(config)).toBe(14)
    const transform = createTransform(config, { width: 320, height: 600 })
    expect(transform.point({ x: 14, y: 0 }).x).toBeCloseTo(320 * .93)
    config.appearance.geometry = false
    expect(artworkBounds(config)).toBe(11.75)
  })
})

describe('stroke segmentation', () => {
  it('keeps committed chunk boundaries independent of frame cadence', () => {
    const config = defaultConfig('epicycloid')
    config.appearance.mode = 'spectrum'
    const plan = createSamplingPlan(config)
    const end = plan.totalSteps!
    const committed = completedStrokeEnd(config, plan, Math.floor(end / 3))
    expect(committed).toBeGreaterThan(0)
    expect([
      ...strokeChunks(config, plan, { start: 0, end: committed }),
      ...strokeChunks(config, plan, { start: committed, end }),
    ]).toEqual([...strokeChunks(config, plan, { start: 0, end })])
  })

  it('splits changes of per-revolution color exactly at orbit boundaries', () => {
    const config = defaultConfig('epicycloid')
    config.appearance.mode = 'per-revolution'
    const plan = createSamplingPlan(config)
    const at = plan.samplesPerRevolution
    expect([...strokeChunks(config, plan, { start: at - 1, end: at + 1 })]).toEqual([
      { start: at - 1, end: at },
      { start: at, end: at + 1 },
    ])
    expect(strokeColor(config, plan, 0)).toBe(strokeColor(config, plan, at - 1))
    expect(strokeColor(config, plan, at)).not.toBe(strokeColor(config, plan, 0))
  })

  it('preserves the color of a stroke clipped by the retained trail', () => {
    const config = defaultConfig('epitrochoid')
    config.duration.mode = 'infinite'
    config.appearance.mode = 'spectrum'
    const plan = createSamplingPlan(config)
    const chunks = [...strokeChunks(config, plan, { start: 0, end: 80 })]
    const second = chunks[1]
    expect(second.end - second.start).toBeGreaterThan(1)
    expect(strokeColor(config, plan, second.start + 1)).toBe(strokeColor(config, plan, second.start))
  })
})
