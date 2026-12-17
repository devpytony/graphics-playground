import { createSamplingPlan, pointAtSample, type SamplingPlan } from '../../modules/curves/algorithms/sampling'
import { curveLimits, validateConfig, type CurveConfig } from '../../modules/curves/config'
import { paintTrail } from '../rendering/canvas'
import { strokeChunks, strokeColor, type SampleRange } from '../rendering/strokes'
import { createTransform, type SurfaceSize } from '../rendering/viewport'

export interface WallpaperOptions {
  width: number
  height: number
  background: string
  scale: number
  x: number
  y: number
}

export interface ArtworkExport {
  config: CurveConfig
  plan: SamplingPlan
  range: SampleRange
  options: WallpaperOptions
}

export const wallpaperSizes = {
  Phone: { width: 1290, height: 2796 },
  Tablet: { width: 2360, height: 1640 },
  Desktop: { width: 3840, height: 2160 },
  Square: { width: 2160, height: 2160 },
} as const

export const wallpaperLimits = {
  maxDimension: 4096,
  maxPixels: 16_000_000,
  minScale: 0.25,
  maxScale: 5,
  maxPosition: 0.5,
} as const

const minStrokeWidth = .35
const batchSteps = 1024
const batchPaths = 48

export function validateWallpaper(options: WallpaperOptions): string | null {
  const { width, height, background, scale, x, y } = options
  const { maxDimension, maxPixels, minScale, maxScale, maxPosition } = wallpaperLimits
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > maxDimension || height > maxDimension) {
    return `Width and height must be whole numbers from 1 to ${maxDimension} pixels.`
  }
  if (width * height > maxPixels) return 'Use at most 16,000,000 pixels.'
  if (typeof background !== 'string' || !/^#[\da-f]{6}$/i.test(background)) {
    return 'Choose a six-digit hexadecimal background color.'
  }
  if (!Number.isFinite(scale) || scale < minScale || scale > maxScale) {
    return `Choose an artwork scale from ${minScale} to ${maxScale}.`
  }
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > maxPosition || Math.abs(y) > maxPosition) {
    return 'Use horizontal and vertical positions from −50% to 50%.'
  }
  return null
}

function exportScene(art: ArtworkExport): ArtworkExport {
  const error = validateWallpaper(art.options)
  if (error) throw new RangeError(error)
  const validation = validateConfig(art.config)
  if (!validation.ok) throw new RangeError(validation.error)

  const config = validation.value
  const plan = createSamplingPlan(config)
  if (art.plan.samplesPerRevolution !== plan.samplesPerRevolution ||
      art.plan.totalSteps !== plan.totalSteps ||
      art.plan.cycleSteps !== plan.cycleSteps) {
    throw new RangeError('Artwork samples do not match the current curve.')
  }

  const { start, end } = art.range
  const retention = plan.maxRetainedOrbits * plan.samplesPerRevolution
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start ||
      end - start + 1 > curveLimits.maxSamples ||
      (plan.totalSteps === null ? end - start > retention : end > plan.totalSteps)) {
    throw new RangeError('The chosen artwork range is outside the available samples.')
  }

  return {
    config: { ...config, appearance: { ...config.appearance, grid: false, geometry: false, tracingPoint: false } },
    plan,
    range: { start, end },
    options: { ...art.options, background: art.options.background.toLowerCase() },
  }
}

function prepareSurface(canvas: HTMLCanvasElement, size: SurfaceSize, background: string) {
  canvas.width = Math.max(1, Math.round(size.width))
  canvas.height = Math.max(1, Math.round(size.height))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser could not allocate the artwork canvas. Try a smaller size.')

  // Keep placement in exact logical proportions even when the preview backing
  // dimensions need rounding. On export these factors are both exactly 1.
  context.setTransform(canvas.width / size.width, 0, 0, canvas.height / size.height, 0, 0)
  context.fillStyle = background
  context.fillRect(0, 0, size.width, size.height)
  return context
}

export function paintWallpaperPreview(canvas: HTMLCanvasElement, art: ArtworkExport, maxSide = 720) {
  const { config, plan, range, options } = exportScene(art)
  if (!Number.isSafeInteger(maxSide) || maxSide < 1 || maxSide > wallpaperLimits.maxDimension) {
    throw new RangeError('The preview size is outside the supported range.')
  }

  const factor = Math.min(1, maxSide / Math.max(options.width, options.height))
  const size = { width: options.width * factor, height: options.height * factor }
  const context = prepareSurface(canvas, size, options.background)
  const transform = createTransform(config, size, options)
  paintTrail(context, config, plan, range, transform, minStrokeWidth * factor)
}

function* trailBatches({ config, plan, range }: ArtworkExport): Generator<SampleRange> {
  let start = range.start
  let paths = 0
  for (const chunk of strokeChunks(config, plan, range)) {
    paths++
    if (chunk.end - start >= batchSteps || paths >= batchPaths) {
      yield { start, end: chunk.end }
      start = chunk.end
      paths = 0
    }
  }
  if (start < range.end) yield { start, end: range.end }
}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Export canceled.', 'AbortError')
}

async function yieldToBrowser(signal?: AbortSignal) {
  await new Promise<void>(resolve => setTimeout(resolve, 0))
  checkAbort(signal)
}

function encodePng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('The browser could not encode the image. Try a smaller size.'))
    }, 'image/png')
  })
}

export async function exportPng(art: ArtworkExport, signal?: AbortSignal): Promise<Blob> {
  checkAbort(signal)
  const scene = exportScene(art)
  const { config, plan, options, range } = scene
  const canvas = document.createElement('canvas')

  try {
    const context = prepareSurface(canvas, options, options.background)
    const transform = createTransform(config, options, options)
    for (const batch of trailBatches(scene)) {
      paintTrail(context, config, plan, batch, transform, minStrokeWidth)
      if (batch.end < range.end) await yieldToBrowser(signal)
    }

    checkAbort(signal)
    const blob = await encodePng(canvas)
    checkAbort(signal)
    return blob
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

function xmlAttribute(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
}

function svgColor(color: string) {
  return xmlAttribute(color.startsWith('hsl(') ? color.replaceAll(' ', ', ') : color)
}

function coordinate(value: number) {
  return Number(value.toFixed(4))
}

export async function exportSvg(art: ArtworkExport, signal?: AbortSignal): Promise<Blob> {
  checkAbort(signal)
  const scene = exportScene(art)
  const { config, plan, options, range } = scene
  const { width, height, background } = options
  const transform = createTransform(config, options, options)
  const lineWidth = Math.max(minStrokeWidth, config.appearance.lineWidth * transform.unit)
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${xmlAttribute(background)}"/>`,
    `<g fill="none" stroke-width="${coordinate(lineWidth)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${config.appearance.opacity}">`,
  ]

  for (const batch of trailBatches(scene)) {
    for (const chunk of strokeChunks(config, plan, batch)) {
      const path: string[] = []
      for (let sample = chunk.start; sample <= chunk.end; sample++) {
        const point = transform.point(pointAtSample(config, plan, sample))
        path.push(`${sample === chunk.start ? 'M' : 'L'}${coordinate(point.x)} ${coordinate(point.y)}`)
      }
      parts.push(`<path stroke="${svgColor(strokeColor(config, plan, chunk.start))}" d="${path.join(' ')}"/>`)
    }
    if (batch.end < range.end) await yieldToBrowser(signal)
  }
  checkAbort(signal)

  parts.push('</g></svg>')
  return new Blob(parts, { type: 'image/svg+xml' })
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  try {
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
