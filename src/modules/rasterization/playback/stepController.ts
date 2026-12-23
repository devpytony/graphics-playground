export type StepPlaybackPhase = 'paused' | 'running' | 'completed'

export interface StepPlaybackSnapshot {
  phase: StepPlaybackPhase
  step: number
  maxStep: number
  speed: number
}

export interface StepPlaybackClock {
  request(callback: (timestamp: number) => void): number
  cancel(id: number): void
}

export interface StepPlaybackRates {
  singleLine: number
  multiLineArt: number
  lineClipping: number
}

export const STEP_SPEED_MULTIPLIERS = [0.25, 0.5, 1, 2, 4] as const
export const BASE_STEPS_PER_SECOND: Readonly<StepPlaybackRates> = {
  singleLine: 2.5,
  multiLineArt: 10,
  lineClipping: 0.9,
}

const browserClock: StepPlaybackClock = {
  request: callback => requestAnimationFrame(callback),
  cancel: id => cancelAnimationFrame(id),
}

export class StepPlaybackController {
  private readonly listeners = new Set<() => void>()
  private snapshot: StepPlaybackSnapshot
  private frameId: number | null = null
  private lastTimestamp: number | null = null
  private partialStep = 0
  private hidden = false

  constructor(
    private readonly clock: StepPlaybackClock,
    maxStep: number,
    private readonly baseStepsPerSecond: number,
    initialStep?: number,
  ) {
    if (!Number.isSafeInteger(maxStep) || maxStep < 0) {
      throw new RangeError('The maximum playback step must be a nonnegative safe integer.')
    }
    if (!Number.isFinite(baseStepsPerSecond) || baseStepsPerSecond <= 0) {
      throw new RangeError('The base playback rate must be a finite positive number.')
    }
    if (initialStep !== undefined &&
        (!Number.isSafeInteger(initialStep) || initialStep < 0 || initialStep >= maxStep)) {
      throw new RangeError('An initial playback step must be within the unfinished range.')
    }

    this.snapshot = initialStep === undefined
      ? { phase: 'completed', step: maxStep, maxStep, speed: 1 }
      : { phase: 'paused', step: initialStep, maxStep, speed: 1 }
  }

  static withBrowserClock(maxStep: number, baseStepsPerSecond: number, initialStep?: number) {
    return new StepPlaybackController(browserClock, maxStep, baseStepsPerSecond, initialStep)
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = (): StepPlaybackSnapshot => this.snapshot

  restart() {
    this.stopClock()
    this.publish('paused', 0)
  }

  prev() {
    this.stopClock()
    const step = Math.max(0, this.snapshot.step - 1)
    this.publish(this.snapshot.maxStep === 0 ? 'completed' : 'paused', step)
  }

  next() {
    if (this.snapshot.phase === 'completed') return
    this.stopClock()
    const step = Math.min(this.snapshot.maxStep, this.snapshot.step + 1)
    this.publish(step === this.snapshot.maxStep ? 'completed' : 'paused', step)
  }

  play() {
    if (this.hidden || this.snapshot.phase === 'running') return
    if (this.snapshot.maxStep === 0) {
      this.stopClock()
      this.publish('completed', 0)
      return
    }

    this.stopClock()
    const step = this.snapshot.phase === 'completed' ? 0 : this.snapshot.step
    this.publish('running', step)
    this.schedule()
  }

  pause() {
    if (this.snapshot.phase !== 'running') return
    this.stopClock()
    this.publish('paused', this.snapshot.step)
  }

  finish() {
    this.stopClock()
    this.publish('completed', this.snapshot.maxStep)
  }

  seek(step: number) {
    if (!Number.isSafeInteger(step)) throw new RangeError('The playback step must be an integer.')
    this.stopClock()
    const bounded = Math.min(this.snapshot.maxStep, Math.max(0, step))
    const phase = bounded === this.snapshot.maxStep
      ? 'completed'
      : this.snapshot.phase === 'running' ? 'running' : 'paused'
    this.publish(phase, bounded)
    this.schedule()
  }

  setSpeed(multiplier: number) {
    if (!STEP_SPEED_MULTIPLIERS.some(speed => speed === multiplier)) {
      throw new RangeError(`Playback speed must be one of ${STEP_SPEED_MULTIPLIERS.join(', ')}.`)
    }
    const { phase, step, maxStep, speed } = this.snapshot
    if (multiplier === speed) return

    this.stopClock()
    this.publish(phase, step, maxStep, multiplier)
    this.schedule()
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden
    if (hidden) {
      this.pause()
      return
    }
    this.schedule()
  }

  dispose() {
    this.stopClock()
    this.listeners.clear()
  }

  private publish(
    phase: StepPlaybackPhase,
    step: number,
    maxStep = this.snapshot.maxStep,
    speed = this.snapshot.speed,
  ) {
    const previous = this.snapshot
    if (phase === previous.phase && step === previous.step && maxStep === previous.maxStep && speed === previous.speed) {
      return
    }
    this.snapshot = { phase, step, maxStep, speed }
    for (const listener of this.listeners) listener()
  }

  private stopClock() {
    if (this.frameId !== null) this.clock.cancel(this.frameId)
    this.frameId = null
    this.lastTimestamp = null
    this.partialStep = 0
  }

  private schedule() {
    if (this.frameId === null && !this.hidden && this.snapshot.phase === 'running') {
      this.frameId = this.clock.request(this.tick)
    }
  }

  private readonly tick = (timestamp: number) => {
    this.frameId = null
    if (this.hidden || this.snapshot.phase !== 'running') return

    if (this.lastTimestamp === null) {
      this.lastTimestamp = timestamp
    } else {
      const elapsed = Math.max(0, timestamp - this.lastTimestamp)
      this.lastTimestamp = Math.max(this.lastTimestamp, timestamp)
      const due = this.partialStep + elapsed / 1000 * this.baseStepsPerSecond * this.snapshot.speed
      const wholeSteps = Math.floor(due + 1e-8)
      this.partialStep = Math.max(0, due - wholeSteps)
      if (wholeSteps > 0) {
        const step = Math.min(this.snapshot.maxStep, this.snapshot.step + wholeSteps)
        if (step === this.snapshot.maxStep) {
          this.stopClock()
          this.publish('completed', step)
          return
        }
        this.publish('running', step)
      }
    }
    this.schedule()
  }
}
