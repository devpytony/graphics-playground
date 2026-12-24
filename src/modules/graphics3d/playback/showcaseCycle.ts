import { MAX_FRAME_SECONDS, type AnimationFrameClock } from './animationClock'

export type ShowcaseCyclePhase = 'paused' | 'running' | 'completed'

export interface ShowcaseCycleSnapshot {
  phase: ShowcaseCyclePhase
  /** Composition time in seconds. */
  t: number
}

export interface ShowcaseCycleOptions {
  /** Curated frame shown while the cycle is completed without having run (reduced motion or a paused showcase). */
  stillTime: number
  /** `true` opens paused at `t = 0`, ready to play; `false` opens completed on the still frame. */
  playing: boolean
}

const browserClock: AnimationFrameClock = {
  request: callback => requestAnimationFrame(callback),
  cancel: id => cancelAnimationFrame(id),
}

/**
 * One timed Home showcase cycle for a continuous 3D composition: `t` runs from `0` to the cycle duration at `1×`, then
 * the cycle completes so the shared finished dwell can advance the rotation. Playing a completed cycle restarts it.
 */
export class ShowcaseCycleController {
  private readonly listeners = new Set<() => void>()
  private snapshot: ShowcaseCycleSnapshot
  private frameId: number | null = null
  private lastTimestamp: number | null = null
  private hidden = false

  constructor(private readonly clock: AnimationFrameClock, private readonly duration: number, options: ShowcaseCycleOptions) {
    if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('The showcase cycle must last a finite positive time.')
    if (!Number.isFinite(options.stillTime) || options.stillTime < 0) throw new RangeError('The still frame time must be a finite nonnegative number.')
    this.snapshot = options.playing ? { phase: 'paused', t: 0 } : { phase: 'completed', t: options.stillTime }
  }

  static withBrowserClock(duration: number, options: ShowcaseCycleOptions) {
    return new ShowcaseCycleController(browserClock, duration, options)
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): ShowcaseCycleSnapshot => this.snapshot

  play() {
    if (this.hidden || this.snapshot.phase === 'running') return
    this.publish({ phase: 'running', t: this.snapshot.phase === 'completed' ? 0 : this.snapshot.t })
    this.schedule()
  }

  pause() {
    if (this.snapshot.phase !== 'running') return
    this.stopClock()
    this.publish({ phase: 'paused', t: this.snapshot.t })
  }

  /** Hidden tabs pause the cycle; the page resumes it once visible again. */
  setHidden(hidden: boolean) {
    this.hidden = hidden
    if (hidden) this.pause()
  }

  dispose() {
    this.stopClock()
    this.listeners.clear()
  }

  private publish(next: ShowcaseCycleSnapshot) {
    if (next.phase === this.snapshot.phase && next.t === this.snapshot.t) return
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }

  private stopClock() {
    if (this.frameId !== null) this.clock.cancel(this.frameId)
    this.frameId = null
    this.lastTimestamp = null
  }

  private schedule() {
    if (this.frameId === null && !this.hidden && this.snapshot.phase === 'running') this.frameId = this.clock.request(this.tick)
  }

  private readonly tick = (timestamp: number) => {
    this.frameId = null
    if (this.hidden || this.snapshot.phase !== 'running') return
    if (this.lastTimestamp !== null) {
      const elapsed = Math.min(MAX_FRAME_SECONDS, Math.max(0, timestamp - this.lastTimestamp) / 1000)
      const t = this.snapshot.t + elapsed
      if (t >= this.duration) {
        this.stopClock()
        this.publish({ phase: 'completed', t: this.duration })
        return
      }
      this.publish({ phase: 'running', t })
    }
    this.lastTimestamp = this.lastTimestamp === null ? timestamp : Math.max(this.lastTimestamp, timestamp)
    this.schedule()
  }
}
