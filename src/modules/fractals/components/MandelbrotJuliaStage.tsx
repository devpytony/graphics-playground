import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { pixelStep, pixelToComplex, samplePoint } from '../engine/escapeTime'
import { COORDINATE_LIMIT, OVERVIEW_CAMERA, ZOOM_LIMITS } from '../presets'
import type { Camera, Complex, EscapeScene, FractalSet, FrameSize, MandelbrotJuliaState } from '../types'
import { EscapeCanvas, type EscapeMarker, type FrameInfo } from './EscapeCanvas'
import type { ValueStore } from './valueStore'

/** CSS pixels a press may travel and still count as a tap. */
const TAP_SLOP = 4

const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value))

/** Keeps about one extra digit beyond the pixel spacing, so picked values stay readable. */
export function snap(value: number, step: number): number {
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)) + 1)
  return decimals > 15 ? value : Number(value.toFixed(decimals))
}

export function snapCamera(set: FractalSet, camera: Camera, width: number): Camera {
  const zoom = Math.min(ZOOM_LIMITS.max, Math.max(ZOOM_LIMITS.min, camera.zoom))
  const step = pixelStep(set, zoom, width)
  return {
    cx: snap(clamp(camera.cx, COORDINATE_LIMIT), step),
    cy: snap(clamp(camera.cy, COORDINATE_LIMIT), step),
    zoom: Number(zoom.toPrecision(6)),
  }
}

/** Zooms by `factor` while keeping `anchor` at the same spot on screen. */
export function zoomAt(set: FractalSet, camera: Camera, anchor: Complex, factor: number, width: number): Camera {
  const zoom = Math.min(ZOOM_LIMITS.max, Math.max(ZOOM_LIMITS.min, camera.zoom * factor))
  const ratio = camera.zoom / zoom
  return snapCamera(set, { cx: anchor.re + (camera.cx - anchor.re) * ratio, cy: anchor.im + (camera.cy - anchor.im) * ratio, zoom }, width)
}

function canvasPoint(set: FractalSet, camera: Camera, size: FrameSize, x: number, y: number): Complex {
  return pixelToComplex(set, camera, size, x - 0.5, y - 0.5)
}

interface GestureOptions {
  set: FractalSet
  camera: Camera
  /** Dragging moves the marker (`c`) instead of panning. */
  pickOnDrag: boolean
  /** A tap picks a point even while dragging pans. */
  pickOnTap: boolean
  c: Complex
  onPick: (c: Complex) => void
  onCamera: (camera: Camera) => void
  onManual: () => void
}

interface Press {
  x: number
  y: number
  startX: number
  startY: number
  pans: boolean
  moved: boolean
}

function useCanvasGestures(options: GestureOptions) {
  const element = useRef<HTMLCanvasElement | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const press = useRef<Press | null>(null)
  const latest = useRef(options)
  latest.current = options

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = element.current!.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, width: rect.width, height: rect.height }
  }

  const pick = (x: number, y: number, width: number, height: number) => {
    const { set, camera, onPick } = latest.current
    const point = canvasPoint(set, camera, { width, height }, x, y)
    const step = pixelStep(set, camera.zoom, width)
    onPick({ re: snap(clamp(point.re, COORDINATE_LIMIT), step), im: snap(clamp(point.im, COORDINATE_LIMIT), step) })
  }

  const pan = (dx: number, dy: number, width: number) => {
    const { set, camera, onCamera } = latest.current
    const step = pixelStep(set, camera.zoom, width)
    const next = snapCamera(set, { cx: camera.cx - dx * step, cy: camera.cy + dy * step, zoom: camera.zoom }, width)
    latest.current = { ...latest.current, camera: next }
    onCamera(next)
  }

  const zoom = (factor: number, x: number, y: number, width: number, height: number) => {
    const { set, camera, onCamera } = latest.current
    const next = zoomAt(set, camera, canvasPoint(set, camera, { width, height }, x, y), factor, width)
    latest.current = { ...latest.current, camera: next }
    onCamera(next)
  }

  useEffect(() => {
    const canvas = element.current
    if (!canvas) return
    // React's wheel listeners are passive, so zooming without scrolling the page needs a native one.
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      latest.current.onManual()
      const { x, y, width, height } = local(event)
      zoom(Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015)), x, y, width, height)
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => canvas.removeEventListener('wheel', wheel)
    // The handler reads only refs, so attaching it once per canvas is enough.
  }, [])

  return {
    ref: element,
    onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      const { x, y, width, height } = local(event)
      pointers.current.set(event.pointerId, { x, y })
      latest.current.onManual()
      if (pointers.current.size > 1) {
        press.current = null
        return
      }
      const pans = !latest.current.pickOnDrag || event.shiftKey
      press.current = { x, y, startX: x, startY: y, pans, moved: false }
      if (!pans) pick(x, y, width, height)
    },
    onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
      const previous = pointers.current.get(event.pointerId)
      if (!previous) return
      const { x, y, width, height } = local(event)
      pointers.current.set(event.pointerId, { x, y })
      if (pointers.current.size === 2) {
        const other = [...pointers.current].find(([id]) => id !== event.pointerId)![1]
        const before = Math.hypot(previous.x - other.x, previous.y - other.y)
        const after = Math.hypot(x - other.x, y - other.y)
        pan((x - previous.x) / 2, (y - previous.y) / 2, width)
        if (before > 0 && after > 0) zoom(after / before, (x + other.x) / 2, (y + other.y) / 2, width, height)
        return
      }
      const current = press.current
      if (!current) return
      if (!current.moved && Math.hypot(x - current.startX, y - current.startY) < TAP_SLOP) return
      current.moved = true
      if (current.pans) pan(x - current.x, y - current.y, width)
      else pick(x, y, width, height)
      current.x = x
      current.y = y
    },
    onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
      const current = press.current
      if (current && !current.moved && current.pans && latest.current.pickOnTap) {
        const { x, y, width, height } = local(event)
        pick(x, y, width, height)
      }
      pointers.current.delete(event.pointerId)
      press.current = null
    },
    onPointerCancel(event: PointerEvent<HTMLCanvasElement>) {
      pointers.current.delete(event.pointerId)
      press.current = null
    },
    onDoubleClick(event: { clientX: number; clientY: number }) {
      const { x, y, width, height } = local(event)
      latest.current.onManual()
      zoom(2, x, y, width, height)
    },
    onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      const rect = element.current!.getBoundingClientRect()
      const { set, camera, c, pickOnDrag, onManual, onPick } = latest.current
      const direction = arrows[event.key]
      if (direction) {
        event.preventDefault()
        onManual()
        const [dx, dy] = direction
        if (pickOnDrag && !event.shiftKey) {
          const step = pixelStep(set, camera.zoom, rect.width)
          onPick({
            re: snap(clamp(c.re + dx * step * 4, COORDINATE_LIMIT), step),
            im: snap(clamp(c.im - dy * step * 4, COORDINATE_LIMIT), step),
          })
        } else {
          pan(-dx * rect.width / 10, -dy * rect.width / 10, rect.width)
        }
      } else if (event.key === '+' || event.key === '=' || event.key === '-') {
        event.preventDefault()
        onManual()
        zoom(event.key === '-' ? 0.5 : 2, rect.width / 2, rect.height / 2, rect.width, rect.height)
      } else if (event.key === '0') {
        event.preventDefault()
        onManual()
        latest.current.onCamera({ ...OVERVIEW_CAMERA[set] })
      }
    },
  }
}

export function escapeScene(state: MandelbrotJuliaState, set: FractalSet): EscapeScene {
  return {
    set,
    camera: set === 'mandelbrot' ? state.mandelbrot : state.julia,
    // The Mandelbrot frame does not depend on c, so dragging c only recomputes the Julia set.
    c: set === 'julia' ? state.c : { re: 0, im: 0 },
    maxIter: state.iter,
    precision: state.precision,
    smooth: state.color === 'smooth',
  }
}

/** Whether `c` stays bounded within the iteration limit, i.e. whether its Julia set should be connected. */
export function classifyParameter(c: Complex, maxIter: number) {
  return samplePoint({
    set: 'mandelbrot', camera: { cx: 0, cy: 0, zoom: 1 }, c, maxIter, precision: 'f64', smooth: false,
  }, c)
}

function complexText({ re, im }: Complex, digits = 3): string {
  const sign = im < 0 ? '−' : '+'
  return `${re.toFixed(digits).replace('-', '−')} ${sign} ${Math.abs(im).toFixed(digits)}i`
}

interface MandelbrotJuliaStageProps {
  state: MandelbrotJuliaState
  shift: ValueStore
  animating: { mandelbrot: boolean; julia: boolean }
  /** Shows the point `z = c` on the Julia canvas, for Misiurewicz similarity. */
  markJuliaC: boolean
  onPickC: (c: Complex) => void
  onCamera: (set: FractalSet, camera: Camera) => void
  onManual: () => void
  onFrame: (set: FractalSet, info: FrameInfo) => void
}

function EscapeView({ set, gestureOptions, label, caption, detail, marker, ...props }: {
  set: FractalSet
  gestureOptions: Omit<GestureOptions, 'set'>
  label: string
  caption: string
  detail?: string
  marker: EscapeMarker | null
  state: MandelbrotJuliaState
  shift: ValueStore
  animating: boolean
  onFrame: (set: FractalSet, info: FrameInfo) => void
}) {
  const gestures = useCanvasGestures({ set, ...gestureOptions })
  const { state, shift, animating, onFrame } = props
  const camera = gestureOptions.camera
  return (
    <div className={`fractal-view fractal-view-${set}`}>
      <EscapeCanvas
        canvasRef={gestures.ref}
        scene={escapeScene(state, set)}
        coloring={{ mode: state.color, palette: state.palette, shift: state.shift, interior: state.interior }}
        shift={shift}
        animating={animating}
        smoothing={!state.inspector}
        marker={marker}
        onFrame={info => onFrame(set, info)}
        role="img"
        aria-label={label}
        tabIndex={0}
        data-set={set}
        data-mode={gestureOptions.pickOnDrag ? 'pick' : 'pan'}
        data-camera={`${camera.cx},${camera.cy},${camera.zoom}`}
        onPointerDown={gestures.onPointerDown}
        onPointerMove={gestures.onPointerMove}
        onPointerUp={gestures.onPointerUp}
        onPointerCancel={gestures.onPointerCancel}
        onDoubleClick={gestures.onDoubleClick}
        onKeyDown={gestures.onKeyDown}
      />
      <span className="fractal-view-label" aria-hidden="true">
        {caption}{detail && <span className="fractal-view-detail"> · {detail}</span>}
      </span>
    </div>
  )
}

export function MandelbrotJuliaStage({ state, shift, animating, markJuliaC, onPickC, onCamera, onManual, onFrame }: MandelbrotJuliaStageProps) {
  const linked = state.view === 'linked'
  const shared = { c: state.c, onPick: onPickC, onManual }
  const mandelbrotPicks = linked && !state.lock
  const cLabel = `c = ${complexText(state.c)}`
  return (
    <div className={`fractal-views ${linked ? 'fractal-views-linked' : 'fractal-views-solo'}`}>
      {state.view !== 'julia' && (
        <EscapeView
          key="mandelbrot"
          set="mandelbrot"
          state={state}
          shift={shift}
          animating={animating.mandelbrot}
          onFrame={onFrame}
          caption="Mandelbrot"
          detail={mandelbrotPicks ? 'pick c' : undefined}
          label={`Mandelbrot set with ${cLabel} marked. ${mandelbrotPicks
            ? 'Drag or use arrow keys to choose c; Shift and arrows pan; plus and minus zoom.'
            : 'Drag or use arrow keys to pan; plus and minus zoom.'}`}
          marker={{ point: state.c, label: cLabel }}
          gestureOptions={{
            ...shared,
            camera: state.mandelbrot,
            pickOnDrag: mandelbrotPicks,
            pickOnTap: !state.lock,
            onCamera: camera => onCamera('mandelbrot', camera),
          }}
        />
      )}
      {state.view !== 'mandelbrot' && (
        <EscapeView
          key="julia"
          set="julia"
          state={state}
          shift={shift}
          animating={animating.julia}
          onFrame={onFrame}
          caption="Filled Julia"
          detail="z₀ varies"
          label={`Filled Julia set for ${cLabel}. Drag or use arrow keys to pan; plus and minus zoom.`}
          marker={markJuliaC ? { point: state.c, label: 'z = c' } : null}
          gestureOptions={{
            ...shared,
            camera: state.julia,
            pickOnDrag: false,
            pickOnTap: false,
            onCamera: camera => onCamera('julia', camera),
          }}
        />
      )}
    </div>
  )
}
