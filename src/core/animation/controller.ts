import type { SamplingPlan } from '../../modules/curves/algorithms/sampling'

export type AnimationPhase = 'idle' | 'running' | 'paused' | 'completed'

export interface AnimationSnapshot {
  phase: AnimationPhase
  range: { start: number; end: number }
  speed: number
}

interface AnimationClock {
  request(callback: (timestamp: number) => void): number
  cancel(id: number): void
}

const maxFrameElapsed = 100
const maxFrameSteps = 4096
const minSpeed = 0.25
const maxSpeed = 4

function retainedStart(plan: SamplingPlan, end: number) {
  const { maxRetainedOrbits, samplesPerRevolution } = plan
  const capacity = maxRetainedOrbits * samplesPerRevolution
  if (end <= capacity) return 0

  // Drop even blocks of old work so the range stays connected and the
  // renderer can keep its existing artwork between trims.
  const trimSteps = maxRetainedOrbits === 1
    ? Math.ceil(samplesPerRevolution / 4)
    : Math.max(1, Math.floor(maxRetainedOrbits / 4)) * samplesPerRevolution
  return Math.ceil((end - capacity) / trimSteps) * trimSteps
}

export class AnimationController {
  private readonly listeners = new Set<() => void>()
  private snapshot: AnimationSnapshot
  private frameId: number | null = null
  private lastTimestamp: number | null = null
  private partialStep = 0
  private hidden = false

  constructor(
    private readonly clock: AnimationClock,
    private plan: SamplingPlan,
    initial: 'idle' | 'complete' = 'idle',
  ) {
    const end = initial === 'complete' ? plan.totalSteps ?? plan.samplesPerRevolution : 0
    const phase = initial === 'idle' ? 'idle' : plan.totalSteps === null ? 'paused' : 'completed'
    this.snapshot = { phase, range: { start: 0, end }, speed: 1 }
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  readonly getSnapshot = () => this.snapshot

  configure(plan: SamplingPlan, behavior: 'play' | 'complete' | 'idle') {
    this.plan = plan
    if (behavior === 'play') {
      this.restart()
    } else if (behavior === 'complete') {
      this.stopClock()
      const { totalSteps, samplesPerRevolution } = plan
      this.publish(totalSteps === null ? 'paused' : 'completed', 0, totalSteps ?? samplesPerRevolution)
    } else {
      this.clear()
    }
  }

  play() {
    if (this.hidden) return
    if (this.snapshot.phase === 'completed') {
      this.restart()
      return
    }
    this.setPhase('running')
    this.schedule()
  }

  pause() {
    if (this.snapshot.phase !== 'running') return
    this.stopClock()
    this.setPhase('paused')
  }

  restart() {
    this.stopClock()
    this.publish(this.hidden ? 'paused' : 'running', 0, 0)
    this.schedule()
  }

  clear() {
    this.stopClock()
    this.publish('idle', 0, 0)
  }

  step() {
    if (this.snapshot.phase === 'completed') return
    this.stopClock()
    this.advance(1, 'paused')
  }

  seek(stepIndex: number) {
    const { totalSteps } = this.plan
    if (totalSteps === null || !Number.isFinite(stepIndex)) return

    const end = Math.min(totalSteps, Math.max(0, Math.round(stepIndex)))
    const phase = this.snapshot.phase === 'running' ? 'running' : 'paused'
    this.stopClock()
    this.publish(end === totalSteps ? 'completed' : phase, 0, end)
    this.schedule()
  }

  setSpeed(speed: number) {
    if (!Number.isFinite(speed)) return
    const { phase, range } = this.snapshot
    this.publish(phase, range.start, range.end, Math.min(maxSpeed, Math.max(minSpeed, speed)))
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden
    if (hidden) this.pause()
    else this.schedule()
  }

  dispose() {
    this.stopClock()
  }

  private setPhase(phase: AnimationPhase) {
    const { start, end } = this.snapshot.range
    this.publish(phase, start, end)
  }

  private publish(phase: AnimationPhase, start: number, end: number, speed = this.snapshot.speed) {
    const previous = this.snapshot
    const rangeChanged = start !== previous.range.start || end !== previous.range.end
    if (!rangeChanged && phase === previous.phase && speed === previous.speed) return

    this.snapshot = { phase, range: rangeChanged ? { start, end } : previous.range, speed }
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

    if (this.lastTimestamp !== null) {
      const elapsed = Math.min(maxFrameElapsed, Math.max(0, timestamp - this.lastTimestamp))
      const due = this.partialStep + (elapsed / 1000) * this.plan.samplesPerRevolution * this.snapshot.speed
      const wholeSteps = Math.floor(due + 1e-8)
      // When overloaded, slow the traversal instead of skipping points or
      // accumulating a backlog that could keep it busy after the stall.
      this.partialStep = Math.max(0, due - wholeSteps)
      this.lastTimestamp = Math.max(this.lastTimestamp, timestamp)
      if (wholeSteps) this.advance(Math.min(wholeSteps, maxFrameSteps), 'running')
    } else {
      this.lastTimestamp = timestamp
    }
    if (this.lastTimestamp !== null) this.schedule()
  }

  private advance(amount: number, phase: 'running' | 'paused') {
    const { totalSteps } = this.plan
    const end = Math.min(totalSteps ?? Number.MAX_SAFE_INTEGER, this.snapshot.range.end + amount)
    if (end === totalSteps) {
      this.stopClock()
      this.publish('completed', 0, end)
    } else {
      this.publish(phase, totalSteps === null ? retainedStart(this.plan, end) : 0, end)
    }
  }
}
