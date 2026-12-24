import { describe, expect, it } from 'vitest'
import type { AnimationFrameClock } from './animationClock'
import { ShowcaseCycleController, type ShowcaseCycleOptions } from './showcaseCycle'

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

  /** Feeds frames every `step` milliseconds until no frame is pending. */
  run(from: number, step: number, limit = 1000) {
    let timestamp = from
    for (let frame = 0; frame < limit && this.pending; frame++, timestamp += step) this.frame(timestamp)
    return timestamp
  }
}

function cycle(options: ShowcaseCycleOptions = { stillTime: 1.6, playing: true }) {
  const clock = new ManualClock()
  return { clock, playback: new ShowcaseCycleController(clock, 5, options) }
}

describe('3D showcase cycle', () => {
  it('opens ready at t = 0 when playing and on the completed still frame otherwise', () => {
    expect(cycle().playback.getSnapshot()).toEqual({ phase: 'paused', t: 0 })
    const still = cycle({ stillTime: 1.6, playing: false })
    expect(still.playback.getSnapshot()).toEqual({ phase: 'completed', t: 1.6 })
    expect(still.clock.pending).toBe(0)
  })

  it('runs for exactly one cycle and then completes on its last frame', () => {
    const { clock, playback } = cycle()
    let notifications = 0
    playback.subscribe(() => notifications++)
    playback.play()
    expect(playback.getSnapshot()).toEqual({ phase: 'running', t: 0 })
    clock.frame(1000)
    clock.frame(1250)
    expect(playback.getSnapshot()).toEqual({ phase: 'running', t: 0.25 })
    clock.run(1500, 250)
    expect(playback.getSnapshot()).toEqual({ phase: 'completed', t: 5 })
    expect(clock.pending).toBe(0)
    expect(notifications).toBe(21)
  })

  it('caps stalled frames so a frozen tab does not skip the cycle', () => {
    const { clock, playback } = cycle()
    playback.play()
    clock.frame(0)
    clock.frame(10_000)
    expect(playback.getSnapshot()).toEqual({ phase: 'running', t: 0.25 })
  })

  it('pauses on the current frame, resumes from it, and restarts once completed', () => {
    const { clock, playback } = cycle()
    playback.play()
    clock.frame(0)
    clock.frame(200)
    playback.pause()
    expect(playback.getSnapshot()).toEqual({ phase: 'paused', t: 0.2 })
    expect(clock.pending).toBe(0)
    playback.play()
    clock.frame(5000)
    clock.frame(5100)
    expect(playback.getSnapshot().t).toBeCloseTo(0.3, 10)
    clock.run(5200, 200)
    expect(playback.getSnapshot().phase).toBe('completed')
    playback.play()
    expect(playback.getSnapshot()).toEqual({ phase: 'running', t: 0 })
  })

  it('plays a reduced-motion still frame as a fresh cycle from t = 0', () => {
    const { clock, playback } = cycle({ stillTime: 2.2, playing: false })
    playback.play()
    expect(playback.getSnapshot()).toEqual({ phase: 'running', t: 0 })
    expect(clock.pending).toBe(1)
  })

  it('pauses while hidden and refuses to start until visible again', () => {
    const { clock, playback } = cycle()
    playback.play()
    clock.frame(0)
    clock.frame(200)
    playback.setHidden(true)
    expect(playback.getSnapshot()).toEqual({ phase: 'paused', t: 0.2 })
    expect(clock.pending).toBe(0)
    playback.play()
    expect(playback.getSnapshot().phase).toBe('paused')
    playback.setHidden(false)
    playback.play()
    expect(playback.getSnapshot()).toEqual({ phase: 'running', t: 0.2 })
  })

  it('stops scheduling frames and notifying listeners once disposed', () => {
    const { clock, playback } = cycle()
    let notifications = 0
    playback.subscribe(() => notifications++)
    playback.play()
    playback.dispose()
    expect(clock.pending).toBe(0)
    playback.pause()
    expect(notifications).toBe(1)
  })

  it('rejects invalid durations and still frames', () => {
    const clock = new ManualClock()
    expect(() => new ShowcaseCycleController(clock, 0, { stillTime: 0, playing: true })).toThrow(RangeError)
    expect(() => new ShowcaseCycleController(clock, 5, { stillTime: -1, playing: false })).toThrow(RangeError)
  })
})
