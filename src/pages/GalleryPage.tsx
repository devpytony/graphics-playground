import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CurveCanvas } from '../components/CurveCanvas'
import { createSamplingPlan } from '../modules/curves/algorithms/sampling'
import type { CurveConfig } from '../modules/curves/config'
import { curatedPresets, type CuratedPreset } from '../modules/curves/presets'
import { readSavedPresets, removeSavedPreset, SAVED_PRESET_KEY_PREFIX } from '../modules/curves/savedPresets'
import { curveUrl } from '../modules/curves/sharing'
import '../styles/gallery.css'

function CompletedCurve({ config, name }: { config: CurveConfig; name: string }) {
  const thumbnail = useMemo(() => ({
    ...config,
    appearance: { ...config.appearance, grid: false, geometry: false },
  }), [config])
  const plan = useMemo(() => createSamplingPlan(thumbnail), [thumbnail])
  const range = useMemo(() => ({
    start: 0,
    end: plan.totalSteps ?? Math.min(plan.samplesPerRevolution, plan.maxRetainedSteps),
  }), [plan])

  return <CurveCanvas config={thumbnail} plan={plan} range={range} label={`${name} artwork`} showPoint={false} />
}

function PresetThumbnail({ config, name }: { config: CurveConfig; name: string }) {
  const stage = useRef<HTMLDivElement>(null)
  const [nearViewport, setNearViewport] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (!stage.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      setNearViewport(entry.isIntersecting)
    }, { rootMargin: '150px' })
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="gallery-thumbnail" style={{ backgroundColor: config.appearance.background }} ref={stage}>
      {nearViewport && <CompletedCurve config={config} name={name} />}
    </div>
  )
}

function PresetCard({ preset, onRemove }: { preset: CuratedPreset; onRemove?: () => void }) {
  const title = useId()
  return (
    <li className="gallery-card">
      <Link to={curveUrl(preset.config)} className="gallery-card-link" aria-labelledby={title}>
        <PresetThumbnail config={preset.config} name={preset.name} />
        <div className="gallery-card-caption">
          <div>
            <h3 id={title}>{preset.name}</h3>
            <p>{preset.config.kind === 'epicycloid' ? 'Epicycloid' : 'Epitrochoid'}</p>
          </div>
          <span aria-hidden="true">→</span>
        </div>
      </Link>
      {onRemove && (
        <button type="button" className="button gallery-remove" onClick={onRemove} aria-label={`Remove ${preset.name}`}>
          Remove
        </button>
      )}
    </li>
  )
}

export function GalleryPage() {
  const [saved, setSaved] = useState(readSavedPresets)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>()
  const savedHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(SAVED_PRESET_KEY_PREFIX)) {
        setSaved(readSavedPresets())
      }
    }

    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  function removePreset({ id, name }: CuratedPreset) {
    const result = removeSavedPreset(id)
    if (!result.ok) {
      setFeedback({ message: result.error, error: true })
      return
    }
    setSaved(readSavedPresets())
    setFeedback({ message: `Removed ${name}.`, error: false })
    savedHeading.current?.focus({ preventScroll: true })
  }

  return (
    <section className="panel page-panel gallery-page">
      <div className="gallery-heading">
        <div>
          <h1>Gallery</h1>
          <p className="muted">Open a preset to see it take shape.</p>
        </div>
        <a href="#saved-presets" className="button">Your presets <span aria-hidden="true">↓</span></a>
      </div>

      <section className="gallery-section" aria-labelledby="curated-presets">
        <h2 id="curated-presets">Curated presets</h2>
        <ul className="gallery-grid">
          {curatedPresets.map(preset => <PresetCard key={preset.id} preset={preset} />)}
        </ul>
      </section>

      <section className="gallery-section gallery-saved" aria-labelledby="saved-presets">
        <h2 id="saved-presets" ref={savedHeading} tabIndex={-1}>Saved presets</h2>
        {saved.error && <p className="gallery-feedback" role="alert">{saved.error}</p>}
        {feedback && (
          <p className="gallery-feedback" role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>
        )}
        {saved.presets.length > 0 ? (
          <ul className="gallery-grid">
            {saved.presets.map(preset => (
              <PresetCard key={preset.id} preset={preset} onRemove={() => removePreset(preset)} />
            ))}
          </ul>
        ) : !saved.error && (
          <p className="muted">Save a preset from an experiment to find it here in this browser.</p>
        )}
      </section>
    </section>
  )
}
