import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSamplingPlan } from '../../modules/curves/algorithms/sampling'
import { defaultConfig } from '../../modules/curves/config'
import {
  exportPng,
  exportSvg,
  paintWallpaperPreview,
  validateWallpaper,
  wallpaperSizes,
  type ArtworkExport,
  type WallpaperOptions,
} from './wallpaper'

function makeArtwork(): ArtworkExport {
  const config = defaultConfig('epitrochoid')
  config.appearance.glow = true
  config.appearance.geometry = true
  config.appearance.grid = true
  const plan = createSamplingPlan(config)
  return {
    config,
    plan,
    range: { start: 7, end: 809 },
    options: { width: 1180, height: 720, background: '#203040', scale: 1.2, x: .1, y: -.2 },
  }
}

function fakeCanvas(stroke = vi.fn()) {
  const context = {
    lineWidth: 0,
    shadowBlur: 0,
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn<(x: number, y: number) => void>(),
    lineTo: vi.fn(),
    stroke,
  }
  const getContext = vi.fn(() => {
    sizes.push([canvas.width, canvas.height])
    return context
  })
  const sizes: [number, number][] = []
  const toBlob = vi.fn((callback: BlobCallback, mime: string) => callback(new Blob(['png'], { type: mime })))
  const canvas = { width: 0, height: 0, getContext, toBlob } as unknown as HTMLCanvasElement
  return { canvas, context, sizes, toBlob }
}

afterEach(() => vi.unstubAllGlobals())

describe('wallpaper options', () => {
  const base = makeArtwork().options

  it('accepts the preset dimensions and the bounds of the custom range', () => {
    expect(wallpaperSizes).toEqual({
      Phone: { width: 1290, height: 2796 },
      Tablet: { width: 2360, height: 1640 },
      Desktop: { width: 3840, height: 2160 },
      Square: { width: 2160, height: 2160 },
    })
    for (const size of Object.values(wallpaperSizes)) {
      expect(validateWallpaper({ ...base, ...size })).toBeNull()
    }
    expect(validateWallpaper({ ...base, width: 4096, height: 1, scale: .25, x: -.5, y: .5 })).toBeNull()
    expect(validateWallpaper({ ...base, width: 4000, height: 4000, scale: 5 })).toBeNull()
  })

  it.each<Partial<WallpaperOptions>>([
    { width: 0 },
    { width: 4097 },
    { width: 4000, height: 4001 },
    { height: 1.5 },
    { height: Infinity },
    { background: '#fff" onload="alert(1)' },
    { scale: .249 },
    { scale: 5.001 },
    { x: Number.NaN },
    { y: -.51 },
  ])('rejects unsupported wallpaper options %j', overrides => {
    expect(validateWallpaper({ ...base, ...overrides })).toEqual(expect.any(String))
  })
})

describe('wallpaper rendering', () => {
  it('matches PNG placement, glow, stroke widths, and chunk boundaries in a scaled preview', async () => {
    const art = makeArtwork()
    art.config.appearance.lineWidth = .25
    const preview = fakeCanvas()
    paintWallpaperPreview(preview.canvas, art, 590)
    expect(preview.sizes).toEqual([[590, 360]])

    const png = fakeCanvas()
    vi.stubGlobal('document', { createElement: () => png.canvas })
    const image = await exportPng(art)
    expect(image.type).toBe('image/png')
    expect(png.sizes).toEqual([[1180, 720]])
    expect([png.canvas.width, png.canvas.height]).toEqual([0, 0])
    expect(preview.context.lineWidth * 2).toBeCloseTo(png.context.lineWidth, 10)
    expect(preview.context.shadowBlur * 2).toBeCloseTo(png.context.shadowBlur, 10)

    const previewStarts = preview.context.moveTo.mock.calls
    const fullStarts = png.context.moveTo.mock.calls
    expect(previewStarts.length).toBeGreaterThan(48)
    expect(previewStarts.length).toBe(fullStarts.length)
    previewStarts.forEach(([x, y], i) => {
      expect(x * 2).toBeCloseTo(fullStarts[i][0], 9)
      expect(y * 2).toBeCloseTo(fullStarts[i][1], 9)
    })
  })

  it('exports sized SVG shapes with the retained palette, line style, and no raster effects', async () => {
    const art = makeArtwork()
    art.config.appearance.mode = 'per-revolution'
    art.config.appearance.opacity = .6
    const blob = await exportSvg(art)
    const svg = await blob.text()

    expect(blob.type).toBe('image/svg+xml')
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="1180" height="720" viewBox="0 0 1180 720">')
    expect(svg).toContain('<rect width="1180" height="720" fill="#203040"/>')
    expect(svg).toContain('stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.6"')
    expect(svg).toMatch(/<path stroke="hsl\(-?[\d.]+, 85%, 68%\)" d="M[\d.-]+ [\d.-]+ L/)
    expect(new Set([...svg.matchAll(/stroke="([^"]+)"/g)].map(match => match[1])).size).toBe(2)
    expect(svg).not.toMatch(/<filter|<circle|<script|<image/)
    expect(svg).toMatch(/<\/svg>$/)
  })

  it('exports a background-only preview and SVG when the animation range is empty', async () => {
    const art = makeArtwork()
    art.range = { start: 0, end: 0 }
    const preview = fakeCanvas()
    paintWallpaperPreview(preview.canvas, art)

    expect(preview.context.fillRect).toHaveBeenCalledTimes(1)
    expect(preview.context.stroke).not.toHaveBeenCalled()
    expect(await (await exportSvg(art)).text()).not.toContain('<path')
  })

  it('validates finite and infinite range bounds before allocating a canvas', async () => {
    const allocate = vi.fn()
    vi.stubGlobal('document', { createElement: allocate })
    const art = makeArtwork()

    await expect(exportPng({ ...art, range: { start: 0, end: art.plan.totalSteps! + 1 } }))
      .rejects.toThrow('outside the available samples')
    await expect(exportPng({ ...art, plan: { ...art.plan, samplesPerRevolution: -1 } }))
      .rejects.toThrow('do not match the current curve')

    art.config.duration.mode = 'infinite'
    art.plan = createSamplingPlan(art.config)
    const excess = art.plan.samplesPerRevolution * art.plan.maxRetainedOrbits + 1
    await expect(exportPng({ ...art, range: { start: 10_000, end: 10_000 + excess } }))
      .rejects.toThrow('outside the available samples')
    expect(allocate).not.toHaveBeenCalled()
  })
})

describe('wallpaper cancellation', () => {
  it('honors an existing cancellation before allocation in either format', async () => {
    const allocate = vi.fn()
    vi.stubGlobal('document', { createElement: allocate })
    const controller = new AbortController()
    controller.abort()
    const art = makeArtwork()

    await expect(exportPng(art, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(exportSvg(art, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(allocate).not.toHaveBeenCalled()
  })

  it('cancels a PNG between batches, releases the canvas buffer, and avoids encoding', async () => {
    const controller = new AbortController()
    const png = fakeCanvas(vi.fn(() => controller.abort()))
    vi.stubGlobal('document', { createElement: () => png.canvas })

    await expect(exportPng(makeArtwork(), controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(png.toBlob).not.toHaveBeenCalled()
    expect([png.canvas.width, png.canvas.height]).toEqual([0, 0])
  })

  it('yields during a long SVG export so an in-flight cancellation can take effect', async () => {
    const controller = new AbortController()
    const svg = exportSvg(makeArtwork(), controller.signal)
    controller.abort()
    await expect(svg).rejects.toMatchObject({ name: 'AbortError' })
  })
})
