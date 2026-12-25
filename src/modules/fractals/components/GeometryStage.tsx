import { useMemo } from 'react'
import { BARNSLEY_FERN, GRID_SIZES } from '../constants'
import { THEORETICAL_DIMENSION, boxDimension, occupiedBoxes, shapeGeometry, type BoxShape } from '../geometry/boxCounting'
import type { CoastlineContour } from '../geometry/coastlineData'
import { dividerWalk, type DividerWalk, type Point, type Richardson } from '../geometry/coastlines'
import { pascalOdd, polygonVertices, sierpinskiTriangles, type IfsRun } from '../geometry/ifs'
import { kochSnowflake } from '../geometry/koch'
import type { FrameSize } from '../types'
import { LABEL_HEIGHT, drawLabel, labelWidth } from './canvasText'
import { PaintCanvas } from './PaintCanvas'

export const COAST_COLORS = { georgia: '#ffc284', norway: '#d7bcff' } as const
export const VERTEX_COLORS = ['#85cefa', '#ffc284', '#d7bcff', '#6ee7b7', '#ffa4a4', '#e9edf2']

const MUTED = '#a4b5c8'
const AXIS = '#405267'

interface Bounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function boundsOf(points: readonly Point[]): Bounds {
  const xs = points.map(point => point[0])
  const ys = points.map(point => point[1])
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

/** Uniform scale that centres `bounds` inside the canvas; `+y` is up. */
function fit(bounds: Bounds, size: FrameSize, padding: number, scale?: number) {
  const k = scale ?? Math.min(
    (size.width - 2 * padding) / (bounds.maxX - bounds.minX || 1),
    (size.height - 2 * padding) / (bounds.maxY - bounds.minY || 1),
  )
  const offsetX = size.width / 2 - k * (bounds.minX + bounds.maxX) / 2
  const offsetY = size.height / 2 + k * (bounds.minY + bounds.maxY) / 2
  return { k, x: (value: number) => offsetX + k * value, y: (value: number) => offsetY - k * value }
}

function path(context: CanvasRenderingContext2D, points: readonly Point[], view: ReturnType<typeof fit>) {
  context.beginPath()
  points.forEach(([px, py], index) => {
    if (index === 0) context.moveTo(view.x(px), view.y(py))
    else context.lineTo(view.x(px), view.y(py))
  })
}

/* ---------------------------------------------------------------- Coastlines */

/** Kilometres spanned by the larger contour, so both maps share one scale. */
function sharedScale(contours: readonly CoastlineContour[], size: FrameSize, padding: number) {
  const bounds = contours.map(contour => boundsOf(contour.points))
  const width = Math.max(...bounds.map(box => box.maxX - box.minX))
  const height = Math.max(...bounds.map(box => box.maxY - box.minY))
  return Math.min((size.width - 2 * padding) / width, (size.height - 2 * padding) / height)
}

export function CoastMap({ contour, all, walk }: { contour: CoastlineContour; all: readonly CoastlineContour[]; walk: DividerWalk }) {
  const color = COAST_COLORS[contour.id]
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const padding = 22
    const view = fit(boundsOf(contour.points), size, padding, sharedScale(all, size, padding))
    context.strokeStyle = '#5e84a8'
    context.lineWidth = 1
    path(context, contour.points, view)
    context.stroke()

    context.strokeStyle = color
    context.lineWidth = 1.5
    path(context, walk.dividers, view)
    context.stroke()
    const [endX, endY] = contour.points[contour.points.length - 1]
    const [lastX, lastY] = walk.dividers[walk.dividers.length - 1]
    context.setLineDash([3, 3])
    context.beginPath()
    context.moveTo(view.x(lastX), view.y(lastY))
    context.lineTo(view.x(endX), view.y(endY))
    context.stroke()
    context.setLineDash([])
    context.fillStyle = color
    if (walk.dividers.length <= 160) {
      for (const [px, py] of walk.dividers) {
        context.beginPath()
        context.arc(view.x(px), view.y(py), 2.2, 0, 2 * Math.PI)
        context.fill()
      }
    }
    for (const [point, name] of [[contour.points[0], contour.from.name], [contour.points[contour.points.length - 1], contour.to.name]] as const) {
      context.fillStyle = '#e9edf2'
      context.beginPath()
      context.arc(view.x(point[0]), view.y(point[1]), 4, 0, 2 * Math.PI)
      context.fill()
      drawLabel(context, name, view.x(point[0]) + 6, view.y(point[1]) - 2, size)
    }
    const bar = 50 * view.k
    context.strokeStyle = MUTED
    context.beginPath()
    context.moveTo(8, size.height - 8)
    context.lineTo(8 + bar, size.height - 8)
    context.stroke()
    drawLabel(context, '50 km', 8, size.height - 12, size, MUTED)
  }
  return (
    <div className="fractal-coast">
      <PaintCanvas
        paint={paint}
        role="img"
        aria-label={`${contour.name} coastline from ${contour.from.name} to ${contour.to.name}: ${walk.steps} ruler steps of ${walk.rulerKm} km plus ${walk.remainderKm.toFixed(1)} km`}
        data-steps={walk.steps}
      />
      <p className="fractal-coast-label" style={{ color }}>{contour.name}<span> · {contour.region}</span></p>
    </div>
  )
}

export function RichardsonPlot({ series, ruler }: {
  series: readonly { contour: CoastlineContour; fit: Richardson; walk: DividerWalk }[]
  ruler: number
}) {
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const left = 40
    const right = size.width - 12
    const top = 12
    const bottom = size.height - 24
    const axisTitle = 'log L(s), km'
    const titleBottom = top + 14
    const titleRight = left + 4 + labelWidth(context, axisTitle)
    const xMin = Math.log(1 / 100)
    const xMax = Math.log(1 / 2)
    const values = series.flatMap(({ fit: richardson, walk }) => [walk.totalKm, ...richardson.samples.map(sample => sample.totalKm)])
    const yMin = Math.log(Math.min(...values) * 0.85)
    // The extra headroom keeps the fit labels off the finest-ruler data points.
    const yMax = Math.log(Math.max(...values) * 1.4)
    const x = (s: number) => left + (Math.log(1 / s) - xMin) / (xMax - xMin) * (right - left)
    const y = (length: number) => bottom - (Math.log(length) - yMin) / (yMax - yMin) * (bottom - top)
    context.strokeStyle = AXIS
    context.beginPath()
    context.moveTo(left, top)
    context.lineTo(left, bottom)
    context.lineTo(right, bottom)
    context.stroke()
    for (const s of [100, 25, 6, 2]) drawLabel(context, `${s} km`, x(s) - 14, size.height - 3, size, MUTED)
    for (const length of [250, 500, 1000, 2000]) {
      if (Math.log(length) > yMin && Math.log(length) < yMax) {
        drawLabel(context, String(length), 2, y(length) + 8, size, MUTED)
        context.strokeStyle = '#24364a'
        context.beginPath()
        context.moveTo(left, y(length))
        context.lineTo(right, y(length))
        context.stroke()
      }
    }
    context.setLineDash([3, 4])
    context.strokeStyle = MUTED
    context.beginPath()
    context.moveTo(x(ruler), top)
    context.lineTo(x(ruler), bottom)
    context.stroke()
    context.setLineDash([])
    for (const { contour, fit: richardson, walk } of series) {
      const color = COAST_COLORS[contour.id]
      // Fitted power law over the valid rulers.
      const line = (s: number) => Math.exp(richardson.intercept + richardson.slope * Math.log(1 / s))
      context.strokeStyle = color
      context.globalAlpha = 0.5
      context.setLineDash([6, 4])
      context.beginPath()
      context.moveTo(x(100), y(line(100)))
      context.lineTo(x(richardson.floorKm), y(line(richardson.floorKm)))
      context.stroke()
      context.setLineDash([])
      context.globalAlpha = 1
      for (const sample of richardson.samples) {
        context.beginPath()
        context.arc(x(sample.rulerKm), y(sample.totalKm), 3.5, 0, 2 * Math.PI)
        if (sample.valid) {
          context.fillStyle = color
          context.fill()
        } else {
          context.stroke()
        }
      }
      context.fillStyle = color
      context.fillRect(x(ruler) - 4, y(walk.totalKm) - 4, 8, 8)
      const labelY = Math.max(top + 18, y(line(4)) - 8)
      // A fit label level with the axis title starts after it.
      const minX = labelY - LABEL_HEIGHT < titleBottom ? titleRight : 0
      drawLabel(context, `${contour.name} D = ${richardson.dimension.toFixed(3)}`, right - 150, labelY, size, color, minX)
    }
    drawLabel(context, axisTitle, left + 4, titleBottom, size, MUTED)
  }
  return (
    <div className="fractal-canvas-box fractal-richardson">
      <PaintCanvas
        paint={paint}
        role="img"
        aria-label={`Richardson log-log plot: ${series.map(({ contour, fit: richardson }) => `${contour.name} dimension ${richardson.dimension.toFixed(3)}`).join(', ')}`}
        data-ruler={ruler}
      />
    </div>
  )
}

export function walkFor(contour: CoastlineContour, ruler: number) {
  return dividerWalk(contour.points, ruler)
}

/* ---------------------------------------------------------------- Koch & box counting */

export function KochCanvas({ iterations, label }: { iterations: number; label?: string }) {
  const outline = useMemo(() => kochSnowflake(iterations), [iterations])
  const previous = useMemo(() => iterations > 0 ? kochSnowflake(iterations - 1) : null, [iterations])
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    // Frame the limit shape so successive steps keep the same scale.
    const view = fit({ minX: 0, maxX: 1, minY: -0.29, maxY: 0.866 }, size, 18)
    path(context, outline, view)
    context.fillStyle = '#1b3648'
    context.fill()
    context.strokeStyle = '#85cefa'
    context.lineWidth = iterations > 3 ? 1 : 2
    context.stroke()
    if (previous) {
      context.strokeStyle = '#ffc28488'
      context.lineWidth = 1
      context.setLineDash([4, 4])
      path(context, previous, view)
      context.stroke()
      context.setLineDash([])
    }
  }
  return (
    <div className="fractal-canvas-box fractal-plane">
      <PaintCanvas paint={paint} role="img" aria-label={label ?? `Koch snowflake after ${iterations} iterations`} data-iterations={iterations} />
    </div>
  )
}

export function BoxCountingCanvas({ shape, grid }: { shape: BoxShape; grid: number }) {
  const occupied = useMemo(() => occupiedBoxes(shape, grid), [shape, grid])
  const count = useMemo(() => occupied.reduce((sum, flag) => sum + flag, 0), [occupied])
  const geometry = useMemo(() => shapeGeometry(shape), [shape])
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const view = fit({ minX: 0, maxX: 1, minY: 0, maxY: 1 }, size, 14)
    const cell = view.k / grid
    context.fillStyle = '#ffc28440'
    occupied.forEach((flag, index) => {
      if (!flag) return
      const column = index % grid
      const row = Math.floor(index / grid)
      context.fillRect(view.x(column / grid), view.y((row + 1) / grid), cell, cell)
    })
    context.strokeStyle = '#30435580'
    context.lineWidth = 1
    context.beginPath()
    for (let line = 0; line <= grid; line++) {
      context.moveTo(view.x(line / grid), view.y(0))
      context.lineTo(view.x(line / grid), view.y(1))
      context.moveTo(view.x(0), view.y(line / grid))
      context.lineTo(view.x(1), view.y(line / grid))
    }
    context.stroke()
    context.strokeStyle = '#85cefa'
    context.fillStyle = '#85cefacc'
    context.lineWidth = 1.5
    if (geometry.kind === 'segments') {
      path(context, geometry.points, view)
      context.stroke()
    } else if (geometry.kind === 'triangles') {
      for (const triangle of geometry.triangles) {
        path(context, triangle, view)
        context.fill()
      }
    } else {
      context.fillStyle = '#85cefa66'
      context.fillRect(view.x(geometry.min), view.y(geometry.max), view.k * (geometry.max - geometry.min), view.k * (geometry.max - geometry.min))
    }
  }
  return (
    <div className="fractal-canvas-box fractal-plane">
      <PaintCanvas paint={paint} role="img" aria-label={`Box counting: ${count} of ${grid * grid} cells occupied`} data-occupied={count} />
    </div>
  )
}

export function BoxPlot({ shape, grid }: { shape: BoxShape; grid: number }) {
  const result = boxDimension(shape)
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const left = 40
    const right = size.width - 12
    const top = 10
    const bottom = size.height - 22
    const maxCount = 64 * 64
    const x = (n: number) => left + (Math.log2(n) - 2) / 4 * (right - left)
    const y = (count: number) => bottom - Math.log2(count) / Math.log2(maxCount) * (bottom - top)
    context.strokeStyle = AXIS
    context.beginPath()
    context.moveTo(left, top)
    context.lineTo(left, bottom)
    context.lineTo(right, bottom)
    context.stroke()
    for (const n of GRID_SIZES) drawLabel(context, String(n), x(n) - 8, size.height - 3, size, MUTED)
    context.setLineDash([6, 4])
    context.strokeStyle = '#ffc28499'
    context.beginPath()
    for (const [index, n] of [4, 64].entries()) {
      const value = Math.exp(result.intercept + result.dimension * Math.log(n))
      if (index === 0) context.moveTo(x(n), y(value))
      else context.lineTo(x(n), y(value))
    }
    context.stroke()
    context.setLineDash([])
    for (const sample of result.samples) {
      context.fillStyle = sample.gridN === grid ? '#ffc284' : '#85cefa'
      context.beginPath()
      context.arc(x(sample.gridN), y(sample.count), sample.gridN === grid ? 5 : 3.5, 0, 2 * Math.PI)
      context.fill()
    }
    // The fit rises from the lower left, so the lower right is always free for the estimate.
    drawLabel(context, `D ≈ ${result.dimension.toFixed(3)} (theory ${THEORETICAL_DIMENSION[shape].toFixed(2)})`, right - 190, bottom - 6, size)
    drawLabel(context, 'log N boxes', left + 4, top + 14, size, MUTED)
  }
  return (
    <div className="fractal-canvas-box fractal-box-plot">
      <PaintCanvas paint={paint} role="img" aria-label={`Log-log box counts with slope ${result.dimension.toFixed(2)}`} />
    </div>
  )
}

/* ---------------------------------------------------------------- Sierpinski & fern */

/** The Chaos Game attracts to an equilateral gasket on the unit circle, drawn with the same vertices. */
const GASKET = polygonVertices(3) as [Point, Point, Point]

function unitView(size: FrameSize) {
  return fit({ minX: -1, maxX: 1, minY: -0.55, maxY: 1 }, size, 8)
}

export function GeometricSierpinski({ depth }: { depth: number }) {
  const triangles = useMemo(() => sierpinskiTriangles(GASKET, depth), [depth])
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const view = unitView(size)
    context.fillStyle = '#85cefa'
    for (const triangle of triangles) {
      path(context, triangle, view)
      context.fill()
    }
  }
  return <PaintCanvas paint={paint} role="img" aria-label={`Sierpiński Triangle by midpoint subdivision, depth ${depth}`} />
}

export function PascalSierpinski({ rows }: { rows: number }) {
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    // Matches the equilateral proportions of the other two panels.
    const view = unitView(size)
    const [apex, leftCorner, rightCorner] = GASKET
    const rowHeight = (apex[1] - leftCorner[1]) / rows
    const cellWidth = (rightCorner[0] - leftCorner[0]) / rows
    context.fillStyle = '#d7bcff'
    for (let row = 0; row < rows; row++) {
      for (let k = 0; k <= row; k++) {
        if (!pascalOdd(row, k)) continue
        const x = (k - row / 2) * cellWidth - cellWidth / 2
        const y = apex[1] - row * rowHeight
        context.fillRect(view.x(x), view.y(y), Math.max(1, view.k * cellWidth - 0.5), Math.max(1, view.k * rowHeight - 0.5))
      }
    }
  }
  return <PaintCanvas paint={paint} role="img" aria-label={`Odd entries in ${rows} rows of Pascal’s Triangle`} />
}

/** Changes whenever any generated point does, so identical seeded runs can be recognised. */
export function runFingerprint(run: IfsRun): number {
  let hash = 0
  for (let index = 0; index < run.xs.length; index++) {
    hash = (Math.imul(hash, 31) + Math.round(run.xs[index] * 1e6) + 7 * Math.round(run.ys[index] * 1e6)) | 0
  }
  return hash
}

export function ChaosCanvas({ run, shown, vertices, colorMode, label }: {
  run: IfsRun
  shown: number
  vertices: number
  colorMode: 'vertex' | 'mono'
  label?: string
}) {
  const corners = useMemo(() => polygonVertices(vertices), [vertices])
  const fingerprint = useMemo(() => runFingerprint(run), [run])
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const view = vertices === 3 ? unitView(size) : fit({ minX: -1, maxX: 1, minY: -1, maxY: 1 }, size, 8)
    const dot = run.xs.length > 20_000 ? 1 : 1.5
    for (let color = 0; color < (colorMode === 'mono' ? 1 : vertices); color++) {
      context.fillStyle = colorMode === 'mono' ? '#85cefa' : VERTEX_COLORS[color]
      for (let index = 0; index < shown; index++) {
        if (colorMode === 'vertex' && run.picks[index] !== color) continue
        context.fillRect(view.x(run.xs[index]) - dot / 2, view.y(run.ys[index]) - dot / 2, dot, dot)
      }
    }
    corners.forEach(([x, y], index) => {
      context.fillStyle = colorMode === 'mono' ? '#e9edf2' : VERTEX_COLORS[index]
      context.beginPath()
      context.arc(view.x(x), view.y(y), 3, 0, 2 * Math.PI)
      context.fill()
    })
  }
  return (
    <PaintCanvas
      paint={paint}
      role="img"
      aria-label={label ?? `Chaos Game with ${vertices} vertices: ${shown.toLocaleString('en-US')} points`}
      data-points={shown}
      data-fingerprint={fingerprint}
    />
  )
}

/** Bounds of the finite points, or `null` when the transforms scatter them far away. */
export function fernBounds(run: IfsRun): Bounds | null {
  let minX = -3
  let maxX = 3
  let minY = -0.2
  let maxY = 10.5
  for (let index = 0; index < run.xs.length; index++) {
    const x = run.xs[index]
    const y = run.ys[index]
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e4 || Math.abs(y) > 1e4) return null
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return { minX, maxX, minY, maxY }
}

export function FernCanvas({ run, shown, label }: { run: IfsRun; shown: number; label?: string }) {
  const bounds = useMemo(() => fernBounds(run), [run])
  const fingerprint = useMemo(() => runFingerprint(run), [run])
  const paint = (context: CanvasRenderingContext2D, size: FrameSize) => {
    const view = fit(bounds ?? { minX: -3, maxX: 3, minY: -0.2, maxY: 10.5 }, size, 8)
    const colors = ['#ffc284', '#6ee7b7', '#85cefa', '#d7bcff']
    for (let map = 0; map < BARNSLEY_FERN.length; map++) {
      context.fillStyle = colors[map]
      for (let index = 0; index < shown; index++) {
        if (run.picks[index] === map) context.fillRect(view.x(run.xs[index]), view.y(run.ys[index]), 1, 1)
      }
    }
  }
  return (
    <PaintCanvas
      paint={paint} role="img" aria-label={label ?? `Barnsley Fern: ${shown.toLocaleString('en-US')} points`}
      data-points={shown} data-fingerprint={fingerprint}
    />
  )
}
