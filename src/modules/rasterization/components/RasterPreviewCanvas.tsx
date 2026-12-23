import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { prepareCanvas } from '../rendering/canvas'
import { createGridViewport, type GridViewport } from '../rendering/gridViewport'
import { paintLineClipping, type BlockedDrag } from '../rendering/lineClippingRenderer'
import { paintLineDrawing } from '../rendering/lineDrawingRenderer'
import type { RasterScene } from '../rendering/scene'
import type { Point } from '../types'

export interface RasterCanvasProps {
  scene: RasterScene
  step?: number
  label: string
  ghost?: BlockedDrag
  onPointer?: (event: PointerEvent<HTMLCanvasElement>, pointer: Point, view: GridViewport) => void
}

export function RasterPreviewCanvas({ scene, step = scene.maxStep, label, ghost, onPointer }: RasterCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewport = useRef<GridViewport | null>(null)
  const frame = useRef({ scene, step, ghost })
  const redraw = useRef<() => void>(null)
  const [unavailable, setUnavailable] = useState(false)

  useLayoutEffect(() => {
    frame.current = { scene, step, ghost }
    redraw.current?.()
  }, [scene, step, ghost])

  useLayoutEffect(() => {
    const element = canvas.current
    if (!element) return
    const context = element.getContext('2d')
    if (!context) {
      setUnavailable(true)
      return
    }

    const draw = () => {
      const { width, height } = element.getBoundingClientRect()
      if (!width || !height) return
      const { scene, step, ghost } = frame.current
      const view = createGridViewport(scene.grid, width, height, window.devicePixelRatio)
      viewport.current = view
      const surface = prepareCanvas(context, view)
      if (scene.mode === 'rectangle' || scene.mode === 'freeform') paintLineClipping(surface, scene, step, ghost)
      else paintLineDrawing(surface, scene, step)
    }
    redraw.current = draw
    const observer = new ResizeObserver(draw)
    observer.observe(element)
    window.addEventListener('resize', draw)
    draw()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', draw)
      redraw.current = null
    }
  }, [])

  function pointer(event: PointerEvent<HTMLCanvasElement>) {
    if (!onPointer || !viewport.current) return
    const { left, top } = event.currentTarget.getBoundingClientRect()
    onPointer(event, { x: event.clientX - left, y: event.clientY - top }, viewport.current)
  }

  if (unavailable) return <span className="canvas-fallback" role="alert">Canvas 2D is unavailable in this browser.</span>
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      style={{ display: 'block', width: '100%', height: '100%', touchAction: onPointer ? 'none' : undefined }}
      onPointerDown={pointer}
      onPointerMove={pointer}
      onPointerUp={pointer}
      onPointerCancel={pointer}
      onLostPointerCapture={pointer}
    />
  )
}
