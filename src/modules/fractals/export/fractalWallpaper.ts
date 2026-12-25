/* PNG wallpaper rendering for one locked Mandelbrot or Julia frame, reusing the app's device profiles and limits. */
import { downloadBlob, wallpaperLimits, wallpaperSizes } from '../../../core/export/wallpaper'
import { colorize } from '../engine/palettes'
import { renderFrame, type WorkerLike } from '../engine/workerClient'
import type { Camera, Coloring, EscapeScene, FrameSize } from '../types'

export { downloadBlob, wallpaperLimits, wallpaperSizes }

export const PREVIEW_MAX_SIDE = 720

export interface FractalFrame {
  scene: EscapeScene
  coloring: Coloring
  /** Height ÷ width of the on-screen view, which the export must contain. */
  viewAspect: number
}

export function validateFractalWallpaper({ width, height }: FrameSize): string | null {
  const { maxDimension, maxPixels } = wallpaperLimits
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > maxDimension || height > maxDimension) {
    return `Width and height must be whole numbers from 1 to ${maxDimension.toLocaleString('en-US')} pixels.`
  }
  if (width * height > maxPixels) return `Use at most ${maxPixels.toLocaleString('en-US')} pixels.`
  return null
}

/** Keeps the centre and widens the frame just enough to contain the whole on-screen view at the new aspect ratio. */
export function framingCamera(camera: Camera, viewAspect: number, outputAspect: number): Camera {
  return { ...camera, zoom: camera.zoom * Math.min(1, outputAspect / viewAspect) }
}

export function wallpaperScene(frame: FractalFrame, size: FrameSize): EscapeScene {
  return { ...frame.scene, camera: framingCamera(frame.scene.camera, frame.viewAspect, size.height / size.width) }
}

export function wallpaperFilename(frame: FractalFrame): string {
  return `fractal-${frame.scene.set}.png`
}

export function previewSize({ width, height }: FrameSize, maxSide = PREVIEW_MAX_SIDE): FrameSize {
  const factor = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) }
}

interface RenderOptions {
  signal?: AbortSignal
  onProgress?: (fraction: number) => void
  createWorker?: () => WorkerLike | null
}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Export canceled.', 'AbortError')
}

const nextTask = () => new Promise<void>(resolve => setTimeout(resolve, 0))

/** Renders an already framed scene into `canvas` at exactly `size` pixels, without overlays or watermarks. */
async function paintScene(canvas: HTMLCanvasElement, scene: EscapeScene, coloring: Coloring, size: FrameSize, options: RenderOptions) {
  const { signal, onProgress, createWorker } = options
  const pass = await renderFrame(scene, size, { signal, createWorker, onProgress: fraction => onProgress?.(fraction * 0.9) })
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser could not allocate the artwork canvas. Try a smaller size.')
  const image = context.createImageData(size.width, size.height)
  const bandRows = 256
  for (let row = 0; row < size.height; row += bandRows) {
    await nextTask()
    checkAbort(signal)
    const start = row * size.width
    const end = Math.min(size.height, row + bandRows) * size.width
    colorize(pass.values.subarray(start, end), image.data.subarray(start * 4, end * 4), coloring)
  }
  context.putImageData(image, 0, 0)
  onProgress?.(0.95)
}

function requireValid(size: FrameSize) {
  const error = validateFractalWallpaper(size)
  if (error) throw new RangeError(error)
}

/** A scaled-down render with exactly the framing of the export at `size`. */
export async function paintFractalPreview(
  canvas: HTMLCanvasElement, frame: FractalFrame, size: FrameSize, options: RenderOptions = {},
): Promise<void> {
  requireValid(size)
  await paintScene(canvas, wallpaperScene(frame, size), frame.coloring, previewSize(size), options)
}

export async function renderFractalPng(frame: FractalFrame, size: FrameSize, options: RenderOptions = {}): Promise<Blob> {
  checkAbort(options.signal)
  requireValid(size)
  const canvas = document.createElement('canvas')
  try {
    await paintScene(canvas, wallpaperScene(frame, size), frame.coloring, size, options)
    checkAbort(options.signal)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      value => value ? resolve(value) : reject(new Error('The browser could not encode the image. Try a smaller size.')),
      'image/png',
    ))
    checkAbort(options.signal)
    options.onProgress?.(1)
    return blob
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
