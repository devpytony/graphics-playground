import type { GridSize, Point, Quadrilateral } from '../types'

export type GridViewport = ReturnType<typeof createGridViewport>

export function createGridViewport(grid: GridSize, width: number, height: number, dpr: number) {
  if (![width, height, dpr].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('The canvas dimensions and pixel ratio must be positive and finite.')
  }

  // Keep projection, pointer input and target radii in CSS pixels, even on a Retina display.
  const density = Math.min(dpr, 2.5, Math.sqrt(4_000_000 / (width * height)))
  const pixelWidth = Math.max(1, Math.round(width * density))
  const pixelHeight = Math.max(1, Math.round(height * density))
  const shortSide = Math.min(width, height)
  const margin = Math.min(30, shortSide * 0.1)
  const side = shortSide - 2 * margin
  const left = (width - side) / 2
  const top = (height - side) / 2
  const cell = side / grid
  const lineInterval = grid === 256 ? 16 : grid === 128 ? 8 : 1
  const majorInterval = grid === 64 ? 8 : lineInterval
  const labelInterval = grid === 16 ? (width < 360 ? 4 : 2) : Math.max(8, grid / 8)

  function project({ x, y }: Point): Point {
    return { x: left + (x + 0.5) * cell, y: top + (grid - y - 0.5) * cell }
  }

  function unproject({ x, y }: Point): Point {
    return { x: (x - left) / cell - 0.5, y: grid - (y - top) / cell - 0.5 }
  }

  function snap(pointer: Point): Point {
    const { x, y } = unproject(pointer)
    const index = (value: number) => Math.max(0, Math.min(grid - 1, Math.round(value)))
    return { x: index(x), y: index(y) }
  }

  function hitHandle(pointer: Point, handles: readonly Point[]): number | null {
    let nearest: number | null = null
    let distance = 22
    handles.forEach((handle, index) => {
      const { x, y } = project(handle)
      const next = Math.hypot(x - pointer.x, y - pointer.y)
      if (next <= distance && (nearest === null || next < distance)) {
        nearest = index
        distance = next
      }
    })
    return nearest
  }

  function hitWindow(pointer: Point, vertices: Quadrilateral) {
    const { x, y } = unproject(pointer)
    return vertices.every((a, index) => {
      const b = vertices[(index + 1) % vertices.length]
      return (b.x - a.x) * (y - a.y) >= (b.y - a.y) * (x - a.x)
    })
  }

  return {
    grid, width, height, pixelWidth, pixelHeight, left, top, side, cell,
    lineInterval, majorInterval, labelInterval, project, unproject, snap, hitHandle, hitWindow,
  }
}
