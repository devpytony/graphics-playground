import { describe, expect, it, vi } from 'vitest'
import { createSamplingPlan, type SamplingPlan } from '../../modules/curves/algorithms/sampling'
import { defaultConfig } from '../../modules/curves/config'
import { AnimationController } from './controller'

class ManualClock {
  private callbacks = new Map<number, (timestamp: number) => void>()
  private nextId = 0

  request(callback: (timestamp: number) => void) {
    const id = this.nextId++
    this.callbacks.set(id, callback)
    return id
  }

  cancel(id: number) {
    this.callbacks.delete(id)
  }

  frame(timestamp: number) {
    const callbacks = [...this.callbacks.values()]
    this.callbacks.clear()
    for (const callback of callbacks) callback(timestamp)
  }

  get pending() {
    return this.callbacks.size
  }
}

const finite: SamplingPlan = {
  samplesPerRevolution: 120,
  closureRevolutions: 3,
  totalSteps: 360,
  maxRetainedSteps: 12_000,
  cycleSteps: 360,
}

function setup(plan = finite) {
  const clock = new ManualClock()
  return { clock, controller: new AnimationController(clock, plan) }
}

describe('animation controller', () => {
  it('publishes progress to bound subscribers and preserves snapshot identity between changes', () => {
    const { clock, controller } = setup()
    const { subscribe, getSnapshot } = controller
    const listener = vi.fn()
    const unsubscribe = subscribe(listener)
    const idle = getSnapshot()
    expect(idle).toEqual({ phase: 'idle', range: { start: 0, end: 0 }, speed: 1 })

    controller.setSpeed(1)
    expect(getSnapshot()).toBe(idle)
    expect(listener).not.toHaveBeenCalled()

    controller.play()
    const running = getSnapshot()
    expect(running.phase).toBe('running')
    expect(listener).toHaveBeenCalledTimes(1)

    clock.frame(0)
    expect(getSnapshot()).toBe(running)
    clock.frame(100)
    expect(getSnapshot().range).toEqual({ start: 0, end: 12 })
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    controller.clear()
    expect(listener).toHaveBeenCalledTimes(2)
    expect(clock.pending).toBe(0)
  })

  it('pauses and resumes without adding time spent paused', () => {
    const { clock, controller } = setup()
    controller.play()
    clock.frame(0)
    clock.frame(100)
    controller.pause()
    expect(controller.getSnapshot()).toMatchObject({ phase: 'paused', range: { end: 12 } })
    expect(clock.pending).toBe(0)

    controller.play()
    clock.frame(15_000)
    expect(controller.getSnapshot().range.end).toBe(12)
    clock.frame(15_050)
    expect(controller.getSnapshot().range.end).toBe(18)
  })

  it('progresses equally over elapsed time at different refresh rates', () => {
    function progress(frames: number) {
      const { clock, controller } = setup()
      controller.play()
      for (let index = 0; index <= frames; index++) {
        clock.frame(index * 1000 / frames)
      }
      return controller.getSnapshot().range.end
    }

    expect(progress(60)).toBe(120)
    expect(progress(144)).toBe(120)
  })

  it('changes speed without resetting its range and enforces speed limits', () => {
    const { clock, controller } = setup()
    controller.play()
    clock.frame(0)
    clock.frame(100)
    controller.setSpeed(2)
    expect(controller.getSnapshot()).toMatchObject({ range: { end: 12 }, speed: 2 })

    clock.frame(200)
    expect(controller.getSnapshot().range.end).toBe(36)
    controller.setSpeed(8)
    expect(controller.getSnapshot().speed).toBe(4)
    controller.setSpeed(0)
    expect(controller.getSnapshot().speed).toBe(0.25)
    controller.setSpeed(Number.NaN)
    expect(controller.getSnapshot().speed).toBe(0.25)
  })

  it('restarts from zero and clears without leaving a scheduled frame', () => {
    const { clock, controller } = setup()
    controller.seek(115)
    controller.restart()
    expect(controller.getSnapshot()).toMatchObject({ phase: 'running', range: { start: 0, end: 0 } })
    expect(clock.pending).toBe(1)

    controller.clear()
    expect(controller.getSnapshot()).toMatchObject({ phase: 'idle', range: { start: 0, end: 0 } })
    expect(clock.pending).toBe(0)
  })

  it('seeks, steps, and completes on the exact final sample', () => {
    const { clock, controller } = setup()
    controller.play()
    controller.seek(70.2)
    expect(controller.getSnapshot()).toMatchObject({ phase: 'running', range: { end: 70 } })
    controller.step()
    expect(controller.getSnapshot()).toMatchObject({ phase: 'paused', range: { end: 71 } })
    expect(clock.pending).toBe(0)

    controller.seek(359)
    controller.play()
    clock.frame(0)
    clock.frame(100)
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', range: { start: 0, end: 360 } })
    expect(clock.pending).toBe(0)

    const completed = controller.getSnapshot()
    controller.step()
    expect(controller.getSnapshot()).toBe(completed)
    controller.play()
    expect(controller.getSnapshot()).toMatchObject({ phase: 'running', range: { end: 0 } })
    expect(clock.pending).toBe(1)
  })

  it('configures a new geometry with an exact finished preview or a fresh animation', () => {
    const { clock, controller } = setup()
    controller.setSpeed(2)
    controller.seek(215)
    const changed = { ...finite, samplesPerRevolution: 30, totalSteps: 90, cycleSteps: 90 }

    controller.configure(changed, 'complete')
    expect(controller.getSnapshot()).toEqual({ phase: 'completed', range: { start: 0, end: 90 }, speed: 2 })
    controller.configure(changed, 'play')
    expect(controller.getSnapshot()).toEqual({ phase: 'running', range: { start: 0, end: 0 }, speed: 2 })
    clock.frame(0)
    clock.frame(100)
    expect(controller.getSnapshot().range.end).toBe(6)

    controller.configure(changed, 'idle')
    expect(controller.getSnapshot()).toEqual({ phase: 'idle', range: { start: 0, end: 0 }, speed: 2 })
    expect(clock.pending).toBe(0)
  })

  it('previews one orbit for a reduced-motion infinite drawing and ignores its seek commands', () => {
    const infinite = { ...finite, totalSteps: null }
    const clock = new ManualClock()
    const controller = new AnimationController(clock, infinite, 'complete')

    expect(controller.getSnapshot()).toMatchObject({ phase: 'paused', range: { start: 0, end: 120 } })
    const preview = controller.getSnapshot()
    controller.seek(52)
    expect(controller.getSnapshot()).toBe(preview)
    expect(clock.pending).toBe(0)

    controller.configure(finite, 'complete')
    expect(controller.getSnapshot()).toMatchObject({ phase: 'completed', range: { end: 360 } })
    expect(new AnimationController(clock, finite, 'complete').getSnapshot()).toEqual(controller.getSnapshot())

    const dense = { ...infinite, samplesPerRevolution: 160_016, maxRetainedSteps: 32_768 }
    controller.configure(dense, 'complete')
    expect(controller.getSnapshot()).toMatchObject({ phase: 'paused', range: { start: 0, end: 32_768 } })
    expect(new AnimationController(clock, dense, 'complete').getSnapshot()).toEqual(controller.getSnapshot())
  })

  it('stops on hidden and waits for explicit resume when visible again', () => {
    const { clock, controller } = setup()
    controller.play()
    clock.frame(0)
    clock.frame(100)
    controller.setHidden(true)
    expect(controller.getSnapshot()).toMatchObject({ phase: 'paused', range: { end: 12 } })
    expect(clock.pending).toBe(0)

    controller.play()
    clock.frame(40_000)
    expect(controller.getSnapshot()).toMatchObject({ phase: 'paused', range: { end: 12 } })
    controller.setHidden(false)
    expect(clock.pending).toBe(0)

    controller.play()
    clock.frame(60_000)
    expect(controller.getSnapshot().range.end).toBe(12)
    clock.frame(60_050)
    expect(controller.getSnapshot().range.end).toBe(18)
  })

  it('caps elapsed time and frame work during stalls', () => {
    const ordinary = setup()
    ordinary.controller.play()
    ordinary.clock.frame(0)
    ordinary.clock.frame(5000)
    expect(ordinary.controller.getSnapshot().range.end).toBe(12)

    const dense = setup({ ...finite, samplesPerRevolution: 160_016, totalSteps: null, maxRetainedSteps: 32_768 })
    dense.controller.setSpeed(4)
    dense.controller.play()
    dense.clock.frame(0)
    dense.clock.frame(100)
    expect(dense.controller.getSnapshot().range.end).toBe(4096)
    dense.clock.frame(200)
    expect(dense.controller.getSnapshot().range.end).toBe(8192)
  })

  it('trims quarter-window blocks mid-orbit while keeping a connected range', () => {
    const infinite = { ...finite, totalSteps: null, maxRetainedSteps: 900 }
    const { clock, controller } = setup(infinite)
    controller.play()
    for (let frame = 0; frame <= 101; frame++) clock.frame(frame * 100)

    expect(controller.getSnapshot()).toMatchObject({
      phase: 'running',
      range: { start: 450, end: 1212 },
    })
  })

  it('preserves a connected recent suffix under the point budget for dense infinite curves', () => {
    const config = defaultConfig('epitrochoid')
    config.geometry = { R: 1000, r: 0.1, ratio: 3 }
    config.duration.mode = 'infinite'
    const plan = createSamplingPlan(config)
    const { clock, controller } = setup(plan)
    controller.setSpeed(4)
    controller.play()
    const trim = Math.ceil(plan.maxRetainedSteps / 4)
    let previousEnd = 0

    for (let frame = 0; frame <= 100; frame++) {
      clock.frame(frame * 100)
      const { start, end } = controller.getSnapshot().range
      expect(start).toBeLessThanOrEqual(previousEnd)
      expect(end - start).toBeLessThanOrEqual(plan.maxRetainedSteps)
      expect(start % trim).toBe(0)
      if (start > 0) expect(end - start).toBeGreaterThanOrEqual(plan.maxRetainedSteps - trim)
      previousEnd = end
    }
    expect(controller.getSnapshot().range.start).toBeGreaterThan(0)
  })

  it('cancels on dispose even if called during a notification and can be started again', () => {
    const { clock, controller } = setup()
    const subscriber = vi.fn()
    const stopOnProgress = controller.subscribe(() => {
      if (controller.getSnapshot().range.end === 12) controller.dispose()
    })
    const unsubscribe = controller.subscribe(subscriber)

    controller.play()
    clock.frame(0)
    clock.frame(100)
    expect(clock.pending).toBe(0)
    expect(subscriber).toHaveBeenCalledTimes(2)

    stopOnProgress()
    controller.play()
    expect(clock.pending).toBe(1)
    controller.dispose()
    expect(clock.pending).toBe(0)
    unsubscribe()
    controller.clear()
    expect(subscriber).toHaveBeenCalledTimes(2)
  })
})
