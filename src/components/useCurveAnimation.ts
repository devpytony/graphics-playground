import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { AnimationController } from '../core/animation/controller'
import type { SamplingPlan } from '../modules/curves/algorithms/sampling'

const browserClock = {
  request: (callback: FrameRequestCallback) => window.requestAnimationFrame(callback),
  cancel: (id: number) => window.cancelAnimationFrame(id),
}

const motionQuery = '(prefers-reduced-motion: reduce)'

function watchMotion(listener: () => void) {
  const query = window.matchMedia(motionQuery)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

export function useReducedMotion() {
  return useSyncExternalStore(watchMotion, () => window.matchMedia(motionQuery).matches, () => false)
}

export function useCurveAnimation(plan: SamplingPlan, autoplay = true) {
  const reducedMotion = useReducedMotion()
  const speed = useRef(1)
  const controller = useMemo(() => new AnimationController(browserClock, plan), [plan])
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)

  useLayoutEffect(() => {
    function onVisibilityChange() {
      controller.setHidden(document.hidden)
    }
    controller.setSpeed(speed.current)
    onVisibilityChange()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      controller.dispose()
    }
  }, [controller])

  useLayoutEffect(() => {
    controller.configure(plan, reducedMotion ? 'complete' : autoplay ? 'play' : 'idle')
  }, [controller, plan, reducedMotion, autoplay])

  function changeSpeed(value: number) {
    controller.setSpeed(value)
    speed.current = controller.getSnapshot().speed
  }

  return { controller, state, changeSpeed, reducedMotion }
}
