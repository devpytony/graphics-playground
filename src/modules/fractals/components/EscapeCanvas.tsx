import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CanvasHTMLAttributes, type Ref } from 'react'
import { complexToCanvas } from '../engine/escapeTime'
import { colorize } from '../engine/palettes'
import { PROGRESSIVE_PASSES, type RenderPass } from '../engine/progressive'
import { FractalRenderClient } from '../engine/workerClient'
import type { Coloring, Complex, EscapeScene, FrameSize, RenderStats } from '../types'
import { drawLabel } from './canvasText'
import type { ValueStore } from './valueStore'

export interface EscapeMarker {
  point: Complex
  label?: string
}

export interface FrameInfo {
  stats: RenderStats
  size: FrameSize
}

interface EscapeCanvasProps extends Omit<CanvasHTMLAttributes<HTMLCanvasElement>, 'children'> {
  scene: EscapeScene
  coloring: Coloring
  /** Overrides `coloring.shift` while the palette cycles, repainting without a recompute. */
  shift?: ValueStore
  /** Renders single half-resolution frames, finishing each before starting the next. */
  animating?: boolean
  /** Smooth upscaling of final frames; off to show precision blocks faithfully. */
  smoothing?: boolean
  marker?: EscapeMarker | null
  onFrame?: (info: FrameInfo) => void
  canvasRef?: Ref<HTMLCanvasElement>
}

/** Longest framebuffer side: 720 px on desktop viewports, 420 px on phones. */
export function frameSizeFor(css: FrameSize, pixelRatio: number, viewportWidth: number): FrameSize {
  const cap = viewportWidth >= 768 ? 720 : 420
  const width = css.width * pixelRatio
  const height = css.height * pixelRatio
  const scale = Math.min(1, cap / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

function drawMarker(context: CanvasRenderingContext2D, scene: EscapeScene, size: FrameSize, marker: EscapeMarker) {
  const ratio = context.canvas.width / size.width
  const { x, y } = complexToCanvas(scene.set, scene.camera, size, marker.point)
  if (!(x >= 0 && x <= size.width && y >= 0 && y <= size.height)) return
  context.save()
  context.scale(ratio, ratio)
  context.strokeStyle = '#ffc284'
  context.lineWidth = 1
  context.setLineDash([4, 4])
  context.globalAlpha = 0.7
  context.beginPath()
  context.moveTo(x, 0)
  context.lineTo(x, size.height)
  context.moveTo(0, y)
  context.lineTo(size.width, y)
  context.stroke()
  context.setLineDash([])
  context.globalAlpha = 1
  context.lineWidth = 2
  context.beginPath()
  context.arc(x, y, 6, 0, 2 * Math.PI)
  context.stroke()
  if (marker.label) {
    // Near the top the callout goes below the point; the bottom strip holds the caption.
    const labelY = y < 64 ? y + 27 : y - 10
    // In the top band it also stays left of the fullscreen button.
    const width = labelY - 17 < 56 ? Math.max(80, size.width - 56) : size.width
    drawLabel(context, marker.label, x + 10, labelY, { width, height: size.height - 28 }, '#ffc284')
  }
  context.restore()
}

export function EscapeCanvas({
  scene, coloring, shift, animating = false, smoothing = true, marker, onFrame, canvasRef, ...attributes
}: EscapeCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const client = useRef<FractalRenderClient | null>(null)
  const latest = useRef<RenderPass | null>(null)
  const buffer = useRef<{ canvas: HTMLCanvasElement; pass: RenderPass; key: string } | null>(null)
  const [size, setSize] = useState<FrameSize>({ width: 0, height: 0 })
  const props = useRef({ scene, coloring, shift, smoothing, marker, onFrame, size })

  const paint = useCallback(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    const { scene, coloring, shift, smoothing, marker, size } = props.current
    if (!element || !context || !size.width) return
    const width = Math.round(size.width * window.devicePixelRatio)
    const height = Math.round(size.height * window.devicePixelRatio)
    if (element.width !== width || element.height !== height) {
      element.width = width
      element.height = height
    }
    const pass = latest.current
    if (pass) {
      const colors: Coloring = shift ? { ...coloring, shift: shift.get() } : coloring
      const key = `${colors.mode} ${colors.palette} ${colors.shift} ${colors.interior}`
      if (buffer.current?.pass !== pass || buffer.current.key !== key) {
        const offscreen = buffer.current?.canvas ?? document.createElement('canvas')
        offscreen.width = pass.size.width
        offscreen.height = pass.size.height
        const target = offscreen.getContext('2d')
        if (!target) return
        const image = target.createImageData(pass.size.width, pass.size.height)
        colorize(pass.values, image.data, colors)
        target.putImageData(image, 0, 0)
        buffer.current = { canvas: offscreen, pass, key }
      }
      context.imageSmoothingEnabled = pass.final && smoothing
      context.drawImage(buffer.current.canvas, 0, 0, element.width, element.height)
    }
    if (marker) drawMarker(context, scene, size, marker)
  }, [])

  useLayoutEffect(() => {
    props.current = { scene, coloring, shift, smoothing, marker, onFrame, size }
    paint()
  })

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const measure = () => {
      const { width, height } = element.getBoundingClientRect()
      setSize(current => current.width === width && current.height === height ? current : { width, height })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const renderer = new FractalRenderClient()
    client.current = renderer
    return () => {
      renderer.dispose()
      client.current = null
    }
  }, [])

  useEffect(() => shift?.subscribe(paint), [shift, paint])

  const sceneKey = JSON.stringify(scene)
  useEffect(() => {
    const element = canvas.current
    if (!element || !size.width || !size.height) return
    const frame = frameSizeFor(size, window.devicePixelRatio || 1, window.innerWidth)
    element.dataset.render = 'pending'
    client.current?.render({
      scene: JSON.parse(sceneKey) as EscapeScene,
      size: frame,
      passes: animating ? [0.5] : PROGRESSIVE_PASSES,
      onPass: pass => {
        latest.current = pass
        paint()
        element.dataset.render = pass.final ? 'done' : 'preview'
        element.dataset.frame = `${pass.size.width}x${pass.size.height}`
        if (pass.final) props.current.onFrame?.({ stats: pass.stats, size: frame })
      },
      onError: () => {
        element.dataset.render = 'error'
      },
    }, { coalesce: animating })
  }, [sceneKey, size, animating, paint])

  return (
    <canvas
      {...attributes}
      ref={element => {
        canvas.current = element
        if (typeof canvasRef === 'function') canvasRef(element)
        else if (canvasRef) canvasRef.current = element
      }}
    />
  )
}
