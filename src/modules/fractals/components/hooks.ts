import { useEffect, useRef, useSyncExternalStore } from 'react'

function subscribeVisibility(listener: () => void) {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

export function useDocumentVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, () => !document.hidden, () => true)
}

/** Calls `onFrame` with the elapsed seconds (capped) on every animation frame while `active`. */
export function useAnimationLoop(active: boolean, onFrame: (seconds: number) => void) {
  const callback = useRef(onFrame)
  useEffect(() => {
    callback.current = onFrame
  }, [onFrame])

  useEffect(() => {
    if (!active) return
    let last: number | null = null
    let frame = requestAnimationFrame(function tick(timestamp) {
      if (last !== null) callback.current(Math.min(0.1, Math.max(0, (timestamp - last) / 1000)))
      last = timestamp
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [active])
}
