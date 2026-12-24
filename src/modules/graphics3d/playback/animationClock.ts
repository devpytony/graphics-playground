import type { PlaybackSpeed } from '../types'

export type AnimationPhase = 'paused' | 'running'

export interface AnimationSnapshot {
  phase: AnimationPhase
  /** Continuous scene time in seconds. */
  t: number
  speed: PlaybackSpeed
}

export interface AnimationFrameClock {
  request(callback: (timestamp: number) => void): number
  cancel(id: number): void
}

export interface AnimationClockOptions {
  /** Starting time in seconds (default `0`). */
  time?: number
  /** Whether playback starts running (default `true`). */
  playing?: boolean
  speed?: PlaybackSpeed
  /** Time wraps into `[0, period)`; defaults to one hour so shared `t` values stay bounded. */
  period?: number
}

export const ANIMATION_SPEEDS: readonly PlaybackSpeed[] = [0.25, 0.5, 1, 2, 4]
export const DEFAULT_ANIMATION_PERIOD = 3600
/** Longest frame gap integrated at once, so a stalled tab does not jump the scene forward. */
export const MAX_FRAME_SECONDS = 0.25
/** Default paused frame step: one 60 Hz frame. */
export const FRAME_STEP_SECONDS = 1 / 60
/** Transport `Prev`/`Next` step: large enough to walk through a whole cycle and exact in share links. */
export const TRANSPORT_STEP_SECONDS = 0.1

/** Position of `t` inside its `length`-second timeline window, at share-link precision and always below `length`. */
export function timelinePosition(t: number, length: number): number {
  return Math.min(Math.round((t % length) * 100) / 100, timelineEnd(length))
}

/** Last selectable position: the window end itself is the start of the next window. */
export function timelineEnd(length: number): number {
  return Math.round((length - 0.01) * 100) / 100
}

/** Scene time for a timeline position, staying in the window that currently contains `t`. */
export function timelineTime(t: number, length: number, position: number): number {
  return t - (t % length) + position
}

export interface InitialPlaybackInput {
  /** Paused time restored from a share URL, or `null`. */
  sharedTime: number | null
  reducedMotion: boolean
  /** Curated expressive frame shown when motion is reduced. */
  stillTime: number
}

/** Shared `t` always opens paused there; reduced motion opens paused on the curated frame; otherwise play from `0`. */
export function initialPlayback({ sharedTime, reducedMotion, stillTime }: InitialPlaybackInput): Required<Pick<AnimationClockOptions, 'time' | 'playing'>> {
  if (sharedTime !== null) return { time: sharedTime, playing: false }
  if (reducedMotion) return { time: stillTime, playing: false }
  return { time: 0, playing: true }
}

const browserClock: AnimationFrameClock = {
  request: callback => requestAnimationFrame(callback),
  cancel: id => cancelAnimationFrame(id),
}

function assertSpeed(multiplier: number): asserts multiplier is PlaybackSpeed {
  if (!ANIMATION_SPEEDS.some(speed => speed === multiplier)) {
    throw new RangeError(`Playback speed must be one of ${ANIMATION_SPEEDS.join(', ')}.`)
  }
}

/**
 * Deterministic continuous playback clock for animated 3D scenes. Visual-only edits never touch it, so a paused
 * frame `t` survives render-mode, projection, palette, and camera changes.
 */
export class AnimationClockController {
  private readonly listeners = new Set<() => void>()
  private readonly period: number
  private snapshot: AnimationSnapshot
  private frameId: number | null = null
  private lastTimestamp: number | null = null
  private hidden = false
  private resumeWhenVisible = false

  constructor(private readonly clock: AnimationFrameClock, options: AnimationClockOptions = {}) {
    const { time = 0, playing = true, speed = 1, period = DEFAULT_ANIMATION_PERIOD } = options
    if (!Number.isFinite(period) || period <= 0) throw new RangeError('The animation period must be a finite positive number.')
    if (!Number.isFinite(time) || time < 0) throw new RangeError('The animation time must be a finite nonnegative number.')
    assertSpeed(speed)
    this.period = period
    this.snapshot = { phase: playing ? 'running' : 'paused', t: this.wrap(time), speed }
    this.schedule()
  }

  static withBrowserClock(options?: AnimationClockOptions) {
    return new AnimationClockController(browserClock, options)
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): AnimationSnapshot => this.snapshot

  get isHidden() {
    return this.hidden
  }

  play() {
    if (this.hidden) {
      this.resumeWhenVisible = true
      return
    }
    if (this.snapshot.phase === 'running') return
    this.publish({ phase: 'running' })
    this.schedule()
  }

  pause() {
    this.resumeWhenVisible = false
    if (this.snapshot.phase !== 'running') return
    this.stopClock()
    this.publish({ phase: 'paused' })
  }

  toggle() {
    if (this.snapshot.phase === 'running' || (this.hidden && this.resumeWhenVisible)) this.pause()
    else this.play()
  }

  /** Jumps back to `t = 0` without changing whether playback runs. */
  restart() {
    this.seek(0)
  }

  /** Frame-steps the scene; a running clock pauses first so the visitor can inspect neighboring instants. */
  stepBy(dt: number = FRAME_STEP_SECONDS) {
    if (!Number.isFinite(dt)) throw new RangeError('The frame step must be a finite number of seconds.')
    this.pause()
    this.publish({ t: this.wrap(Math.max(0, this.snapshot.t + dt)) })
  }

  seek(t: number) {
    if (!Number.isFinite(t)) throw new RangeError('The animation time must be a finite number.')
    this.lastTimestamp = null
    this.publish({ t: this.wrap(Math.max(0, t)) })
  }

  setSpeed(multiplier: number) {
    assertSpeed(multiplier)
    this.publish({ speed: multiplier })
  }

  /** Hiding the tab pauses playback; it resumes on return only if it was running when hidden. */
  setHidden(hidden: boolean) {
    if (hidden === this.hidden) return
    if (hidden) {
      const running = this.snapshot.phase === 'running'
      this.pause()
      this.resumeWhenVisible = running
      this.hidden = true
      return
    }
    this.hidden = false
    if (this.resumeWhenVisible) {
      this.resumeWhenVisible = false
      this.play()
    }
  }

  dispose() {
    this.stopClock()
    this.listeners.clear()
  }

  private wrap(t: number) {
    const wrapped = t % this.period
    return wrapped < 0 ? wrapped + this.period : wrapped
  }

  private publish(change: Partial<AnimationSnapshot>) {
    const previous = this.snapshot
    const next = { ...previous, ...change }
    if (next.phase === previous.phase && next.t === previous.t && next.speed === previous.speed) return
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }

  private stopClock() {
    if (this.frameId !== null) this.clock.cancel(this.frameId)
    this.frameId = null
    this.lastTimestamp = null
  }

  private schedule() {
    if (this.frameId === null && !this.hidden && this.snapshot.phase === 'running') {
      this.frameId = this.clock.request(this.tick)
    }
  }

  private readonly tick = (timestamp: number) => {
    this.frameId = null
    if (this.hidden || this.snapshot.phase !== 'running') return
    if (this.lastTimestamp !== null) {
      const elapsed = Math.min(MAX_FRAME_SECONDS, Math.max(0, timestamp - this.lastTimestamp) / 1000)
      if (elapsed > 0) this.publish({ t: this.wrap(this.snapshot.t + elapsed * this.snapshot.speed) })
    }
    this.lastTimestamp = this.lastTimestamp === null ? timestamp : Math.max(this.lastTimestamp, timestamp)
    this.schedule()
  }
}
