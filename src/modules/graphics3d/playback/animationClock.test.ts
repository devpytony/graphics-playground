import { describe, expect, it, vi } from 'vitest'
import {
  ANIMATION_SPEEDS, AnimationClockController, FRAME_STEP_SECONDS, MAX_FRAME_SECONDS, initialPlayback, timelineEnd, timelinePosition,
  timelineTime,
} from './animationClock'
import type { AnimationClockOptions, AnimationFrameClock } from './animationClock'

class ManualClock implements AnimationFrameClock {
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
    const callback = this.callbacks.get(next.value)
    if (!callback) throw new Error('The pending animation frame is missing.')
    this.callbacks.delete(next.value)
    callback(timestamp)
  }
}

function controller(options?: AnimationClockOptions) {
  const clock = new ManualClock()
  return { clock, playback: new AnimationClockController(clock, options) }
}

describe('initial animation state', () => {
  it('plays from zero by default and opens shared or reduced-motion frames paused', () => {
    expect(initialPlayback({ sharedTime: null, reducedMotion: false, stillTime: 1.6 })).toEqual({ time: 0, playing: true })
    expect(initialPlayback({ sharedTime: null, reducedMotion: true, stillTime: 1.6 })).toEqual({ time: 1.6, playing: false })
    expect(initialPlayback({ sharedTime: 4.25, reducedMotion: false, stillTime: 1.6 })).toEqual({ time: 4.25, playing: false })
    expect(initialPlayback({ sharedTime: 4.25, reducedMotion: true, stillTime: 1.6 })).toEqual({ time: 4.25, playing: false })

    const running = controller()
    expect(running.playback.getSnapshot()).toEqual({ phase: 'running', t: 0, speed: 1 })
    expect(running.clock.pending).toBe(1)

    const reduced = controller(initialPlayback({ sharedTime: null, reducedMotion: true, stillTime: 2.2 }))
    expect(reduced.playback.getSnapshot()).toEqual({ phase: 'paused', t: 2.2, speed: 1 })
    expect(reduced.clock.pending).toBe(0)
  })

  it('rejects invalid construction options', () => {
    const clock = new ManualClock()
    expect(() => new AnimationClockController(clock, { time: -1 })).toThrow(RangeError)
    expect(() => new AnimationClockController(clock, { time: Number.NaN })).toThrow(RangeError)
    expect(() => new AnimationClockController(clock, { period: 0 })).toThrow(RangeError)
    expect(() => new AnimationClockController(clock, { speed: 3 as never })).toThrow(RangeError)
  })
})

describe('continuous playback', () => {
  it('advances by elapsed wall time multiplied by the speed', () => {
    const { clock, playback } = controller()
    clock.frame(1000)
    expect(playback.getSnapshot().t).toBe(0)
    clock.frame(1100)
    expect(playback.getSnapshot().t).toBeCloseTo(0.1, 10)

    playback.setSpeed(4)
    clock.frame(1200)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'running', speed: 4 })
    expect(playback.getSnapshot().t).toBeCloseTo(0.5, 10)

    playback.setSpeed(0.25)
    clock.frame(1400)
    expect(playback.getSnapshot().t).toBeCloseTo(0.55, 10)
  })

  it('accepts exactly the documented speed multipliers', () => {
    const { playback } = controller({ playing: false })
    expect(ANIMATION_SPEEDS).toEqual([0.25, 0.5, 1, 2, 4])
    for (const speed of ANIMATION_SPEEDS) {
      playback.setSpeed(speed)
      expect(playback.getSnapshot().speed).toBe(speed)
    }
    expect(() => playback.setSpeed(3)).toThrow(RangeError)
    expect(() => playback.setSpeed(0)).toThrow(RangeError)
  })

  it('clamps long frame gaps and ignores clocks that run backwards', () => {
    const { clock, playback } = controller()
    clock.frame(0)
    clock.frame(10_000)
    expect(playback.getSnapshot().t).toBeCloseTo(MAX_FRAME_SECONDS, 10)
    clock.frame(9_000)
    expect(playback.getSnapshot().t).toBeCloseTo(MAX_FRAME_SECONDS, 10)
    clock.frame(10_100)
    expect(playback.getSnapshot().t).toBeCloseTo(MAX_FRAME_SECONDS + 0.1, 10)
  })

  it('wraps time into the configured period', () => {
    const { clock, playback } = controller({ time: 5.9, period: 6 })
    clock.frame(0)
    clock.frame(200)
    expect(playback.getSnapshot().t).toBeCloseTo(0.1, 10)
    playback.seek(13)
    expect(playback.getSnapshot().t).toBeCloseTo(1, 10)
  })
})

describe('transport transitions', () => {
  it('pauses, resumes without jumping, and toggles', () => {
    const { clock, playback } = controller()
    clock.frame(0)
    clock.frame(250)
    clock.frame(500)
    playback.pause()
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', t: 0.5 })
    expect(clock.pending).toBe(0)

    playback.play()
    expect(playback.getSnapshot().phase).toBe('running')
    clock.frame(5_000)
    expect(playback.getSnapshot().t).toBe(0.5)
    clock.frame(5_100)
    expect(playback.getSnapshot().t).toBeCloseTo(0.6, 10)

    playback.toggle()
    expect(playback.getSnapshot().phase).toBe('paused')
    playback.toggle()
    expect(playback.getSnapshot().phase).toBe('running')
  })

  it('restarts at zero while preserving the running or paused phase', () => {
    const running = controller({ time: 3 })
    running.playback.restart()
    expect(running.playback.getSnapshot()).toMatchObject({ phase: 'running', t: 0 })

    const paused = controller({ time: 3, playing: false })
    paused.playback.restart()
    expect(paused.playback.getSnapshot()).toEqual({ phase: 'paused', t: 0, speed: 1 })
    expect(paused.clock.pending).toBe(0)
  })

  it('frame-steps forwards and backwards from a paused frame and pauses a running clock first', () => {
    const { clock, playback } = controller({ time: 1 })
    playback.stepBy()
    expect(playback.getSnapshot().phase).toBe('paused')
    expect(playback.getSnapshot().t).toBeCloseTo(1 + FRAME_STEP_SECONDS, 10)
    expect(clock.pending).toBe(0)

    playback.stepBy(-0.5)
    expect(playback.getSnapshot().t).toBeCloseTo(0.5 + FRAME_STEP_SECONDS, 10)
    playback.stepBy(-5)
    expect(playback.getSnapshot().t).toBe(0)
    expect(() => playback.stepBy(Number.POSITIVE_INFINITY)).toThrow(RangeError)
  })

  it('seeks to a paused frame without starting playback and rejects non-finite times', () => {
    const { clock, playback } = controller({ playing: false })
    playback.seek(2.75)
    expect(playback.getSnapshot()).toEqual({ phase: 'paused', t: 2.75, speed: 1 })
    expect(clock.pending).toBe(0)
    playback.seek(-3)
    expect(playback.getSnapshot().t).toBe(0)
    expect(() => playback.seek(Number.NaN)).toThrow(RangeError)
  })

  it('auto-pauses while hidden and resumes only if it was running before', () => {
    const { clock, playback } = controller()
    clock.frame(0)
    clock.frame(200)
    clock.frame(400)
    playback.setHidden(true)
    expect(playback.getSnapshot()).toMatchObject({ phase: 'paused', t: 0.4 })
    expect(playback.isHidden).toBe(true)
    expect(clock.pending).toBe(0)

    playback.setHidden(false)
    expect(playback.getSnapshot().phase).toBe('running')
    clock.frame(60_000)
    clock.frame(60_100)
    expect(playback.getSnapshot().t).toBeCloseTo(0.5, 10)

    playback.pause()
    playback.setHidden(true)
    playback.setHidden(false)
    expect(playback.getSnapshot().phase).toBe('paused')
  })

  it('defers play requested while hidden until the page becomes visible again', () => {
    const { clock, playback } = controller({ playing: false })
    playback.setHidden(true)
    playback.play()
    expect(playback.getSnapshot().phase).toBe('paused')
    expect(clock.pending).toBe(0)
    playback.setHidden(false)
    expect(playback.getSnapshot().phase).toBe('running')
    expect(clock.pending).toBe(1)
  })

  it('maps scene time onto a repeating timeline window and scrubs without leaving it', () => {
    expect(timelinePosition(2.5, 5)).toBe(2.5)
    expect(timelinePosition(23.4, 10)).toBe(3.4)
    expect(timelinePosition(12, 6)).toBe(0)
    // Rounding up to the window end must not wrap the thumb back to the start.
    expect(timelinePosition(9.999, 10)).toBe(timelineEnd(10))
    expect(timelineEnd(10)).toBe(9.99)
    expect(timelineTime(2.5, 5, 4)).toBe(4)
    expect(timelineTime(23.4, 10, 5)).toBeCloseTo(25, 10)
  })

  it('notifies subscribers only on real changes and stops after dispose', () => {
    const { clock, playback } = controller({ playing: false })
    const listener = vi.fn()
    const unsubscribe = playback.subscribe(listener)
    playback.pause()
    playback.setSpeed(1)
    expect(listener).not.toHaveBeenCalled()

    playback.seek(1)
    playback.setSpeed(2)
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    playback.seek(2)
    expect(listener).toHaveBeenCalledTimes(2)

    playback.play()
    expect(clock.pending).toBe(1)
    playback.dispose()
    expect(clock.pending).toBe(0)
  })
})
