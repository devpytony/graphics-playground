import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { SoftwareRenderer } from '../engine/renderer'
import type { ThreeDPointer, ThreeDPointerHandler } from './ThreeDPreviewCanvas'
import './threeD.css'

/** Movement (CSS px) after which a press becomes a drag instead of a pick. */
export const DRAG_THRESHOLD = 4
/** Degrees per CSS pixel of canvas drag for cube rotations and observer orbits. */
export const DRAG_DEGREES_PER_PX = 0.5

/**
 * Accumulates drag deltas into whole-degree rotation steps (vertical drag turns X, horizontal drag turns Y) so the
 * shared integer rotation sliders and URLs stay in sync with the canvas.
 */
export function useRotationDrag(onRotate: (wholeX: number, wholeY: number) => void) {
  const carry = useRef({ x: 0, y: 0 })
  return {
    drag(dx: number, dy: number) {
      const current = carry.current
      current.x += dy * DRAG_DEGREES_PER_PX
      current.y += dx * DRAG_DEGREES_PER_PX
      const wholeX = Math.trunc(current.x)
      const wholeY = Math.trunc(current.y)
      if (!wholeX && !wholeY) return
      current.x -= wholeX
      current.y -= wholeY
      onRotate(wholeX, wholeY)
    },
    end() {
      carry.current = { x: 0, y: 0 }
    },
  }
}

export type RotationDrag = ReturnType<typeof useRotationDrag>

export interface PointerGestures {
  /** Called for each pointer move once the press became a drag (deltas in CSS pixels). */
  onDrag?: (dx: number, dy: number) => void
  onDragEnd?: () => void
  /** Called for a press released without dragging. */
  onPick?: (pointer: ThreeDPointer, renderer: SoftwareRenderer) => void
}

interface Press {
  id: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  dragging: boolean
}

/** Turns primary-pointer events into drag-to-orbit deltas and click/tap picks. */
export function usePointerGestures({ onDrag, onDragEnd, onPick }: PointerGestures): ThreeDPointerHandler {
  const press = useRef<Press | null>(null)
  return (event, pointer, renderer) => {
    if (!event.isPrimary) return
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      press.current = { id: event.pointerId, startX: pointer.x, startY: pointer.y, lastX: pointer.x, lastY: pointer.y, dragging: false }
      return
    }
    const current = press.current
    if (!current || current.id !== event.pointerId) return
    if (event.type === 'pointermove') {
      if (!current.dragging && Math.hypot(pointer.x - current.startX, pointer.y - current.startY) < DRAG_THRESHOLD) return
      current.dragging = true
      const dx = pointer.x - current.lastX
      const dy = pointer.y - current.lastY
      current.lastX = pointer.x
      current.lastY = pointer.y
      if (dx || dy) onDrag?.(dx, dy)
      return
    }
    press.current = null
    if (current.dragging) onDragEnd?.()
    else if (event.type === 'pointerup') onPick?.(pointer, renderer)
  }
}

interface ThreeDStageProps {
  children: ReactNode
  /** Short hint shown under the artwork, e.g. how to interact with the canvas. */
  caption?: ReactNode
  className?: string
}

export function ThreeDStage({ children, caption, className }: ThreeDStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [native, setNative] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function changed() {
      setNative(document.fullscreenElement === stage.current)
    }
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  async function toggleFullscreen() {
    setError('')
    if (native) {
      try {
        await document.exitFullscreen()
      } catch {
        setError('Could not exit fullscreen. Press Escape to leave fullscreen.')
      }
      return
    }
    if (stage.current?.requestFullscreen && document.fullscreenEnabled) {
      try {
        await stage.current.requestFullscreen()
        return
      } catch {
        // Browsers can deny native fullscreen even when they advertise support.
      }
    }
    if (dialog.current) {
      dialog.current.showModal()
      setExpanded(true)
    }
  }

  const modifier = className ? ` ${className}` : ''
  return (
    <>
      <div className={`artwork-stage three-d-stage${modifier}`} ref={stage}>
        {!expanded && children}
        {caption && <p className="three-d-caption">{caption}</p>}
        <button
          className="button fullscreen-button"
          type="button"
          ref={trigger}
          aria-label={native ? 'Exit fullscreen' : 'Fullscreen artwork'}
          onClick={() => void toggleFullscreen()}
        >
          <span aria-hidden="true">{native ? '↙' : '⛶'}</span>
        </button>
        {error && <p className="three-d-stage-error" role="alert">{error}</p>}
      </div>
      <dialog
        className="fullscreen-dialog"
        aria-label="Fullscreen artwork"
        ref={dialog}
        onClose={() => {
          setExpanded(false)
          trigger.current?.focus()
        }}
      >
        <div className={`artwork-stage fullscreen-artwork three-d-stage three-d-fullscreen${modifier}`}>
          {expanded && children}
          <button type="button" className="button fullscreen-button" onClick={() => dialog.current?.close()}>
            Exit fullscreen
          </button>
        </div>
      </dialog>
    </>
  )
}
