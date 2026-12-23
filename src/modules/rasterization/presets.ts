import type { ClipGridSize, GridSize, Palette, Point, Quadrilateral, Rectangle, StringArtLayout } from './types'

export interface SingleLinePreset {
  id: string
  name: string
  focus: string
  grid: 16
  a: Point
  b: Point
}

export interface MultiLinePreset {
  id: string
  name: string
  grid: 32 | 64
  mode: 'string-art' | 'radial'
  layout?: StringArtLayout
  lines?: number
  rays?: number
  palette: Palette
}

export interface RectangleClipPreset {
  id: string
  name: string
  mode: 'rectangle'
  grid: 32
  a: Point
  b: Point
  rect: Rectangle
}

export interface FreeformClipPreset {
  id: string
  name: string
  mode: 'freeform'
  grid: 32
  a: Point
  b: Point
  poly: Quadrilateral
}

export type LineClippingPreset = RectangleClipPreset | FreeformClipPreset

export const singleLinePresets = [
  { id: 'staircase', name: 'The Staircase', focus: 'Shallow slope and alternating straight/diagonal steps', grid: 16, a: { x: 2, y: 2 }, b: { x: 15, y: 7 } },
  { id: 'perfect-line', name: 'The Perfect Line', focus: 'Horizontal line with zero vertical error', grid: 16, a: { x: 2, y: 4 }, b: { x: 15, y: 4 } },
  { id: 'one-pixel-difference', name: 'One Pixel Difference', focus: 'A one-cell endpoint move changes seven plotted cells', grid: 16, a: { x: 2, y: 4 }, b: { x: 15, y: 5 } },
  { id: 'perfect-diagonal', name: 'The Perfect Diagonal', focus: 'Forty-five-degree line with a diagonal decision on every step', grid: 16, a: { x: 2, y: 2 }, b: { x: 13, y: 13 } },
  { id: 'steep-climb', name: 'The Steep Climb', focus: 'Steep slope with Y as the major axis', grid: 16, a: { x: 5, y: 1 }, b: { x: 10, y: 14 } },
  { id: 'going-down', name: 'Going Down', focus: 'Negative slope in the forward direction', grid: 16, a: { x: 2, y: 13 }, b: { x: 14, y: 4 } },
  { id: 'backwards', name: 'Backwards', focus: 'Right-to-left traversal with both coordinates decreasing', grid: 16, a: { x: 14, y: 11 }, b: { x: 2, y: 4 } },
  { id: 'single-point', name: 'A Single Point', focus: 'Degenerate one-cell segment', grid: 16, a: { x: 8, y: 8 }, b: { x: 8, y: 8 } },
] as const satisfies readonly SingleLinePreset[]

export const multiLinePresets = [
  { id: 'string-art', name: 'String Art', grid: 64, mode: 'string-art', layout: 'four-quadrant', lines: 12, palette: 'blue-amber' },
  { id: 'string-art-corner', name: 'String Art (Corner)', grid: 32, mode: 'string-art', layout: 'corner', lines: 10, palette: 'accent' },
  { id: 'radial-lines', name: 'Radial Lines', grid: 64, mode: 'radial', rays: 16, palette: 'spectrum' },
] as const satisfies readonly MultiLinePreset[]

const defaultRectangle = { xMin: 8, yMin: 8, xMax: 24, yMax: 24 } as const

export const lineClippingPresets = [
  { id: 'clipped-both-outside', name: 'Clipped — Both Outside', mode: 'rectangle', grid: 32, a: { x: 3, y: 10 }, b: { x: 29, y: 23 }, rect: defaultRectangle },
  { id: 'inside-accepted', name: 'Inside (Accepted)', mode: 'rectangle', grid: 32, a: { x: 11, y: 12 }, b: { x: 21, y: 20 }, rect: defaultRectangle },
  { id: 'outside-rejected', name: 'Outside (Rejected)', mode: 'rectangle', grid: 32, a: { x: 3, y: 27 }, b: { x: 27, y: 29 }, rect: defaultRectangle },
  { id: 'one-endpoint-outside', name: 'One Endpoint Outside', mode: 'rectangle', grid: 32, a: { x: 14, y: 15 }, b: { x: 29, y: 24 }, rect: defaultRectangle },
  { id: 'both-outside-misses', name: 'Both Outside — Misses Window', mode: 'rectangle', grid: 32, a: { x: 3, y: 20 }, b: { x: 12, y: 29 }, rect: defaultRectangle },
  { id: 'trapezoid', name: 'Trapezoid', mode: 'freeform', grid: 32, a: { x: 3, y: 13 }, b: { x: 29, y: 21 }, poly: [{ x: 7, y: 7 }, { x: 25, y: 7 }, { x: 21, y: 25 }, { x: 11, y: 25 }] },
  { id: 'freeform-rectangle', name: 'Rectangle', mode: 'freeform', grid: 32, a: { x: 3, y: 10 }, b: { x: 29, y: 23 }, poly: [{ x: 8, y: 8 }, { x: 24, y: 8 }, { x: 24, y: 24 }, { x: 8, y: 24 }] },
  { id: 'parallelogram', name: 'Parallelogram', mode: 'freeform', grid: 32, a: { x: 3, y: 20 }, b: { x: 29, y: 12 }, poly: [{ x: 6, y: 8 }, { x: 21, y: 8 }, { x: 26, y: 24 }, { x: 11, y: 24 }] },
  { id: 'diamond', name: 'Diamond', mode: 'freeform', grid: 32, a: { x: 4, y: 10 }, b: { x: 28, y: 22 }, poly: [{ x: 16, y: 5 }, { x: 27, y: 16 }, { x: 16, y: 27 }, { x: 5, y: 16 }] },
  { id: 'custom-quadrilateral', name: 'Custom Quadrilateral', mode: 'freeform', grid: 32, a: { x: 3, y: 18 }, b: { x: 29, y: 14 }, poly: [{ x: 7, y: 8 }, { x: 25, y: 6 }, { x: 23, y: 23 }, { x: 10, y: 26 }] },
] as const satisfies readonly LineClippingPreset[]

export interface FeaturedRasterizationPreset {
  id: string
  name: string
  category: 'Line Drawing' | 'Line Clipping'
  href: string
  preset: MultiLinePreset | FreeformClipPreset
}

export const featuredRasterizationPresets: readonly FeaturedRasterizationPreset[] = [
  {
    id: 'string-art',
    name: 'String Art',
    category: 'Line Drawing',
    href: '/rasterization/line-drawing?mode=string-art&grid=64&layout=four-quadrant&lines=12&palette=blue-amber',
    preset: multiLinePresets[0],
  },
  {
    id: 'trapezoid-clip',
    name: 'Trapezoid Clip',
    category: 'Line Clipping',
    href: '/rasterization/line-clipping?mode=freeform&grid=32&a=3,13&b=29,21&poly=7,7,25,7,21,25,11,25',
    preset: lineClippingPresets[5],
  },
]

export function isGridSize(value: number): value is GridSize {
  return value === 16 || value === 32 || value === 64 || value === 128 || value === 256
}

export function isClipGridSize(value: number): value is ClipGridSize {
  return value === 16 || value === 32 || value === 64
}
