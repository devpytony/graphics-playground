import { useRef, useState, useSyncExternalStore } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LineDrawingControls } from '../modules/rasterization/components/LineDrawingControls'
import { RasterMathInsight } from '../modules/rasterization/components/RasterMathInsight'
import type { RasterCanvasProps } from '../modules/rasterization/components/RasterPreviewCanvas'
import { RasterShareTools } from '../modules/rasterization/components/RasterShareTools'
import { RasterStage } from '../modules/rasterization/components/RasterStage'
import { StepInspector } from '../modules/rasterization/components/StepInspector'
import { StepTransport } from '../modules/rasterization/components/StepTransport'
import { BASE_STEPS_PER_SECOND, StepPlaybackController } from '../modules/rasterization/playback/stepController'
import { multiLinePresets } from '../modules/rasterization/presets'
import { createRasterScene } from '../modules/rasterization/rendering/scene'
import {
  defaultLineDrawingShareConfig, parseLineDrawingShare, type LineDrawingShareConfig,
} from '../modules/rasterization/sharing'

function drawing(config: LineDrawingShareConfig, initialStep?: number, speed = 1) {
  const scene = createRasterScene(config)
  const rate = config.mode === 'line' ? BASE_STEPS_PER_SECOND.singleLine : BASE_STEPS_PER_SECOND.multiLineArt
  const controller = StepPlaybackController.withBrowserClock(scene.maxStep, rate, initialStep)
  controller.setSpeed(speed)
  return { config, scene, controller }
}

interface DrawingWorkbench extends ReturnType<typeof drawing> {
  other: LineDrawingShareConfig
  error: string
}

function initialDrawing(search: string): DrawingWorkbench {
  const shared = parseLineDrawingShare(search)
  const config = shared.ok ? shared.value : defaultLineDrawingShareConfig()
  return {
    ...drawing(config, shared.ok ? shared.step ?? undefined : undefined),
    other: config.mode === 'line'
      ? { ...multiLinePresets[0], gridLines: true, coords: true }
      : defaultLineDrawingShareConfig(),
    error: shared.ok ? '' : shared.error,
  }
}

export function LineDrawingPage() {
  const { search } = useLocation()
  const [workbench, setWorkbench] = useState(() => initialDrawing(search))
  const { config, scene, controller, other, error } = workbench
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const drag = useRef<{ id: number; endpoint: 'a' | 'b' } | null>(null)
  const single = config.mode === 'line'

  function changeGeometry(next: LineDrawingShareConfig) {
    const switching = single !== (next.mode === 'line')
    setWorkbench({
      ...drawing(next, undefined, state.speed),
      other: switching ? config : other,
      error: '',
    })
  }

  function changeAppearance(next: LineDrawingShareConfig) {
    setWorkbench({ ...workbench, config: next, scene: createRasterScene(next), error: '' })
  }

  const onPointer: RasterCanvasProps['onPointer'] = (event, pointer, view) => {
    if (config.mode !== 'line' || !event.isPrimary) return
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return
      const hit = view.hitHandle(pointer, [config.a, config.b])
      if (hit === null) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { id: event.pointerId, endpoint: hit === 0 ? 'a' : 'b' }
      return
    }
    if (drag.current?.id !== event.pointerId) return
    const { endpoint } = drag.current
    if (event.type !== 'pointermove') {
      drag.current = null
      return
    }
    const cell = view.snap(pointer)
    if (cell.x !== config[endpoint].x || cell.y !== config[endpoint].y) {
      changeGeometry({ ...config, [endpoint]: cell })
    }
  }

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <div className="panel-heading">
        <h1 id="workbench-title">Line Drawing</h1>
        <nav className="curve-nav raster-nav" aria-label="Rasterization">
          <NavLink to="/rasterization/line-drawing">Line Drawing</NavLink>
          <button type="button" className="button" disabled>Line Clipping</button>
        </nav>
      </div>
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <RasterStage
            scene={scene}
            step={state.step}
            label={single ? 'Line Drawing grid' : config.mode === 'radial' ? 'Radial Lines grid' : 'String Art grid'}
            onPointer={single ? onPointer : undefined}
          />
          <StepInspector scene={scene} step={state.step} />
          <StepTransport controller={controller} unit={single ? 'Step' : 'Segment'} />
        </div>
        <aside className="workbench-controls" aria-label="Line Drawing controls">
          <LineDrawingControls
            config={config}
            onSwitch={() => changeGeometry(other)}
            onGeometry={changeGeometry}
            onAppearance={changeAppearance}
          />
          <RasterShareTools config={config} state={state} />
        </aside>
      </div>
      <RasterMathInsight scene={scene} step={state.step} />
    </section>
  )
}
