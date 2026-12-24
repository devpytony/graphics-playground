import { useEffect, useState } from 'react'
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
