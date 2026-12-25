import { useEffect, useId, useRef, useState } from 'react'
import {
  downloadBlob, paintFractalPreview, renderFractalPng, validateFractalWallpaper, wallpaperFilename, wallpaperLimits,
  wallpaperSizes, type FractalFrame,
} from '../export/fractalWallpaper'
import '../../curves/components/exportTools.css'

export interface WallpaperTarget {
  id: 'mandelbrot' | 'julia'
  label: string
  frame: FractalFrame
}

type PresetSize = keyof typeof wallpaperSizes
type OutputSize = PresetSize | 'Custom'

const profileNames = Object.keys(wallpaperSizes) as PresetSize[]

interface FractalWallpaperStudioProps {
  /** Snapshot of the locked frames, taken when the dialog opens; the first one is selected. */
  getTargets: () => WallpaperTarget[]
  onOpen: () => void
}

const fieldNumber = (value: string) => value.trim() ? Number(value) : Number.NaN

export function FractalWallpaperStudio({ getTargets, onOpen }: FractalWallpaperStudioProps) {
  const titleId = useId()
  const targetId = useId()
  const sizeId = useId()
  const widthId = useId()
  const heightId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const exportJob = useRef<AbortController | null>(null)
  const [targets, setTargets] = useState<WallpaperTarget[]>([])
  const [targetIndex, setTargetIndex] = useState(0)
  const [size, setSize] = useState<OutputSize>('Desktop')
  const [width, setWidth] = useState(String(wallpaperSizes.Desktop.width))
  const [height, setHeight] = useState(String(wallpaperSizes.Desktop.height))
  const [previewState, setPreviewState] = useState<'idle' | 'rendering' | 'ready' | 'failed'>('idle')
  const [progress, setProgress] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null)

  const target = targets[targetIndex]
  const dimensions = size === 'Custom' ? { width: fieldNumber(width), height: fieldNumber(height) } : wallpaperSizes[size]
  const validationError = validateFractalWallpaper(dimensions)
  const exporting = progress !== null
  const outputWidth = dimensions.width
  const outputHeight = dimensions.height

  useEffect(() => () => exportJob.current?.abort(), [])

  useEffect(() => {
    if (!target || validationError) return
    const controller = new AbortController()
    const canvas = preview.current
    if (!canvas) return
    setPreviewState('rendering')
    paintFractalPreview(canvas, target.frame, { width: outputWidth, height: outputHeight }, { signal: controller.signal })
      .then(() => setPreviewState('ready'))
      .catch(() => {
        if (!controller.signal.aborted) setPreviewState('failed')
      })
    return () => controller.abort()
  }, [target, outputWidth, outputHeight, validationError])

  function open() {
    if (!dialog.current || dialog.current.open) return
    onOpen()
    setTargets(getTargets())
    setTargetIndex(0)
    setFeedback(null)
    setPreviewState('idle')
    dialog.current.showModal()
  }

  function close() {
    exportJob.current?.abort()
    setTargets([])
    if (dialog.current?.open) dialog.current.close()
  }

  async function download() {
    if (!target || validationError || exportJob.current) return
    const controller = new AbortController()
    exportJob.current = controller
    setProgress(0)
    setFeedback(null)
    try {
      const blob = await renderFractalPng(target.frame, dimensions, { signal: controller.signal, onProgress: setProgress })
      downloadBlob(blob, wallpaperFilename(target.frame))
      setFeedback({ error: false, message: 'PNG download started.' })
    } catch (error) {
      if (controller.signal.aborted) setFeedback({ error: false, message: 'Export canceled.' })
      else setFeedback({ error: true, message: error instanceof Error ? error.message : 'The PNG could not be generated.' })
    } finally {
      exportJob.current = null
      setProgress(null)
    }
  }

  return (
    <>
      <button type="button" className="button studio-trigger" aria-haspopup="dialog" onClick={open}>Wallpaper Studio</button>
      <dialog
        ref={dialog} className="studio-dialog" aria-labelledby={titleId}
        onCancel={event => {
          event.preventDefault()
          close()
        }}
      >
        <div className="studio-header">
          <h2 id={titleId}>Wallpaper Studio</h2>
          <button type="button" className="button" onClick={close}>Close</button>
        </div>
        {target && (
          <div className="studio-grid">
            <figure className="studio-preview">
              <div className="studio-preview-frame">
                <canvas ref={preview} role="img" aria-label="Wallpaper preview" data-preview={previewState} hidden={Boolean(validationError)} />
                {validationError && <p>Enter valid output settings to preview.</p>}
                {!validationError && previewState === 'rendering' && <p role="status">Rendering preview…</p>}
                {!validationError && previewState === 'failed' && <p role="status">The wallpaper preview is unavailable.</p>}
              </div>
              {!validationError && <figcaption>Preview · {dimensions.width} × {dimensions.height} px</figcaption>}
            </figure>
            <div className="studio-options">
              <fieldset className="studio-fields" disabled={exporting}>
                {targets.length > 1 && (
                  <div className="studio-field">
                    <label htmlFor={targetId}>Target view</label>
                    <select id={targetId} value={targetIndex} onChange={event => setTargetIndex(Number(event.currentTarget.value))}>
                      {targets.map((item, index) => <option key={item.id} value={index}>{item.label}</option>)}
                    </select>
                  </div>
                )}
                <div className="studio-field">
                  <label htmlFor={sizeId}>Output size</label>
                  <select id={sizeId} value={size} onChange={event => setSize(event.currentTarget.value as OutputSize)}>
                    {profileNames.map(profile => (
                      <option key={profile} value={profile}>{profile} ({wallpaperSizes[profile].width} × {wallpaperSizes[profile].height})</option>
                    ))}
                    <option value="Custom">Custom</option>
                  </select>
                </div>
                {size === 'Custom' && (
                  <div className="studio-fields-pair">
                    <div className="studio-field">
                      <label htmlFor={widthId}>Width</label>
                      <input id={widthId} type="number" inputMode="numeric" min={1} max={wallpaperLimits.maxDimension} value={width} onChange={event => setWidth(event.currentTarget.value)} />
                    </div>
                    <div className="studio-field">
                      <label htmlFor={heightId}>Height</label>
                      <input id={heightId} type="number" inputMode="numeric" min={1} max={wallpaperLimits.maxDimension} value={height} onChange={event => setHeight(event.currentTarget.value)} />
                    </div>
                  </div>
                )}
                <p className="studio-note">
                  Up to {wallpaperLimits.maxDimension.toLocaleString('en-US')} px per side and {wallpaperLimits.maxPixels.toLocaleString('en-US')} pixels total.
                </p>
              </fieldset>
              {validationError && <p className="studio-error" role="alert">{validationError}</p>}
              <div className="studio-actions">
                <button type="button" className="button button-primary" disabled={Boolean(validationError) || exporting} onClick={() => void download()}>Download PNG</button>
                {exporting && <button type="button" className="button" onClick={() => exportJob.current?.abort()}>Cancel</button>}
              </div>
              {exporting && (
                <div className="studio-progress">
                  <progress aria-label="Export progress" max={1} value={progress} />
                  <p className="studio-note" role="status">Rendering PNG… {Math.round(progress * 100)}%</p>
                </div>
              )}
              {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'studio-error' : 'studio-note'}>{feedback.message}</p>}
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
