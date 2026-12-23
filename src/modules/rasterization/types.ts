export type ClipGridSize = 16 | 32 | 64
export type GridSize = ClipGridSize | 128 | 256
export type Point = { x: number; y: number }
export type Segment = { a: Point; b: Point }
export type StringArtLayout = 'four-quadrant' | 'corner'
export type Palette = 'accent' | 'blue-amber' | 'spectrum'
export type Quadrilateral = readonly [Point, Point, Point, Point]
export type Rectangle = { xMin: number; yMin: number; xMax: number; yMax: number }
