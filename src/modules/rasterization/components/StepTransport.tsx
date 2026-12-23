import { useEffect, useSyncExternalStore } from 'react'
import { STEP_SPEED_MULTIPLIERS, type StepPlaybackController } from '../playback/stepController'

interface StepTransportProps {
  controller: StepPlaybackController
  unit?: 'Step' | 'Segment'
}

const phases = { paused: 'Paused', running: 'Playing', completed: 'Complete' }

export function StepTransport({ controller, unit = 'Step' }: StepTransportProps) {
  const { phase, step, maxStep, speed } = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const progress = `${unit} ${step} / ${maxStep}`
  const running = phase === 'running'

  useEffect(() => {
    const visibility = () => controller.setHidden(document.hidden)
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      controller.pause()
    }
  }, [controller])

  return (
    <div className="transport raster-transport" role="group" aria-label="Playback">
      <label className="timeline">
        Timeline
        <input
          type="range" min={0} max={maxStep} value={step} disabled={!maxStep}
          aria-label="Timeline" aria-valuetext={progress}
          onChange={event => controller.seek(event.currentTarget.valueAsNumber)}
        />
        <span aria-hidden="true">{progress}</span>
      </label>
      <div className="transport-actions">
        <div className="button-group">
          <button type="button" className="button" aria-label="Restart" onClick={() => controller.restart()}>
            <span>Restart</span><span aria-hidden="true">↺</span>
          </button>
          <button type="button" className="button" aria-label="Previous Step" disabled={!step} onClick={() => controller.prev()}>
            <span>Prev</span><span aria-hidden="true">‹</span>
          </button>
          <button
            type="button" className="button button-primary" disabled={!maxStep}
            onClick={() => running ? controller.pause() : controller.play()}
          >
            {running ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="button" aria-label="Next Step" disabled={step === maxStep} onClick={() => controller.next()}>
            <span>Next</span><span aria-hidden="true">›</span>
          </button>
          <button type="button" className="button" aria-label="Finish" onClick={() => controller.finish()}>
            <span>Finish</span><span aria-hidden="true">⏭</span>
          </button>
        </div>
        <span className={`transport-phase phase-${phase}`} role="status">
          <span className="status-dot" aria-hidden="true" />{phases[phase]}
        </span>
        <label className="speed-select">
          Speed
          <select value={speed} onChange={event => controller.setSpeed(Number(event.currentTarget.value))}>
            {STEP_SPEED_MULTIPLIERS.map(value => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
      </div>
    </div>
  )
}
