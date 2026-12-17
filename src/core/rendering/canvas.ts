import { pointAtSample, type SamplingPlan } from '../../modules/curves/algorithms/sampling'
import { tracerDistance, type CurveConfig } from '../../modules/curves/config'
import { completedStrokeEnd, strokeChunks, strokeColor, type SampleRange } from './strokes'
import { createTransform, type CurveTransform, type SurfaceSize } from './viewport'

export function paintTrail(
  context: CanvasRenderingContext2D,
  config: CurveConfig,
  plan: SamplingPlan,
  range: SampleRange,
  transform: CurveTransform,
  minimumLineWidth = .35,
) {
  const appearance = config.appearance
  context.save()
  context.lineWidth = Math.max(minimumLineWidth, appearance.lineWidth * transform.unit)
  context.globalAlpha = appearance.opacity
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.shadowBlur = appearance.glow ? transform.unit * 7 : 0

  for (const { start, end } of strokeChunks(config, plan, range)) {
    context.beginPath()
    const first = transform.point(pointAtSample(config, plan, start))
    context.moveTo(first.x, first.y)
    for (let index = start + 1; index <= end; index++) {
      const point = transform.point(pointAtSample(config, plan, index))
      context.lineTo(point.x, point.y)
    }
    const color = strokeColor(config, plan, start)
    context.strokeStyle = color
    if (appearance.glow) context.shadowColor = color
    context.stroke()
  }
  context.restore()
}

function paintGrid(context: CanvasRenderingContext2D, size: SurfaceSize, transform: CurveTransform) {
  const target = Math.max(22, Math.min(size.width, size.height) / 12)
  const exponent = 10 ** Math.floor(Math.log10(target / transform.scale))
  const step = exponent * Math.ceil(target / (transform.scale * exponent)) * transform.scale
  const { center } = transform

  context.beginPath()
  for (let x = center.x % step; x < size.width; x += step) {
    context.moveTo(x, 0)
    context.lineTo(x, size.height)
  }
  for (let y = center.y % step; y < size.height; y += step) {
    context.moveTo(0, y)
    context.lineTo(size.width, y)
  }
  context.strokeStyle = '#9db9d52b'
  context.lineWidth = 1
  context.stroke()
  context.beginPath()
  context.moveTo(center.x, 0)
  context.lineTo(center.x, size.height)
  context.moveTo(0, center.y)
  context.lineTo(size.width, center.y)
  context.strokeStyle = '#9db9d557'
  context.stroke()
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  context.beginPath()
  context.arc(x, y, radius, 0, 2 * Math.PI)
}

function paintGuides(
  context: CanvasRenderingContext2D,
  config: CurveConfig,
  plan: SamplingPlan,
  index: number,
  transform: CurveTransform,
  showPoint: boolean,
) {
  const { R, r } = config.geometry
  const point = transform.point(pointAtSample(config, plan, index))
  const { scale, center } = transform

  if (config.appearance.geometry) {
    const t = (index % plan.samplesPerRevolution) * 2 * Math.PI / plan.samplesPerRevolution
    const rolling = transform.point({ x: (R + r) * Math.cos(t), y: (R + r) * Math.sin(t) })
    context.lineWidth = 1
    context.strokeStyle = '#96b3cf9c'
    circle(context, center.x, center.y, R * scale)
    context.stroke()
    context.strokeStyle = '#85cefaa8'
    circle(context, rolling.x, rolling.y, r * scale)
    context.stroke()
    if (tracerDistance(config) > 0) {
      context.beginPath()
      context.moveTo(rolling.x, rolling.y)
      context.lineTo(point.x, point.y)
      context.stroke()
    }
  }

  if (showPoint && config.appearance.tracingPoint) {
    circle(context, point.x, point.y, Math.max(2, transform.unit * 3))
    context.fillStyle = '#e9edf2'
    context.fill()
  }
}

function context2d(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable in this browser.')
  return context
}

export class CurveRenderer {
  private readonly artwork: CanvasRenderingContext2D
  private readonly overlay: CanvasRenderingContext2D
  private size: SurfaceSize = { width: 0, height: 0 }
  private dpr = 1
  private config: CurveConfig | undefined
  private retainedStart = 0
  private paintedEnd = 0

  constructor(artwork: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.artwork = context2d(artwork)
    this.overlay = context2d(overlay)
  }

  resize(width: number, height: number, dpr: number) {
    if (width <= 0 || height <= 0) return
    const density = Math.min(dpr, 2.5, Math.sqrt(4_000_000 / (width * height)))
    if (width === this.size.width && height === this.size.height && density === this.dpr) return

    this.size = { width, height }
    this.dpr = density
    for (const context of [this.artwork, this.overlay]) {
      context.canvas.width = Math.max(1, Math.round(width * density))
      context.canvas.height = Math.max(1, Math.round(height * density))
      context.setTransform(context.canvas.width / width, 0, 0, context.canvas.height / height, 0, 0)
    }
    this.config = undefined
  }

  present(config: CurveConfig, plan: SamplingPlan, range: SampleRange, showPoint = true) {
    const { width, height } = this.size
    if (!width || !height) return

    const transform = createTransform(config, this.size)
    const solidEnd = Math.max(range.start, completedStrokeEnd(config, plan, range.end))

    if (this.config !== config || range.start !== this.retainedStart || this.paintedEnd > range.end) {
      this.artwork.fillStyle = config.appearance.background
      this.artwork.fillRect(0, 0, width, height)
      if (config.appearance.grid) paintGrid(this.artwork, this.size, transform)
      this.config = config
      this.retainedStart = range.start
      this.paintedEnd = range.start
    }

    paintTrail(this.artwork, config, plan, { start: this.paintedEnd, end: solidEnd }, transform)
    this.paintedEnd = solidEnd

    this.overlay.clearRect(0, 0, width, height)
    paintTrail(this.overlay, config, plan, { start: solidEnd, end: range.end }, transform)
    paintGuides(this.overlay, config, plan, range.end, transform, showPoint)
  }
}
