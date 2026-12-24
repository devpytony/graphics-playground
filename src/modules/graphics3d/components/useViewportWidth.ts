import { useSyncExternalStore } from 'react'

function subscribeResize(listener: () => void) {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

/** Layout viewport width in CSS pixels; Cube Wave picks its default density from it unless `grid=` is explicit. */
export function useViewportWidth(): number {
  return useSyncExternalStore(subscribeResize, () => window.innerWidth)
}
