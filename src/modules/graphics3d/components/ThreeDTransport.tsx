import { useEffect, useSyncExternalStore } from 'react'
import { STEP_SPEED_MULTIPLIERS, type StepPlaybackController } from '../../rasterization/playback/stepController'
import {
  ANIMATION_SPEEDS, TRANSPORT_STEP_SECONDS, timelineEnd, timelinePosition, timelineTime, type AnimationClockController,
} from '../playback/animationClock'
import { quantizeTime } from '../sharing'

/** Pauses on the nearest share-link time (`0.01 s`) so a copied link reproduces the frozen frame exactly. */
export function pauseAtShareableTime(controller: AnimationClockController) {
  controller.pause()
  controller.seek(quantizeTime(controller.getSnapshot().t))
}

/** Steps forward (or backward with `direction = -1`) and snaps to the nearest share-link time. */
export function stepShareableFrame(controller: AnimationClockController, direction: 1 | -1 = 1, stepSeconds = TRANSPORT_STEP_SECONDS) {
  controller.stepBy(direction * stepSeconds)
  controller.seek(quantizeTime(controller.getSnapshot().t))
}

function useVisibilityPause(controller: { setHidden(hidden: boolean): void; pause(): void }) {
  useEffect(() => {
    const visibility = () => controller.setHidden(document.hidden)
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      controller.pause()
    }
  }, [controller])
}

const stepPhases = { paused: 'Paused', running: 'Playing', completed: 'Complete' }

interface ClockTransportProps {
  kind: 'clock'
  controller: AnimationClockController
  /** Timeline length in seconds; longer scene times scrub within their current window. Omit to hide the timeline. */
  scrubMax?: number
  /** Seconds moved by `Prev` and `Next`. */
  stepSeconds?: number
}

interface StepTransportProps {
  kind: 'steps'
  controller: StepPlaybackController
  unit: string
  /** Optional short name of the current step, e.g. the pipeline stage. */
  describe?: (step: number) => string
}

export type ThreeDTransportProps = ClockTransportProps | StepTransportProps

function SpeedSelect({ speed, speeds, onChange }: { speed: number; speeds: readonly number[]; onChange: (speed: number) => void }) {
  return (
    <label className="speed-select">
      Speed
      <select value={speed} onChange={event => onChange(Number(event.currentTarget.value))}>
        {speeds.map(value => <option key={value} value={value}>{value}×</option>)}
      </select>
    </label>
  )
}

function ClockTransport({ controller, scrubMax, stepSeconds }: ClockTransportProps) {
  const { phase, t, speed } = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const running = phase === 'running'
  useVisibilityPause(controller)

  return (
    <div className="transport three-d-transport" role="group" aria-label="Playback">
      {scrubMax !== undefined && (
        <label className="timeline">
          Timeline
          <input
            type="range" min={0} max={timelineEnd(scrubMax)} step={0.01} value={timelinePosition(t, scrubMax)}
            aria-label="Timeline" aria-valuetext={`t = ${t.toFixed(2)} s`}
            onChange={event => {
              controller.pause()
              controller.seek(quantizeTime(timelineTime(controller.getSnapshot().t, scrubMax, event.currentTarget.valueAsNumber)))
            }}
          />
          <span aria-hidden="true">{timelinePosition(t, scrubMax).toFixed(2)} / {scrubMax} s</span>
        </label>
      )}
      <div className="transport-actions">
        <div className="button-group">
          <button type="button" className="button" aria-label="Restart" onClick={() => controller.restart()}>
            <span>Restart</span><span aria-hidden="true">↺</span>
          </button>
          <button type="button" className="button" aria-label="Previous Frame" disabled={t === 0} onClick={() => stepShareableFrame(controller, -1, stepSeconds)}>
            <span>Prev</span><span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => running ? pauseAtShareableTime(controller) : controller.play()}
          >
            {running ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="button" aria-label="Next Frame" onClick={() => stepShareableFrame(controller, 1, stepSeconds)}>
            <span>Next</span><span aria-hidden="true">›</span>
          </button>
        </div>
        <span className={`transport-phase phase-${phase}`} role="status">
          <span className="status-dot" aria-hidden="true" />{running ? 'Playing' : 'Paused'}
        </span>
        <span className="three-d-time">t = {t.toFixed(2)} s</span>
        <SpeedSelect speed={speed} speeds={ANIMATION_SPEEDS} onChange={value => controller.setSpeed(value)} />
      </div>
    </div>
  )
}

function StepsTransport({ controller, unit, describe }: StepTransportProps) {
  const { phase, step, maxStep, speed } = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const running = phase === 'running'
  const name = describe?.(step)
  const progress = `${unit} ${step} / ${maxStep}${name ? ` · ${name}` : ''}`
  useVisibilityPause(controller)

  return (
    <div className="transport three-d-transport" role="group" aria-label="Playback">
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
          <span className="status-dot" aria-hidden="true" />{stepPhases[phase]}
        </span>
        <SpeedSelect speed={speed} speeds={STEP_SPEED_MULTIPLIERS} onChange={value => controller.setSpeed(value)} />
      </div>
    </div>
  )
}

export function ThreeDTransport(props: ThreeDTransportProps) {
  return props.kind === 'clock' ? <ClockTransport {...props} /> : <StepsTransport {...props} />
}
