import { useMemo, useRef, useState } from 'react'
import { encodeLineClippingShare, encodeLineDrawingShare, type RasterizationShareConfig, type SharePlaybackState } from '../sharing'

interface RasterShareToolsProps {
  config: RasterizationShareConfig
  state: SharePlaybackState
  error?: string
}

export function RasterShareTools({ config, state, error }: RasterShareToolsProps) {
  const input = useRef<HTMLInputElement>(null)
  const [feedback, setFeedback] = useState({ url: '', message: '' })
  const pausedStep = state.phase === 'paused' ? state.step : null
  const url = useMemo(() => {
    const playback = pausedStep === null ? undefined : { phase: 'paused' as const, step: pausedStep }
    const path = config.mode === 'rectangle' || config.mode === 'freeform'
      ? `/rasterization/line-clipping${encodeLineClippingShare(config, playback)}`
      : `/rasterization/line-drawing${encodeLineDrawingShare(config, playback)}`
    return new URL(path, window.location.origin).href
  }, [config, pausedStep])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback({ url, message: 'Share link copied.' })
    } catch {
      input.current?.focus()
      input.current?.select()
      setFeedback({ url, message: 'Clipboard unavailable. The link is selected for manual copying.' })
    }
  }

  return (
    <>
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <details className="disclosure share-tools">
        <summary>Share</summary>
        <div className="tool-fields">
          <label className="tool-field">
            Share URL
            <input ref={input} readOnly value={url} onFocus={event => event.currentTarget.select()} />
          </label>
          <button type="button" className="button" onClick={() => void copy()}>Copy share link</button>
          {feedback.url === url && <p className="tool-message" role="status">{feedback.message}</p>}
        </div>
      </details>
    </>
  )
}
