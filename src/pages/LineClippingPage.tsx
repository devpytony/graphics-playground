import { useRef, useState, useSyncExternalStore } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  clampVertexDrag, growRectangle, isValidQuadrilateral, polygonToRectangle, rectangleToPolygon, resizeRectangle,
  translatePolygon, translateRectangle,
} from '../modules/rasterization/algorithms/polygon'
import { LineClippingControls } from '../modules/rasterization/components/LineClippingControls'
import { RasterMathInsight } from '../modules/rasterization/components/RasterMathInsight'
import type { RasterCanvasProps } from '../modules/rasterization/components/RasterPreviewCanvas'
import { RasterShareTools } from '../modules/rasterization/components/RasterShareTools'
import { RasterStage } from '../modules/rasterization/components/RasterStage'
import { StepInspector } from '../modules/rasterization/components/StepInspector'
import { StepTransport } from '../modules/rasterization/components/StepTransport'
import { BASE_STEPS_PER_SECOND, StepPlaybackController } from '../modules/rasterization/playback/stepController'
import type { BlockedDrag } from '../modules/rasterization/rendering/lineClippingRenderer'
import { createRasterScene } from '../modules/rasterization/rendering/scene'
import {
  defaultLineClippingShareConfig, parseLineClippingShare, type LineClippingShareConfig,
} from '../modules/rasterization/sharing'
import type { Point, Quadrilateral } from '../modules/rasterization/types'

type Drag =
  | { id: number; kind: 'endpoint'; endpoint: 'a' | 'b' }
  | { id: number; kind: 'corner'; index: number }
  | { id: number; kind: 'window'; start: Point }

function clipping(config: LineClippingShareConfig, initialStep?: number, speed = 1) {
  const scene = createRasterScene(config)
  const controller = StepPlaybackController.withBrowserClock(scene.maxStep, BASE_STEPS_PER_SECOND.lineClipping, initialStep)
  controller.setSpeed(speed)
  return { config, scene, controller }
}

interface ClippingWorkbench extends ReturnType<typeof clipping> {
  codes: boolean
  notice: string
  error: string
}

function initialClipping(search: string): ClippingWorkbench {
  const shared = parseLineClippingShare(search)
  const config = shared.ok ? shared.value : defaultLineClippingShareConfig()
  return {
    ...clipping(config, shared.ok ? shared.step ?? undefined : undefined),
    codes: config.mode === 'rectangle' && config.codes,
    notice: '',
    error: shared.ok ? '' : shared.error,
  }
}

function windowOf(config: LineClippingShareConfig): Quadrilateral {
  return config.mode === 'rectangle' ? rectangleToPolygon(config.rect) : config.poly
}

function sameWindow(a: Quadrilateral, b: Quadrilateral) {
  return a.every((vertex, index) => vertex.x === b[index].x && vertex.y === b[index].y)
}

export function LineClippingPage() {
  const { search } = useLocation()
  const [workbench, setWorkbench] = useState(() => initialClipping(search))
  const [ghost, setGhost] = useState<BlockedDrag | null>(null)
  const { config, scene, controller, codes, notice, error } = workbench
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const drag = useRef<{ pointer: Drag; origin: LineClippingShareConfig } | null>(null)
  const rectangle = config.mode === 'rectangle'

  function changeGeometry(next: LineClippingShareConfig, message = '') {
    setWorkbench({
      ...clipping(next, undefined, state.speed),
      codes: next.mode === 'rectangle' ? next.codes : codes,
      notice: message,
      error: '',
    })
  }

  function changeAppearance(next: LineClippingShareConfig) {
    setWorkbench({
      ...workbench,
      config: next,
      scene: createRasterScene(next),
      codes: next.mode === 'rectangle' ? next.codes : codes,
      error: '',
    })
  }

  function switchMode() {
    const { grid, a, b, rasterization, gridLines, coords } = config
    if (config.mode === 'rectangle') {
      const corners = rectangleToPolygon(config.rect)
      const poly = isValidQuadrilateral(corners, grid) ? corners : rectangleToPolygon(growRectangle(config.rect, grid))
      changeGeometry({ mode: 'freeform', grid, a, b, poly, rasterization, gridLines, coords })
      return
    }
    const rect = polygonToRectangle(config.poly)
    changeGeometry(
      { mode: 'rectangle', grid, a, b, rect, codes, rasterization, gridLines, coords },
      `Converted the quadrilateral to its bounding rectangle: x ∈ [${rect.xMin}, ${rect.xMax}], y ∈ [${rect.yMin}, ${rect.yMax}].`,
    )
  }

  const onPointer: RasterCanvasProps['onPointer'] = (event, pointer, view) => {
    if (!event.isPrimary) return
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return
      const vertices = windowOf(config)
      const hit = view.hitHandle(pointer, [config.a, config.b, ...vertices])
      const id = event.pointerId
      const next: Drag | null = hit === 0 || hit === 1
        ? { id, kind: 'endpoint', endpoint: hit === 0 ? 'a' : 'b' }
        : hit !== null
          ? { id, kind: 'corner', index: hit - 2 }
          : view.hitWindow(pointer, vertices) ? { id, kind: 'window', start: view.snap(pointer) } : null
      if (!next) return
      event.currentTarget.setPointerCapture(id)
      drag.current = { pointer: next, origin: config }
      return
    }

    if (drag.current?.pointer.id !== event.pointerId) return
    const { pointer: active, origin } = drag.current
    if (event.type !== 'pointermove') {
      drag.current = null
      setGhost(null)
      return
    }

    const cell = view.snap(pointer)
    let next: LineClippingShareConfig = config
    if (active.kind === 'endpoint') {
      next = { ...config, [active.endpoint]: cell }
    } else if (active.kind === 'window') {
      const delta = { x: cell.x - active.start.x, y: cell.y - active.start.y }
      if (config.mode === 'rectangle' && origin.mode === 'rectangle') {
        next = { ...config, rect: translateRectangle(origin.rect, delta, config.grid) }
      } else if (config.mode === 'freeform' && origin.mode === 'freeform') {
        next = { ...config, poly: translatePolygon(origin.poly, delta, config.grid) }
      }
    } else if (config.mode === 'rectangle') {
      next = { ...config, rect: resizeRectangle(config.rect, active.index, cell, config.grid) }
    } else {
      const { vertices, blocked } = clampVertexDrag(config.poly, active.index, cell, config.grid)
      setGhost(blocked ? { index: active.index, target: cell } : null)
      next = { ...config, poly: vertices }
    }
    const moved = next.a.x !== config.a.x || next.a.y !== config.a.y ||
      next.b.x !== config.b.x || next.b.y !== config.b.y || !sameWindow(windowOf(next), windowOf(config))
    if (moved) changeGeometry(next)
  }

  return (
    <section className="panel workbench" aria-labelledby="workbench-title">
      <div className="panel-heading">
        <h1 id="workbench-title">Line Clipping</h1>
        <nav className="curve-nav raster-nav" aria-label="Rasterization">
          <NavLink to="/rasterization/line-drawing">Line Drawing</NavLink>
          <NavLink to="/rasterization/line-clipping">Line Clipping</NavLink>
        </nav>
      </div>
      {error && <p className="share-error field-error" role="alert">{error}</p>}
      <div className="workbench-grid">
        <div className="workbench-main">
          <RasterStage
            scene={scene}
            step={state.step}
            label={rectangle ? 'Rectangle clipping grid' : 'Freeform clipping grid'}
            ghost={ghost ?? undefined}
            onPointer={onPointer}
          />
          <StepInspector scene={scene} step={state.step} blocked={ghost !== null} />
          <StepTransport controller={controller} />
        </div>
        <aside className="workbench-controls" aria-label="Line Clipping controls">
          <LineClippingControls
            config={config}
            notice={notice}
            onSwitch={switchMode}
            onGeometry={next => changeGeometry(next)}
            onAppearance={changeAppearance}
          />
          <RasterShareTools config={config} state={state} />
        </aside>
      </div>
      <RasterMathInsight scene={scene} step={state.step} />
    </section>
  )
}
