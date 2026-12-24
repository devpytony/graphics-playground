import { useEffect, useRef, useState, type ReactNode } from 'react'

interface FractalStageProps {
  /** Rendered either inline or, without native fullscreen, inside a modal dialog. */
  children: ReactNode
  className?: string
}

export function FractalStage({ children, className }: FractalStageProps) {
  const stage = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [native, setNative] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const changed = () => setNative(document.fullscreenElement === stage.current)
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
      <div className={`fractal-stage${modifier}`} ref={stage}>
        {!expanded && children}
        <button
          className="button fullscreen-button"
          type="button"
          ref={trigger}
          aria-label={native ? 'Exit fullscreen' : 'Fullscreen artwork'}
          onClick={() => void toggleFullscreen()}
        >
          <span aria-hidden="true">{native ? '↙' : '⛶'}</span>
        </button>
        {error && <p className="fractal-stage-error" role="alert">{error}</p>}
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
        <div className={`fractal-stage fractal-fullscreen${modifier}`}>
          {expanded && children}
          <button type="button" className="button fullscreen-button" onClick={() => dialog.current?.close()}>
            Exit fullscreen
          </button>
        </div>
      </dialog>
    </>
  )
}
