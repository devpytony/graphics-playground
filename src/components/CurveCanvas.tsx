import { useLayoutEffect, useRef, useState } from 'react'
import { CurveRenderer } from '../core/rendering/canvas'
import type { SampleRange } from '../core/rendering/strokes'
import type { SamplingPlan } from '../modules/curves/algorithms/sampling'
import type { CurveConfig } from '../modules/curves/config'

interface CurveCanvasProps {
  config: CurveConfig
  plan: SamplingPlan
  range: SampleRange
  label: string
  showPoint?: boolean
}

export function CurveCanvas({ config, plan, range, label, showPoint = true }: CurveCanvasProps) {
  const container = useRef<HTMLDivElement>(null)
  const artwork = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<CurveRenderer>(null)
  const scene = useRef({ config, plan, range, showPoint })
  const [unavailable, setUnavailable] = useState(false)

  useLayoutEffect(() => {
    const element = container.current
    if (!element || !artwork.current || !overlay.current) return
    let instance: CurveRenderer
    try {
      instance = new CurveRenderer(artwork.current, overlay.current)
    } catch {
      setUnavailable(true)
      return
    }
    renderer.current = instance

    function resize() {
      if (!element) return
      instance.resize(element.clientWidth, element.clientHeight, window.devicePixelRatio)
      const current = scene.current
      instance.present(current.config, current.plan, current.range, current.showPoint)
    }

    const observation = new ResizeObserver(resize)
    observation.observe(element)
    window.addEventListener('resize', resize)
    resize()
    return () => {
      observation.disconnect()
      window.removeEventListener('resize', resize)
      renderer.current = null
    }
  }, [])

  useLayoutEffect(() => {
    scene.current = { config, plan, range, showPoint }
    renderer.current?.present(config, plan, range, showPoint)
  }, [config, plan, range, showPoint])

  return (
    <div className="curve-canvas" role="img" aria-label={label} ref={container}>
      <canvas aria-hidden="true" ref={artwork} />
      <canvas aria-hidden="true" ref={overlay} />
      {unavailable && <span className="canvas-fallback">Canvas 2D is unavailable in this browser.</span>}
    </div>
  )
}
