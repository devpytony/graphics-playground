import { useEffect, useLayoutEffect, useRef, useState, type CanvasHTMLAttributes, type Ref } from 'react'
import type { FrameSize } from '../types'

interface PaintCanvasProps extends Omit<CanvasHTMLAttributes<HTMLCanvasElement>, 'children'> {
  /** Draws in CSS pixels; runs after every render and resize. */
  paint: (context: CanvasRenderingContext2D, size: FrameSize) => void
  canvasRef?: Ref<HTMLCanvasElement>
}

/** A canvas that fills its box at device resolution and repaints when React or its size changes. */
export function PaintCanvas({ paint, canvasRef, ...attributes }: PaintCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<FrameSize>({ width: 0, height: 0 })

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

  useLayoutEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context || !size.width || !size.height) return
    const ratio = window.devicePixelRatio || 1
    const width = Math.round(size.width * ratio)
    const height = Math.round(size.height * ratio)
    if (element.width !== width || element.height !== height) {
      element.width = width
      element.height = height
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, size.width, size.height)
    paint(context, size)
  })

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
