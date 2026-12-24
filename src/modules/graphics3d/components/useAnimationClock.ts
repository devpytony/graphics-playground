import { useEffect, useState, useSyncExternalStore } from 'react'
import { AnimationClockController, type AnimationClockOptions } from '../playback/animationClock'

/**
 * One continuous clock per page instance. It is created paused and started from an effect, so StrictMode's simulated
 * unmount (which pauses it) and remount (which plays it again) leave the intended playback state.
 */
export function useAnimationClock(options: AnimationClockOptions): AnimationClockController {
  const [clock] = useState(() => {
    const controller = AnimationClockController.withBrowserClock({ ...options, playing: false })
    return { controller, autoplay: options.playing ?? true }
  })

  useEffect(() => {
    if (clock.autoplay) clock.controller.play()
    return () => clock.controller.pause()
  }, [clock])

  return clock.controller
}

/** Clock time for React readouts: tenths of a second while running (to limit re-renders), exact while paused. */
export function useClockReadout(clock: AnimationClockController) {
  const running = useSyncExternalStore(clock.subscribe, () => clock.getSnapshot().phase === 'running')
  const t = useSyncExternalStore(clock.subscribe, () => {
    const snapshot = clock.getSnapshot()
    return snapshot.phase === 'running' ? Math.round(snapshot.t * 10) / 10 : snapshot.t
  })
  return { running, t }
}
