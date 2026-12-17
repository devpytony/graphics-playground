import type { AnimationController } from '../../../core/animation/controller'
import type { SamplingPlan } from '../algorithms/sampling'

type AnimationState = ReturnType<AnimationController['getSnapshot']>

const phases = {
  idle: 'Ready',
  running: 'Generating',
  paused: 'Paused',
  completed: 'Complete',
}

interface CurveTransportProps {
  controller: AnimationController
  state: AnimationState
  plan: SamplingPlan
  onSpeedChange: (speed: number) => void
}

export function CurveTransport({ controller, state, plan, onSpeedChange }: CurveTransportProps) {
  const { phase, range, speed } = state
  const current = range.end / plan.samplesPerRevolution
  const finite = plan.totalSteps !== null
  const total = finite ? plan.totalSteps! / plan.samplesPerRevolution : null
  const progress = finite ? `${current.toFixed(2)} / ${total} revolutions` : `${current.toFixed(2)} revolutions`
  const retainedRevolutions = plan.maxRetainedSteps / plan.samplesPerRevolution
  const retainedTrail = retainedRevolutions < 1
    ? `${Number((retainedRevolutions * 100).toFixed(1))}% of one revolution’s worth of recent artwork`
    : `${Number(retainedRevolutions.toFixed(2))} recent ${retainedRevolutions === 1 ? 'revolution' : 'revolutions'}`

  return (
    <div className="transport">
      <div className="transport-status">
        <span className={`transport-phase phase-${phase}`} role="status">
          <span aria-hidden="true" className="status-dot" />{phases[phase]}
        </span>
        <output className="transport-progress" aria-live="off" aria-label="Revolution progress">{progress}</output>
      </div>
      {plan.totalSteps !== null && (
        <label className="timeline">
          <span>Timeline</span>
          <input
            type="range"
            min={0}
            max={plan.totalSteps}
            value={range.end}
            aria-valuetext={progress}
            onChange={event => controller.seek(event.currentTarget.valueAsNumber)}
          />
        </label>
      )}
      <div className="transport-actions">
        <div className="button-group">
          {phase === 'running'
            ? <button type="button" className="button button-primary" onClick={() => controller.pause()}>Pause</button>
            : <button type="button" className="button button-primary" onClick={() => controller.play()}>
              {phase === 'paused' && range.end > 0 ? 'Resume' : 'Play'}
            </button>}
          <button type="button" className="button" onClick={() => controller.restart()}>Restart</button>
          <button type="button" className="button" onClick={() => controller.clear()}>Clear</button>
          <button type="button" className="button" onClick={() => controller.step()} disabled={phase === 'completed'}>Step</button>
        </div>
        <label className="speed-select">
          <span>Speed</span>
          <select value={speed} onChange={event => onSpeedChange(Number(event.currentTarget.value))}>
            {[0.25, 0.5, 1, 2, 4].map(value => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
      </div>
      {!finite && <p className="retention-note">Infinite mode keeps up to {retainedTrail}.</p>}
    </div>
  )
}
