import { describe, expect, it } from 'vitest'
import { traceBresenham } from './algorithms/bresenham'
import { traceCohenSutherland } from './algorithms/cohenSutherland'
import { traceCyrusBeck } from './algorithms/cyrusBeck'
import { generateRadialLines, generateStringArt } from './algorithms/multiLine'
import { isValidQuadrilateral } from './algorithms/polygon'
import {
  featuredRasterizationPresets, isClipGridSize, isGridSize, lineClippingPresets,
  multiLinePresets, singleLinePresets,
} from './presets'
import { rasterShowcases } from './showcase'

function expectPointInGrid(point: { x: number; y: number }, grid: number) {
  expect(Number.isInteger(point.x) && point.x >= 0 && point.x < grid).toBe(true)
  expect(Number.isInteger(point.y) && point.y >= 0 && point.y < grid).toBe(true)
}

describe('curated rasterization presets', () => {
  it('defines each line preset once with in-range endpoints and deterministic integer traces', () => {
    expect(singleLinePresets).toHaveLength(8)
    expect(singleLinePresets.map(({ name }) => name)).toEqual([
      'The Staircase', 'The Perfect Line', 'One Pixel Difference', 'The Perfect Diagonal',
      'The Steep Climb', 'Going Down', 'Backwards', 'A Single Point',
    ])
    expect(new Set(singleLinePresets.map(({ id }) => id)).size).toBe(8)
    for (const preset of singleLinePresets) {
      expect(isGridSize(preset.grid)).toBe(true)
      expectPointInGrid(preset.a, preset.grid)
      expectPointInGrid(preset.b, preset.grid)
      expect(traceBresenham(preset.a, preset.b)).toEqual(traceBresenham(preset.a, preset.b))
    }
    expect(singleLinePresets[0]).toMatchObject({ a: { x: 2, y: 2 }, b: { x: 15, y: 7 } })
    expect(singleLinePresets[7]).toMatchObject({ a: { x: 8, y: 8 }, b: { x: 8, y: 8 } })
  })

  it('defines all requested Multi-Line Art configurations and deterministic bounded segments', () => {
    expect(multiLinePresets).toHaveLength(3)
    expect(multiLinePresets.map(({ name }) => name)).toEqual(['String Art', 'String Art (Corner)', 'Radial Lines'])
    expect(new Set(multiLinePresets.map(({ id }) => id)).size).toBe(3)
    for (const preset of multiLinePresets) {
      expect(isGridSize(preset.grid)).toBe(true)
      const segments = preset.mode === 'radial'
        ? generateRadialLines(preset.grid, preset.rays)
        : generateStringArt(preset.grid, preset.layout, preset.lines)
      const repeat = preset.mode === 'radial'
        ? generateRadialLines(preset.grid, preset.rays)
        : generateStringArt(preset.grid, preset.layout, preset.lines)
      expect(segments).toEqual(repeat)
      for (const segment of segments) {
        expectPointInGrid(segment.a, preset.grid)
        expectPointInGrid(segment.b, preset.grid)
        for (const pixel of segment.pixels) expectPointInGrid(pixel, preset.grid)
      }
    }
    expect(multiLinePresets[0]).toMatchObject({ grid: 64, mode: 'string-art', layout: 'four-quadrant', lines: 12, palette: 'blue-amber' })
    expect(multiLinePresets[2]).toMatchObject({ grid: 64, mode: 'radial', rays: 16, palette: 'spectrum' })
  })

  it('defines ten bounded clipping presets with valid Freeform polygons and deterministic traces', () => {
    expect(lineClippingPresets).toHaveLength(10)
    expect(new Set(lineClippingPresets.map(({ id }) => id)).size).toBe(10)
    for (const preset of lineClippingPresets) {
      expect(isClipGridSize(preset.grid)).toBe(true)
      expectPointInGrid(preset.a, preset.grid)
      expectPointInGrid(preset.b, preset.grid)
      if (preset.mode === 'rectangle') {
        expect(preset.rect.xMin).toBeGreaterThanOrEqual(0)
        expect(preset.rect.yMin).toBeGreaterThanOrEqual(0)
        expect(preset.rect.xMax).toBeLessThan(preset.grid)
        expect(preset.rect.yMax).toBeLessThan(preset.grid)
        expect(traceCohenSutherland(preset.a, preset.b, preset.rect)).toEqual(
          traceCohenSutherland(preset.a, preset.b, preset.rect),
        )
      } else {
        expect(isValidQuadrilateral(preset.poly, preset.grid)).toBe(true)
        for (const point of preset.poly) expectPointInGrid(point, preset.grid)
        expect(traceCyrusBeck(preset.a, preset.b, preset.poly)).toEqual(
          traceCyrusBeck(preset.a, preset.b, preset.poly),
        )
      }
    }
    expect(lineClippingPresets.slice(0, 5).map(({ mode }) => mode)).toEqual(Array(5).fill('rectangle'))
    expect(lineClippingPresets.slice(5).map(({ mode }) => mode)).toEqual(Array(5).fill('freeform'))
  })

  it('reuses the exact featured preset configurations at canonical workbench links', () => {
    expect(featuredRasterizationPresets).toHaveLength(2)
    expect(featuredRasterizationPresets.map(({ name }) => name)).toEqual(['String Art', 'Trapezoid Clip'])
    expect(featuredRasterizationPresets[0].preset).toBe(multiLinePresets[0])
    expect(featuredRasterizationPresets[1].preset).toBe(lineClippingPresets[5])
    expect(featuredRasterizationPresets[0].href).toBe(
      '/rasterization/line-drawing?mode=string-art&grid=64&layout=four-quadrant&lines=12&palette=blue-amber',
    )
    expect(featuredRasterizationPresets[1].href).toBe(
      '/rasterization/line-clipping?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,21,25,11,25',
    )
  })

  it('builds showcase scenes from the featured links with domain-specific settings', () => {
    const [stringArt, trapezoid] = rasterShowcases
    expect(stringArt.scene).toMatchObject({
      mode: 'string-art', grid: 64, layout: 'four-quadrant', lines: 12, palette: 'blue-amber',
      gridLines: true, coords: true, maxStep: 48,
    })
    expect(stringArt.stepsPerSecond).toBe(10)
    expect(stringArt.settings).toEqual([
      { label: 'Grid', value: '64 × 64' },
      { label: 'Layout', value: 'Four quadrants' },
      { label: 'Lines per axis', value: '12' },
      { label: 'Segments', value: '48' },
    ])

    const preset = lineClippingPresets[5]
    expect(trapezoid.scene).toMatchObject({
      mode: 'freeform', grid: 32, a: preset.a, b: preset.b, poly: preset.poly,
      gridLines: true, coords: true, rasterization: false,
    })
    expect(trapezoid.scene.maxStep).toBe(5)
    expect(trapezoid.stepsPerSecond).toBe(0.9)
    expect(trapezoid.settings).toEqual([
      { label: 'Algorithm', value: 'Cyrus–Beck' },
      { label: 'Grid', value: '32 × 32' },
      { label: 'Segment', value: '(3, 13) → (29, 21)' },
      { label: 'Visible t', value: '[0.22, 0.74]' },
    ])
  })
})
