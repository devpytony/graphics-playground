import { useEffect, useRef, useState } from 'react'
import { CurveCanvas } from '../../../components/CurveCanvas'
import type { SampleRange } from '../../../core/rendering/strokes'
import type { SamplingPlan } from '../algorithms/sampling'
import type { CurveConfig } from '../config'

interface ArtworkViewportProps {
  config: CurveConfig
  plan: SamplingPlan
  range: SampleRange
  label: string
  showPoint: boolean
}

export function ArtworkViewport(props: ArtworkViewportProps) {
  const stage = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [nativeFullscreen, setNativeFullscreen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    function onFullscreenChange() {
      setNativeFullscreen(document.fullscreenElement === stage.current)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  async function toggleFullscreen() {
    if (nativeFullscreen) {
      await document.exitFullscreen()
      return
    }
    const artwork = stage.current
    if (artwork?.requestFullscreen && document.fullscreenEnabled) {
      try {
        await artwork.requestFullscreen()
        return
      } catch {
        // The in-page fullscreen view still works when native fullscreen is denied.
      }
    }
    setExpanded(true)
    dialog.current?.showModal()
  }

  return (
    <>
      <div className="artwork-stage workbench-artwork" ref={stage}>
        {!expanded && <CurveCanvas {...props} />}
        <button
          type="button"
          className="button fullscreen-button"
          aria-label={nativeFullscreen ? 'Exit fullscreen' : 'Fullscreen artwork'}
          onClick={() => void toggleFullscreen()}
        >
          <span aria-hidden="true">{nativeFullscreen ? '↙' : '⛶'}</span>
        </button>
      </div>
      <dialog
        className="fullscreen-dialog"
        aria-label="Fullscreen artwork"
        ref={dialog}
        onClose={() => setExpanded(false)}
      >
        <div className="artwork-stage fullscreen-artwork">
          {expanded && <CurveCanvas {...props} />}
          <button type="button" className="button fullscreen-button" onClick={() => dialog.current?.close()}>Exit fullscreen</button>
        </div>
      </dialog>
    </>
  )
}
