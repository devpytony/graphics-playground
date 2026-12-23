import { describe, expect, it } from 'vitest'
import { createGridViewport } from './gridViewport'

describe('cell-centered grid viewport', () => {
  it('centers an undistorted y-up square inside a wide desktop stage', () => {
    const view = createGridViewport(16, 800, 396, 2)
    expect(view.project({ x: 0, y: 0 })).toEqual({ x: 242.5, y: 355.5 })
    expect(view.project({ x: 15, y: 15 })).toEqual({ x: 557.5, y: 40.5 })
    expect(view.project({ x: 7.5, y: 7.5 })).toEqual({ x: 400, y: 198 })
    expect(view.pixelWidth).toBe(1600)
    expect(view.pixelHeight).toBe(792)
  })

  it.each([16, 32, 64, 128, 256] as const)('round-trips centers on a %i-cell grid across DPRs', grid => {
    for (const dpr of [1, 1.25, 2, 3]) {
      const view = createGridViewport(grid, 273.5, 400, dpr)
      for (let i = 0; i < grid; i++) {
        const point = { x: i, y: grid - 1 - i }
        expect(view.snap(view.project(point))).toEqual(point)
      }
      const hit = view.unproject(view.project({ x: 8, y: 15.33 }))
      expect(hit.x).toBeCloseTo(8, 12)
      expect(hit.y).toBeCloseTo(15.33, 12)
    }
  })

  it('snaps to the nearest cell and clamps drags beyond each edge', () => {
    const view = createGridViewport(16, 380, 380, 1)
    expect(view.snap(view.project({ x: 4.49, y: 9.51 }))).toEqual({ x: 4, y: 10 })
    expect(view.snap({ x: -10, y: -10 })).toEqual({ x: 0, y: 15 })
    expect(view.snap({ x: 500, y: 500 })).toEqual({ x: 15, y: 0 })
  })

  it('selects the nearest overlapping handle within an inclusive 22 CSS pixel radius', () => {
    const handles = [{ x: 4, y: 4 }, { x: 5, y: 4 }]
    for (const dpr of [1, 2, 3]) {
      const view = createGridViewport(32, 380, 380, dpr)
      const { x, y } = view.project(handles[0])
      expect(view.hitHandle({ x, y: y + 22 }, handles)).toBe(0)
      expect(view.hitHandle({ x, y: y - 22.01 }, handles)).toBeNull()
      expect(view.hitHandle({ x: x + 8, y }, handles)).toBe(1)
      expect(view.hitHandle({ x: x + 5, y }, handles)).toBe(0)
    }
  })

  it('tests an unsnapped pointer against the actual window rather than its bounding box', () => {
    const view = createGridViewport(32, 380, 380, 2)
    const diamond = [{ x: 16, y: 5 }, { x: 27, y: 16 }, { x: 16, y: 27 }, { x: 5, y: 16 }] as const
    expect(view.hitWindow(view.project({ x: 16, y: 16 }), diamond)).toBe(true)
    expect(view.hitWindow(view.project({ x: 11, y: 10 }), diamond)).toBe(true)
    expect(view.hitWindow(view.project({ x: 11, y: 9.9 }), diamond)).toBe(false)
  })

  it.each([
    [16, 330, 1, 1, 4], [16, 800, 1, 1, 2], [32, 800, 1, 1, 8],
    [64, 800, 1, 8, 8], [128, 330, 8, 8, 16], [256, 330, 16, 16, 32],
  ] as const)('spaces lines and ticks for grid %i at %i CSS pixels', (grid, width, line, major, label) => {
    expect(createGridViewport(grid, width, 396, 2)).toMatchObject({
      lineInterval: line, majorInterval: major, labelInterval: label,
    })
  })

  it('limits fullscreen backing size without reducing pointer accuracy', () => {
    const view = createGridViewport(64, 4000, 4000, 3)
    expect(view.pixelWidth * view.pixelHeight).toBe(4_000_000)
    expect(view.snap({ x: 2001, y: 1999 })).toEqual({ x: 32, y: 32 })
    expect(() => createGridViewport(16, 0, 300, 2)).toThrow(RangeError)
  })
})
