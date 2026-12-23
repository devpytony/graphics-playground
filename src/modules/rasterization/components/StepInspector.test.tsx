import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createRasterScene } from '../rendering/scene'
import { defaultLineClippingShareConfig, defaultLineDrawingShareConfig, type RasterizationShareConfig } from '../sharing'
import { StepInspector } from './StepInspector'

function inspect(config: RasterizationShareConfig, index?: number) {
  const scene = createRasterScene(config)
  return renderToStaticMarkup(<StepInspector scene={scene} step={index ?? scene.maxStep} />)
}

describe('rasterization step explanations', () => {
  it('separates the previous choice from neutral predictions and hides off-grid candidates', () => {
    const config = defaultLineDrawingShareConfig()
    const first = inspect(config, 0)
    expect(first).toContain('A = (2, 2)')
    expect(first).toContain('E (3, 2) vs NE (3, 3)')
    expect(first).not.toContain('new d')
    expect(inspect(config, 2)).toContain('d = +7 ≥ 0 → diagonal to (4, 3); new d = -9')
    const edge = inspect({ ...config, a: { x: 2, y: 14 }, b: { x: 15, y: 15 } }, 7)
    expect(edge).toContain('E (10, 15)')
    expect(edge).not.toContain('(10, 16)')
    expect(inspect({ ...config, b: config.a })).toContain('No diagonal choice')
  })

  it('starts art at zero segments and identifies the first segment only after advancing', () => {
    const config = { mode: 'radial', grid: 64, rays: 16, palette: 'spectrum', gridLines: true, coords: true } as const
    expect(inspect(config, 0)).toContain('No segments drawn')
    expect(inspect(config, 1)).toContain('(32, 32) → (60, 32)')
  })

  it('reports the intermediate miss before the shared-bit rejection, without a visible result', () => {
    const config = { ...defaultLineClippingShareConfig(), a: { x: 3, y: 20 }, b: { x: 12, y: 29 } }
    expect(inspect(config, 1)).toContain('Clip A against left at (8.00, 25.00)')
    expect(inspect(config)).toContain('A 1000 · B 1000')
    expect(inspect(config)).toContain('Rejected')
    expect(inspect(config)).not.toContain('Visible segment')
  })

  it('distinguishes exact trapezoid hits from rounded pixels and reports the active edge', () => {
    const config = {
      mode: 'freeform', grid: 32, a: { x: 3, y: 13 }, b: { x: 29, y: 21 },
      poly: [{ x: 7, y: 7 }, { x: 25, y: 7 }, { x: 21, y: 25 }, { x: 11, y: 25 }],
      rasterization: true, gridLines: true, coords: true,
    } as const
    expect(inspect(config, 2)).toContain('E1: Leaving · t = 0.7440')
    expect(inspect(config, 2)).toContain('Inward normal (-18, -4)')
    expect(inspect(config)).toContain('(8.72, 14.76) → (22.34, 18.95)')
    expect(inspect(config)).toContain('Rasterized: (9, 15) → (22, 19)')
  })
})
