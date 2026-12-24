import { useRef, useState } from 'react'

interface ThreeDShareToolsProps {
  /** Canonical path and query, e.g. `/3d/transforms?rx=40`. */
  href: string
}

export function ThreeDShareTools({ href }: ThreeDShareToolsProps) {
  const input = useRef<HTMLInputElement>(null)
  const [feedback, setFeedback] = useState({ url: '', message: '' })
  const url = new URL(href, window.location.origin).href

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
  )
}
