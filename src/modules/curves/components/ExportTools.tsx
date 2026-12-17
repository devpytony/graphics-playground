import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  downloadBlob,
  exportPng,
  exportSvg,
  paintWallpaperPreview,
  validateWallpaper,
  wallpaperLimits,
  wallpaperSizes,
  type ArtworkExport,
} from '../../../core/export/wallpaper'
import type { SampleRange } from '../../../core/rendering/strokes'
import type { SamplingPlan } from '../algorithms/sampling'
import type { CurveConfig } from '../config'
import { MAX_CONFIG_FILE_BYTES, parseConfig, serializeConfig } from '../sharing'
import './exportTools.css'

interface ExportToolsProps {
  config: CurveConfig
  plan: SamplingPlan
  getRange: () => SampleRange
  onOpen: () => void
  onImport: (config: CurveConfig) => void
}

interface NumberFieldProps {
  label: string
  min: number
  max: number
  step: number
  value: string
  onChange: (value: string) => void
  unit?: string
}

type PresetSize = keyof typeof wallpaperSizes
type OutputSize = PresetSize | 'Custom'
type ArtworkSource = 'current' | 'completed'
type ExportFormat = 'png' | 'svg'
type Operation = ExportFormat | 'import'
type Capture = Pick<ArtworkExport, 'config' | 'plan' | 'range'>
type Feedback = { kind: 'error' | 'status'; message: string }

const profileNames = Object.keys(wallpaperSizes) as PresetSize[]
const positionLimit = wallpaperLimits.maxPosition * 100

function NumberField({ label, min, max, step, value, onChange, unit }: NumberFieldProps) {
  const id = useId()
  return (
    <div className="studio-field">
      <label htmlFor={id}>{label}</label>
      <div className="studio-number">
        <input
          id={id}
          type="number"
          inputMode={step < 1 ? 'decimal' : 'numeric'}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={event => onChange(event.currentTarget.value)}
        />
        {unit && <span aria-hidden="true">{unit}</span>}
      </div>
    </div>
  )
}

function fieldNumber(value: string) {
  return value.trim() ? Number(value) : Number.NaN
}

function dimensionsLabel(width: number, height: number) {
  return `${width} × ${height}`
}

function WallpaperPreview({ artwork, validationError }: {
  artwork: ArtworkExport | null
  validationError: string | null
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [previewError, setPreviewError] = useState('')
  const options = artwork?.options

  useEffect(() => {
    if (!artwork || validationError) return
    const frame = requestAnimationFrame(() => {
      if (!canvas.current) return
      try {
        paintWallpaperPreview(canvas.current, artwork)
        setPreviewError('')
      } catch {
        setPreviewError('The wallpaper preview is unavailable.')
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [artwork, validationError])

  return (
    <figure className="studio-preview">
      <div className="studio-preview-frame">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Wallpaper preview"
          hidden={!artwork || Boolean(validationError || previewError)}
        />
        {validationError && <p>Enter valid output settings to preview.</p>}
        {!validationError && previewError && <p role="status">{previewError}</p>}
      </div>
      {options && !validationError && <figcaption>Preview · {dimensionsLabel(options.width, options.height)} px</figcaption>}
    </figure>
  )
}

export const ExportTools = memo(function ExportTools({ config, plan, getRange, onOpen, onImport }: ExportToolsProps) {
  const titleId = useId()
  const dialogId = useId()
  const sizeId = useId()
  const sourceId = useId()
  const backgroundId = useId()
  const importId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef<AbortController | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const [source, setSource] = useState<ArtworkSource>('current')
  const [size, setSize] = useState<OutputSize>('Desktop')
  const [width, setWidth] = useState(String(wallpaperSizes.Desktop.width))
  const [height, setHeight] = useState(String(wallpaperSizes.Desktop.height))
  const [background, setBackground] = useState(config.appearance.background)
  const [scale, setScale] = useState('1')
  const [horizontal, setHorizontal] = useState('0')
  const [vertical, setVertical] = useState('0')
  const [operation, setOperation] = useState<Operation | null>(null)
  const [canceling, setCanceling] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  const artwork = useMemo<ArtworkExport | null>(() => {
    if (!capture) return null
    const dimensions = size === 'Custom'
      ? { width: fieldNumber(width), height: fieldNumber(height) }
      : wallpaperSizes[size]
    const total = capture.plan.totalSteps
    return {
      ...capture,
      range: source === 'completed' && total !== null ? { start: 0, end: total } : capture.range,
      options: {
        ...dimensions,
        background,
        scale: fieldNumber(scale),
        x: fieldNumber(horizontal) / 100,
        y: fieldNumber(vertical) / 100,
      },
    }
  }, [capture, size, width, height, source, background, scale, horizontal, vertical])

  const validationError = artwork ? validateWallpaper(artwork.options) : null
  const finite = capture !== null && capture.plan.totalSteps !== null
  const displayedRevolutions = artwork
    ? ((artwork.range.end - artwork.range.start) / artwork.plan.samplesPerRevolution)
      .toLocaleString('en-US', { maximumFractionDigits: 2 })
    : '0'
  const revolutionsLabel = displayedRevolutions === '1' ? '1 revolution' : `${displayedRevolutions} revolutions`
  const backgroundPicker = /^#[\da-f]{6}$/i.test(background) ? background : config.appearance.background

  useEffect(() => () => active.current?.abort(), [])

  function openStudio() {
    if (!dialog.current || dialog.current.open) return
    setCapture({ config, plan, range: { ...getRange() } })
    setSource('current')
    setBackground(config.appearance.background)
    setFeedback(null)
    onOpen()
    dialog.current.showModal()
  }

  function dismissStudio() {
    setCapture(null)
    setFeedback(null)
    if (dialog.current?.open) dialog.current.close()
  }

  function requestAbort() {
    if (!active.current || active.current.signal.aborted) return
    active.current.abort()
    setCanceling(true)
  }

  function closeStudio() {
    requestAbort()
    dismissStudio()
  }

  function finishOperation(controller: AbortController) {
    if (active.current !== controller) return
    active.current = null
    setOperation(null)
    setCanceling(false)
  }

  async function downloadArtwork(format: ExportFormat) {
    if (!artwork || validationError || active.current) return
    const controller = new AbortController()
    active.current = controller
    setOperation(format)
    setFeedback(null)
    const label = format.toUpperCase()

    try {
      const render = format === 'png' ? exportPng : exportSvg
      const blob = await render(artwork, controller.signal)
      if (controller.signal.aborted) return
      const { width, height } = artwork.options
      downloadBlob(blob, `${artwork.config.kind}-${width}x${height}.${format}`)
      setFeedback({ kind: 'status', message: `${label} download started.` })
    } catch (error) {
      if (!controller.signal.aborted) {
        setFeedback({ kind: 'error', message: error instanceof Error ? error.message : `The ${label} could not be generated.` })
      }
    } finally {
      if (controller.signal.aborted && dialog.current?.open) {
        setFeedback({ kind: 'status', message: 'Export canceled.' })
      }
      finishOperation(controller)
    }
  }

  function downloadConfiguration() {
    if (!capture || active.current) return
    try {
      const json = new Blob([serializeConfig(capture.config)], { type: 'application/json' })
      downloadBlob(json, `${capture.config.kind}-configuration.json`)
      setFeedback({ kind: 'status', message: 'JSON download started.' })
    } catch {
      setFeedback({ kind: 'error', message: 'The configuration could not be downloaded.' })
    }
  }

  async function importConfiguration(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file || active.current) return
    if (file.size > MAX_CONFIG_FILE_BYTES) {
      setFeedback({ kind: 'error', message: 'The configuration exceeds the 16 KiB size limit.' })
      return
    }

    const controller = new AbortController()
    active.current = controller
    setOperation('import')
    setFeedback(null)

    try {
      const text = await file.text()
      if (controller.signal.aborted) return
      const validation = parseConfig(text)
      if (!validation.ok) {
        setFeedback({ kind: 'error', message: validation.error })
        return
      }
      dismissStudio()
      onImport(validation.value)
    } catch {
      if (!controller.signal.aborted) setFeedback({ kind: 'error', message: 'The configuration file could not be read.' })
    } finally {
      finishOperation(controller)
    }
  }

  return (
    <>
      <button type="button" className="button button-primary studio-trigger" aria-haspopup="dialog" aria-controls={dialogId} onClick={openStudio}>
        Export artwork
      </button>
      <dialog ref={dialog} id={dialogId} className="studio-dialog" aria-labelledby={titleId} onCancel={event => {
        event.preventDefault()
        closeStudio()
      }}>
        <div className="studio-header">
          <h2 id={titleId}>Wallpaper Studio</h2>
          <button type="button" className="button" onClick={closeStudio}>Close</button>
        </div>
        {capture && <div className="studio-grid">
          <WallpaperPreview artwork={artwork} validationError={validationError} />
          <div className="studio-options">
            <fieldset className="studio-fields" disabled={operation !== null}>
              <div className="studio-field">
                <label htmlFor={sizeId}>Output size</label>
                <select id={sizeId} value={size} onChange={event => setSize(event.currentTarget.value as OutputSize)}>
                  {profileNames.map(profile => {
                    const dimensions = wallpaperSizes[profile]
                    return <option key={profile} value={profile}>{profile} ({dimensionsLabel(dimensions.width, dimensions.height)})</option>
                  })}
                  <option value="Custom">Custom</option>
                </select>
              </div>
              {size === 'Custom' && (
                <div className="studio-fields-pair">
                  <NumberField label="Width" min={1} max={wallpaperLimits.maxDimension} step={1} value={width} onChange={setWidth} unit="px" />
                  <NumberField label="Height" min={1} max={wallpaperLimits.maxDimension} step={1} value={height} onChange={setHeight} unit="px" />
                </div>
              )}
              <p className="studio-note">
                Up to {wallpaperLimits.maxDimension.toLocaleString('en-US')} px per side and {wallpaperLimits.maxPixels.toLocaleString('en-US')} pixels total.
              </p>
              {finite && (
                <div className="studio-field">
                  <label htmlFor={sourceId}>Artwork source</label>
                  <select id={sourceId} value={source} onChange={event => setSource(event.currentTarget.value as ArtworkSource)}>
                    <option value="current">Current artwork</option>
                    <option value="completed">Completed trajectory</option>
                  </select>
                </div>
              )}
              {artwork && (
                <p className="studio-note">
                  {finite
                    ? `${source === 'completed' ? 'Completed trajectory' : 'Current artwork'} · ${revolutionsLabel}`
                    : `Infinite export includes the retained trail · ${revolutionsLabel}`}
                </p>
              )}
              <div className="studio-field">
                <label htmlFor={backgroundId}>Background color</label>
                <div className="studio-color">
                  <input type="color" aria-label="Background color picker" value={backgroundPicker} onChange={event => setBackground(event.currentTarget.value)} />
                  <input type="text" id={backgroundId} value={background} maxLength={7} spellCheck={false} autoCapitalize="off" onChange={event => setBackground(event.currentTarget.value)} />
                </div>
              </div>
              <NumberField label="Scale" min={wallpaperLimits.minScale} max={wallpaperLimits.maxScale} step={0.05} value={scale} onChange={setScale} unit="×" />
              <div className="studio-fields-pair">
                <NumberField label="Horizontal position" min={-positionLimit} max={positionLimit} step={1} value={horizontal} onChange={setHorizontal} unit="%" />
                <NumberField label="Vertical position" min={-positionLimit} max={positionLimit} step={1} value={vertical} onChange={setVertical} unit="%" />
              </div>
            </fieldset>
            {capture.config.appearance.glow && <p className="studio-note">SVG omits glow. PNG and the preview include it.</p>}
            {validationError && <p className="studio-error" role="alert">{validationError}</p>}
            <div className="studio-actions">
              <button type="button" className="button button-primary" disabled={!artwork || Boolean(validationError) || operation !== null} onClick={() => void downloadArtwork('png')}>Download PNG</button>
              <button type="button" className="button" disabled={!artwork || Boolean(validationError) || operation !== null} onClick={() => void downloadArtwork('svg')}>Download SVG</button>
              <button type="button" className="button" disabled={!capture || operation !== null} onClick={downloadConfiguration}>Download JSON</button>
              {(operation === 'png' || operation === 'svg') && <button type="button" className="button" disabled={canceling} onClick={requestAbort}>Cancel export</button>}
            </div>
            <div className="studio-field studio-import">
              <label htmlFor={importId}>Import configuration</label>
              <input type="file" id={importId} accept=".json,application/json" disabled={operation !== null} onChange={event => void importConfiguration(event)} />
            </div>
            {operation && (
              <p className="studio-note" role="status">
                {canceling ? 'Canceling…' : operation === 'import' ? 'Reading configuration…' : `Preparing ${operation.toUpperCase()}…`}
              </p>
            )}
            {feedback && <p role={feedback.kind === 'error' ? 'alert' : 'status'} className={feedback.kind === 'error' ? 'studio-error' : 'studio-note'}>{feedback.message}</p>}
          </div>
        </div>}
      </dialog>
    </>
  )
})
