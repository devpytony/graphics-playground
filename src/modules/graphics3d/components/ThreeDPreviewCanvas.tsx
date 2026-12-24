import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { SoftwareRenderer } from '../engine/renderer'
import type { Size } from '../types'
import './threeDPreview.css'

export interface ThreeDPaintFrame {
  renderer: SoftwareRenderer
  context: CanvasRenderingContext2D
  /** Canvas size in CSS pixels; overlay coordinates use this space. */
  css: Size
}

export interface ThreeDPointer {
  x: number
  y: number
}

export type ThreeDPointerHandler = (event: PointerEvent<HTMLCanvasElement>, pointer: ThreeDPointer, renderer: SoftwareRenderer) => void

export interface ThreeDTicker {
  subscribe(listener: () => void): () => void
}

export interface ThreeDCanvasProps {
  label: string
  /** Paints one frame. Keep the identity stable (e.g. `useCallback`) when a `ticker` drives the animation. */
  paint: (frame: ThreeDPaintFrame) => void
  /** Pins the internal framebuffer (e.g. the `400 × 300` reference frame); the canvas is letterboxed to its aspect. */
  fixed?: Size
  /** Repaints on every notification without re-rendering React (continuous animation). */
  ticker?: ThreeDTicker
  onPointer?: ThreeDPointerHandler
  className?: string
}

function fitted(host: Size, fixed?: Size): Size {
  if (!fixed) return host
  const scale = Math.min(host.width / fixed.width, host.height / fixed.height)
  return { width: Math.max(1, Math.floor(fixed.width * scale)), height: Math.max(1, Math.floor(fixed.height * scale)) }
}

export function ThreeDPreviewCanvas({ label, paint, fixed, ticker, onPointer, className }: ThreeDCanvasProps) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<SoftwareRenderer | null>(null)
  const painter = useRef(paint)
  const redraw = useRef<() => void>(null)
  const [unavailable, setUnavailable] = useState(false)
  const fixedWidth = fixed?.width
  const fixedHeight = fixed?.height

  useLayoutEffect(() => {
    painter.current = paint
    redraw.current?.()
  }, [paint])

  useLayoutEffect(() => {
    const element = canvas.current
    const container = host.current
    if (!element || !container) return
    const context = element.getContext('2d')
    if (!context) {
      setUnavailable(true)
      return
    }
    const software = renderer.current ??= new SoftwareRenderer()
    const pinned = fixedWidth && fixedHeight ? { width: fixedWidth, height: fixedHeight } : undefined

    const draw = () => {
      const { width, height } = container.getBoundingClientRect()
      if (!width || !height) return
      const css = fitted({ width, height }, pinned)
      element.style.width = pinned ? `${css.width}px` : ''
      element.style.height = pinned ? `${css.height}px` : ''
      software.resize(css, window.devicePixelRatio, window.innerWidth, pinned)
      const { device } = software.layout
      if (element.width !== device.width) element.width = device.width
      if (element.height !== device.height) element.height = device.height
      painter.current({ renderer: software, context, css })
    }
    redraw.current = draw
    const observer = new ResizeObserver(draw)
    observer.observe(container)
    window.addEventListener('resize', draw)
    draw()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', draw)
      redraw.current = null
    }
  }, [fixedWidth, fixedHeight])

  useLayoutEffect(() => {
    if (!ticker) return
    return ticker.subscribe(() => redraw.current?.())
  }, [ticker])

  function pointer(event: PointerEvent<HTMLCanvasElement>) {
    if (!onPointer || !renderer.current) return
    const { left, top } = event.currentTarget.getBoundingClientRect()
    onPointer(event, { x: event.clientX - left, y: event.clientY - top }, renderer.current)
  }

  if (unavailable) return <span className="canvas-fallback" role="alert">Canvas 2D is unavailable in this browser.</span>
  return (
    <div className={`three-d-canvas-host${className ? ` ${className}` : ''}`} ref={host}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        className="three-d-canvas"
        data-interactive={onPointer ? 'true' : undefined}
        style={{ touchAction: onPointer ? 'none' : undefined }}
        onPointerDown={pointer}
        onPointerMove={pointer}
        onPointerUp={pointer}
        onPointerCancel={pointer}
        onLostPointerCapture={pointer}
      />
    </div>
  )
}
