import { describe, expect, it, vi } from 'vitest'
import {
  BASE_STEPS_PER_SECOND, STEP_SPEED_MULTIPLIERS, StepPlaybackController,
} from './stepController'
import type { StepPlaybackClock } from './stepController'

class ManualClock implements StepPlaybackClock {
  private nextId = 0
  private callbacks = new Map<number, (timestamp: number) => void>()

  request(callback: (timestamp: number) => void) {
    const id = this.nextId++
    this.callbacks.set(id, callback)
    return id
  }

  cancel(id: number) {
    this.callbacks.delete(id)
  }

  get pending() {
    return this.callbacks.size
  }

  frame(timestamp: number) {
    const next = this.callbacks.keys().next()
    if (next.done) throw new Error('No animation frame is pending.')
    const id = next.value
    const callback = this.callbacks.get(id)
    if (!callback) throw new Error('The pending animation frame is missing.')
    this.callbacks.delete(id)
    callback(timestamp)
  }
}

function controller(maxStep = 4, rate = BASE_STEPS_PER_SECOND.singleLine, initialStep?: number) {
  const clock = new ManualClock()
  return { clock, playback: new StepPlaybackController(clock, maxStep, rate, initialStep) }
}

describe('initial step playback state', () => {
  it('opens completed by default and opens a valid shared step paused', () => {
    const complete = controller()
    expect(complete.playback.getSnapshot()).toEqual({ phase: 'completed', step: 4, maxStep: 4, speed: 1 })

    const paused = controller(4, 2.5, 2)
    expect(paused.playback.getSnapshot()).toEqual({ phase: 'paused', step: 2, maxStep: 4, speed: 1 })
    expect(paused.clock.pending).toBe(0)
  })

  it.each([-1, 4, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects invalid initial URL step %s', step => {
    const clock = new ManualClock()
    expect(() => new StepPlaybackController(clock, 4, 2.5, step)).toThrow(RangeError)
  })

  it('allows a single-point scene with no transitions', () => {
    const { playback } = controller(0)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 0, maxStep: 0 })
    playback.restart()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    playback.play()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 0 })
  })

  it('rejects an invalid maximum step or base rate', () => {
    const clock = new ManualClock()
    for (const maxStep of [-1, 1.2, Infinity]) {
      expect(() => new StepPlaybackController(clock, maxStep, 1)).toThrow(RangeError)
    }
    for (const rate of [0, -1, Infinity, NaN]) {
      expect(() => new StepPlaybackController(clock, 4, rate)).toThrow(RangeError)
    }
  })
})

describe('discrete transport transitions', () => {
  it('restarts at zero paused and moves one step at a time in either direction', () => {
    const { playback, clock } = controller()
    playback.restart()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    expect(clock.pending).toBe(0)

    playback.prev()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    playback.next()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 1 })
    playback.next()
    playback.next()
    playback.prev()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 2 })
    playback.finish()
    playback.prev()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 3 })
  })

  it('completes exactly at maxStep and does not advance past Finish', () => {
    const { playback, clock } = controller(2)
    playback.restart()
    playback.next()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 1 })
    playback.next()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 2 })
    playback.next()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 2 })
    expect(clock.pending).toBe(0)
  })

  it('play from Finish starts at zero while Play from a paused URL step continues there', () => {
    const complete = controller(4)
    complete.playback.play()
    expect(complete.playback.getSnapshot()).toMatchObject({ phase: 'running', step: 0 })
    expect(complete.clock.pending).toBe(1)

    const shared = controller(4, 2.5, 2)
    shared.playback.play()
    expect(shared.playback.getSnapshot()).toMatchObject({ phase: 'running', step: 2 })
    expect(shared.clock.pending).toBe(1)
  })

  it('pauses and cancels animation work; repeated pause and resume calls are safe', () => {
    const { playback, clock } = controller()
    playback.play()
    playback.pause()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    expect(clock.pending).toBe(0)
    playback.pause()
    playback.play()
    playback.play()
    expect(clock.pending).toBe(1)
    playback.dispose()
    expect(clock.pending).toBe(0)
  })

  it('finishes from any state and seek clamps to the step range', () => {
    const { playback, clock } = controller(4)
    playback.restart()
    playback.seek(2)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 2 })
    playback.seek(-7)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    playback.seek(99)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 4 })
    playback.play()
    playback.seek(3)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 3 })
    expect(clock.pending).toBe(1)
    playback.finish()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 4 })
    expect(clock.pending).toBe(0)
    expect(() => playback.seek(1.5)).toThrow(RangeError)
  })
})

describe('clock-based playback cadence', () => {
  it('accumulates fractional time and uses the configured base rate', () => {
    const { playback, clock } = controller(3, BASE_STEPS_PER_SECOND.singleLine)
    playback.play()
    clock.frame(0)
    clock.frame(200)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 0 })
    clock.frame(399)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 0 })
    clock.frame(400)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 1 })
    clock.frame(800)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 2 })
    clock.frame(1200)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 3 })
    expect(clock.pending).toBe(0)
  })

  it('uses the Multi-Line Art and clipping rates from the shared selector', () => {
    for (const [rate, timestamp] of [
      [BASE_STEPS_PER_SECOND.multiLineArt, 100],
      [BASE_STEPS_PER_SECOND.lineClipping, 1000 / BASE_STEPS_PER_SECOND.lineClipping],
    ]) {
      const { playback, clock } = controller(2, rate)
      playback.play()
      clock.frame(0)
      clock.frame(timestamp)
      expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 1 })
      playback.dispose()
    }
  })

  it('applies supported speed multipliers to the frame cadence', () => {
    expect(STEP_SPEED_MULTIPLIERS).toEqual([0.25, 0.5, 1, 2, 4])
    const { playback, clock } = controller(2, 2.5)
    playback.setSpeed(4)
    playback.play()
    clock.frame(0)
    clock.frame(100)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 1, speed: 4 })
    clock.frame(200)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'completed', step: 2, speed: 4 })
  })

  it('resets the current clock interval when speed changes but preserves step and phase', () => {
    const { playback, clock } = controller(4, 2.5)
    playback.play()
    clock.frame(0)
    clock.frame(200)
    expect(playback.getSnapshot().step).toBe(0)
    playback.setSpeed(2)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', step: 0, speed: 2 })
    clock.frame(400)
    expect(playback.getSnapshot().step).toBe(0)
    clock.frame(600)
    expect(playback.getSnapshot().step).toBe(1)
  })

  it('does not count backwards clock timestamps as elapsed time', () => {
    const { playback, clock } = controller(2, 10)
    playback.play()
    clock.frame(100)
    clock.frame(50)
    expect(playback.getSnapshot().step).toBe(0)
    clock.frame(200)
    expect(playback.getSnapshot().step).toBe(1)
  })
})

describe('visibility, snapshots and validation', () => {
  it('pauses immediately when hidden and does not auto-resume when visible', () => {
    const { playback, clock } = controller()
    playback.play()
    clock.frame(0)
    clock.frame(200)
    playback.setHidden(true)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    expect(clock.pending).toBe(0)
    playback.setHidden(false)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', step: 0 })
    expect(clock.pending).toBe(0)
    playback.play()
    expect(playback.getSnapshot().phase).toBe('running')
    expect(clock.pending).toBe(1)
  })

  it('publishes only actual state transitions and supports unsubscribe', () => {
    const { playback } = controller()
    const listener = vi.fn()
    const unsubscribe = playback.subscribe(listener)
    playback.pause()
    playback.setSpeed(1)
    expect(listener).not.toHaveBeenCalled()
    playback.restart()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    playback.next()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it.each([0, 0.1, 1.5, 5, Infinity, NaN])('rejects unsupported speed %s', speed => {
    const { playback } = controller()
    expect(() => playback.setSpeed(speed)).toThrow(RangeError)
  })

  it('does not schedule playback while already hidden', () => {
    const { playback, clock } = controller()
    playback.setHidden(true)
    playback.play()
    expect(playback.getSnapshot().phase).toBe('completed')
    expect(clock.pending).toBe(0)
    playback.restart()
    expect(playback.getSnapshot().phase).toBe('paused')
    playback.play()
    expect(playback.getSnapshot().phase).toBe('paused')
  })
})
