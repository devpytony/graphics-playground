import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  framingCamera, previewSize, renderFractalPng, paintFractalPreview, validateFractalWallpaper, wallpaperFilename,
  wallpaperLimits, wallpaperSizes, type FractalFrame,
} from './fractalWallpaper'

const frame: FractalFrame = {
  scene: {
    set: 'julia', camera: { cx: 0, cy: 0, zoom: 1 }, c: { re: -0.8, im: 0.156 }, maxIter: 40, precision: 'f64', smooth: true,
  },
  coloring: { mode: 'smooth', palette: 'ember', shift: 0, interior: '#0c121a' },
  viewAspect: 0.75,
}

/** Records canvas sizes and painted pixels in place of a browser canvas. */
function fakeCanvas() {
  const sizes: [number, number][] = []
  const painted: Uint8ClampedArray[] = []
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }) => {
        sizes.push([canvas.width, canvas.height])
        painted.push(image.data)
      },
    }),
    toBlob: (callback: (blob: Blob) => void, type: string) => callback(new Blob(['png'], { type })),
  }
  return { canvas: canvas as unknown as HTMLCanvasElement, sizes, painted }
}

afterEach(() => vi.unstubAllGlobals())

it('reuses the device profiles and limits', () => {
  expect(wallpaperSizes.Phone).toEqual({ width: 1290, height: 2796 })
  expect(wallpaperLimits).toMatchObject({ maxDimension: 4096, maxPixels: 16_000_000 })
  for (const size of Object.values(wallpaperSizes)) expect(validateFractalWallpaper(size)).toBeNull()
})

it.each([
  [{ width: 4097, height: 100 }, /4,096/],
  [{ width: 4096, height: 4000 }, /16,000,000/],
  [{ width: 0, height: 100 }, /whole numbers/],
  [{ width: 100.5, height: 100 }, /whole numbers/],
])('rejects %o', (size, message) => {
  expect(validateFractalWallpaper(size)).toMatch(message)
})

it('contains the on-screen view at every output aspect ratio', () => {
  const camera = { cx: 1, cy: 2, zoom: 10 }
  // Wider output than the 4:3 view: zoom out until the view height fits.
  expect(framingCamera(camera, 0.75, 9 / 16)).toEqual({ cx: 1, cy: 2, zoom: 7.5 })
  // Taller output: the view width already fits.
  expect(framingCamera(camera, 0.75, 2)).toEqual(camera)
  expect(previewSize(wallpaperSizes.Desktop)).toEqual({ width: 720, height: 405 })
})

it('renders a PNG at exactly the requested size and releases the canvas', async () => {
  const fake = fakeCanvas()
  vi.stubGlobal('document', { createElement: () => fake.canvas })
  const progress: number[] = []
  const blob = await renderFractalPng(frame, { width: 64, height: 300 }, { onProgress: fraction => progress.push(fraction) })
  expect(blob.type).toBe('image/png')
  expect(fake.sizes).toEqual([[64, 300]])
  expect(fake.painted[0].every((value, index) => index % 4 !== 3 || value === 255)).toBe(true)
  expect(progress.at(-1)).toBe(1)
  expect([fake.canvas.width, fake.canvas.height]).toEqual([0, 0])
  expect(wallpaperFilename(frame)).toBe('fractal-julia.png')
})

describe('cancellation and validation', () => {
  it('rejects oversized exports before rendering and aborts mid-render', async () => {
    const fake = fakeCanvas()
    vi.stubGlobal('document', { createElement: () => fake.canvas })
    await expect(renderFractalPng(frame, { width: 5000, height: 10 })).rejects.toThrow(RangeError)
    const controller = new AbortController()
    const pending = renderFractalPng(
      { ...frame, scene: { ...frame.scene, maxIter: 5000 } }, { width: 600, height: 600 }, { signal: controller.signal },
    )
    setTimeout(() => controller.abort(), 5)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fake.sizes).toEqual([])
  })

  it('paints a scaled preview with the export framing', async () => {
    const fake = fakeCanvas()
    await paintFractalPreview(fake.canvas, frame, wallpaperSizes.Phone)
    expect(fake.sizes).toEqual([[332, 720]])
  })
})
