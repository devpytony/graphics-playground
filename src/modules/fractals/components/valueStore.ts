/** A tiny observable number, for animating canvases without re-rendering React on every frame. */
export interface ValueStore {
  get(): number
  set(value: number): void
  subscribe(listener: () => void): () => void
}

export function createValueStore(initial: number): ValueStore {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next) {
      if (next === value) return
      value = next
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
