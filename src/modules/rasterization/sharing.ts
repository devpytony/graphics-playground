import { generateRadialLines, generateStringArt } from './algorithms/multiLine'
import { traceBresenham } from './algorithms/bresenham'
import { traceCohenSutherland } from './algorithms/cohenSutherland'
import { traceCyrusBeck } from './algorithms/cyrusBeck'
import { isValidQuadrilateral } from './algorithms/polygon'
import { lineClippingPresets, multiLinePresets, singleLinePresets } from './presets'
import type { ClipGridSize, GridSize, Palette, Point, Quadrilateral, Rectangle, StringArtLayout } from './types'

export const MAX_SHARED_URL_LENGTH = 1800

interface DrawingLayers {
  gridLines: boolean
  coords: boolean
}

export interface SingleLineShareConfig extends DrawingLayers {
  mode: 'line'
  grid: GridSize
  a: Point
  b: Point
  ideal: boolean
  pixels: boolean
}

export interface StringArtShareConfig extends DrawingLayers {
  mode: 'string-art'
  grid: GridSize
  layout: StringArtLayout
  lines: number
  palette: Palette
}

export interface RadialShareConfig extends DrawingLayers {
  mode: 'radial'
  grid: GridSize
  rays: number
  palette: Palette
}

export type LineDrawingShareConfig = SingleLineShareConfig | StringArtShareConfig | RadialShareConfig

export interface RectangleShareConfig extends DrawingLayers {
  mode: 'rectangle'
  grid: ClipGridSize
  a: Point
  b: Point
  rect: Rectangle
  codes: boolean
  rasterization: boolean
}

export interface FreeformShareConfig extends DrawingLayers {
  mode: 'freeform'
  grid: ClipGridSize
  a: Point
  b: Point
  poly: Quadrilateral
  rasterization: boolean
}

export type LineClippingShareConfig = RectangleShareConfig | FreeformShareConfig
export type RasterizationShareConfig = LineDrawingShareConfig | LineClippingShareConfig
export type ShareParseResult<T> =
  | { ok: true; value: T; step: number | null }
  | { ok: false; error: string }

export interface SharePlaybackState {
  step: number
  phase: 'paused' | 'running' | 'completed'
}

class InvalidShareError extends Error {}

function isGridSize(value: number): value is GridSize {
  return value === 16 || value === 32 || value === 64 || value === 128 || value === 256
}

function isClipGridSize(value: number): value is ClipGridSize {
  return value === 16 || value === 32 || value === 64
}

function isPalette(value: string): value is Palette {
  return value === 'accent' || value === 'blue-amber' || value === 'spectrum'
}

function isLayout(value: string): value is StringArtLayout {
  return value === 'four-quadrant' || value === 'corner'
}

function isPointInGrid(point: Point, grid: number): boolean {
  return Number.isSafeInteger(point.x) && Number.isSafeInteger(point.y) &&
    point.x >= 0 && point.x < grid && point.y >= 0 && point.y < grid
}

function serialize(pairs: readonly (readonly [string, string])[]): string {
  const query = pairs
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value).replace(/%2C/gi, ',')}`)
    .join('&')
  if (query.length + 1 > MAX_SHARED_URL_LENGTH) {
    throw new RangeError(`A share URL must not exceed ${MAX_SHARED_URL_LENGTH} characters.`)
  }
  return `?${query}`
}

function appendStep(
  pairs: [string, string][],
  playback: SharePlaybackState | undefined,
  maxStep: number,
) {
  if (!playback || playback.phase === 'completed') return
  if (Number.isSafeInteger(playback.step) && playback.step >= 0 && playback.step < maxStep) {
    pairs.push(['step', String(playback.step)])
  }
}

function validateLineDrawing(config: LineDrawingShareConfig): void {
  if (!isGridSize(config.grid)) throw new RangeError('Select a supported grid size.')
  switch (config.mode) {
    case 'line':
      if (!isPointInGrid(config.a, config.grid) || !isPointInGrid(config.b, config.grid)) {
        throw new RangeError('Line endpoints must be integer cells inside the grid.')
      }
      return
    case 'string-art':
      if (!isLayout(config.layout) || !Number.isInteger(config.lines) || config.lines < 6 || config.lines > 24 ||
          !isPalette(config.palette)) {
        throw new RangeError('String Art settings are outside the supported range.')
      }
      return
    case 'radial':
      if (!Number.isInteger(config.rays) || config.rays < 8 || config.rays > 32 || config.rays % 4 !== 0 ||
          !isPalette(config.palette)) {
        throw new RangeError('Radial Lines settings are outside the supported range.')
      }
  }
}

function validateLineClipping(config: LineClippingShareConfig): void {
  if (!isClipGridSize(config.grid)) throw new RangeError('Select a supported clipping grid size.')
  if (!isPointInGrid(config.a, config.grid) || !isPointInGrid(config.b, config.grid)) {
    throw new RangeError('Line endpoints must be integer cells inside the grid.')
  }
  if (config.mode === 'rectangle') {
    const { xMin, yMin, xMax, yMax } = config.rect
    if (![xMin, yMin, xMax, yMax].every(Number.isSafeInteger) ||
        xMin < 0 || yMin < 0 || xMax >= config.grid || yMax >= config.grid ||
        xMax - xMin < 2 || yMax - yMin < 2) {
      throw new RangeError('Rectangle bounds must be inside the grid and at least two cells wide and high.')
    }
    return
  }
  if (!isValidQuadrilateral(config.poly, config.grid)) {
    throw new RangeError('Freeform vertices must form a strictly convex CCW window inside the grid.')
  }
}

function lineDrawingMaxStep(config: LineDrawingShareConfig): number {
  if (config.mode === 'line') return traceBresenham(config.a, config.b).dMajor
  if (config.mode === 'string-art') return generateStringArt(config.grid, config.layout, config.lines).length
  return generateRadialLines(config.grid, config.rays).length
}

function lineClippingMaxStep(config: LineClippingShareConfig): number {
  const trace = config.mode === 'rectangle'
    ? traceCohenSutherland(config.a, config.b, config.rect)
    : traceCyrusBeck(config.a, config.b, config.poly)
  return trace.steps.length - 1
}

function drawingPairs(config: LineDrawingShareConfig): [string, string][] {
  switch (config.mode) {
    case 'line': {
      const pairs: [string, string][] = [
        ['grid', String(config.grid)],
        ['a', `${config.a.x},${config.a.y}`],
        ['b', `${config.b.x},${config.b.y}`],
      ]
      if (!config.gridLines) pairs.push(['gridLines', '0'])
      if (!config.coords) pairs.push(['coords', '0'])
      if (!config.ideal) pairs.push(['ideal', '0'])
      if (!config.pixels) pairs.push(['pixels', '0'])
      return pairs
    }
    case 'string-art': {
      const pairs: [string, string][] = [
        ['mode', config.mode],
        ['grid', String(config.grid)],
        ['layout', config.layout],
        ['lines', String(config.lines)],
        ['palette', config.palette],
      ]
      if (!config.gridLines) pairs.push(['gridLines', '0'])
      if (!config.coords) pairs.push(['coords', '0'])
      return pairs
    }
    case 'radial': {
      const pairs: [string, string][] = [
        ['mode', config.mode],
        ['grid', String(config.grid)],
        ['rays', String(config.rays)],
        ['palette', config.palette],
      ]
      if (!config.gridLines) pairs.push(['gridLines', '0'])
      if (!config.coords) pairs.push(['coords', '0'])
      return pairs
    }
  }
}

function clippingPairs(config: LineClippingShareConfig): [string, string][] {
  if (config.mode === 'rectangle') {
    const pairs: [string, string][] = [
      ['mode', config.mode],
      ['grid', String(config.grid)],
      ['a', `${config.a.x},${config.a.y}`],
      ['b', `${config.b.x},${config.b.y}`],
      ['rect', `${config.rect.xMin},${config.rect.yMin},${config.rect.xMax},${config.rect.yMax}`],
    ]
    if (config.codes) pairs.push(['codes', '1'])
    if (config.rasterization) pairs.push(['rast', '1'])
    if (!config.gridLines) pairs.push(['gridLines', '0'])
    if (!config.coords) pairs.push(['coords', '0'])
    return pairs
  }

  const pairs: [string, string][] = [
    ['mode', config.mode],
    ['grid', String(config.grid)],
    ['a', `${config.a.x},${config.a.y}`],
    ['b', `${config.b.x},${config.b.y}`],
    ['poly', config.poly.flatMap(({ x, y }) => [x, y]).join(',')],
  ]
  if (config.rasterization) pairs.push(['rast', '1'])
  if (!config.gridLines) pairs.push(['gridLines', '0'])
  if (!config.coords) pairs.push(['coords', '0'])
  return pairs
}

export function defaultLineDrawingShareConfig(): SingleLineShareConfig {
  const preset = singleLinePresets[0]
  return {
    mode: 'line', grid: preset.grid, a: { ...preset.a }, b: { ...preset.b },
    gridLines: true, coords: true, ideal: true, pixels: true,
  }
}

export function defaultLineClippingShareConfig(): RectangleShareConfig {
  const preset = lineClippingPresets[0]
  if (preset.mode !== 'rectangle') throw new Error('The default clipping preset must use Rectangle mode.')
  return {
    mode: 'rectangle', grid: preset.grid, a: { ...preset.a }, b: { ...preset.b },
    rect: { ...preset.rect }, gridLines: true, coords: true, codes: false, rasterization: false,
  }
}

export function encodeLineDrawingShare(
  config: LineDrawingShareConfig,
  playback?: SharePlaybackState,
): string {
  validateLineDrawing(config)
  const pairs = drawingPairs(config)
  appendStep(pairs, playback, lineDrawingMaxStep(config))
  return serialize(pairs)
}

export function encodeLineClippingShare(
  config: LineClippingShareConfig,
  playback?: SharePlaybackState,
): string {
  validateLineClipping(config)
  const pairs = clippingPairs(config)
  appendStep(pairs, playback, lineClippingMaxStep(config))
  return serialize(pairs)
}

function parseInteger(value: string, label: string): number {
  if (!/^(0|[1-9]\d*|-[1-9]\d*)$/.test(value)) {
    throw new InvalidShareError(`The ${label} value must be an integer.`)
  }
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) throw new InvalidShareError(`The ${label} value is outside the supported range.`)
  return parsed
}

function parseGrid(value: string, clipping: true): ClipGridSize
function parseGrid(value: string, clipping: false): GridSize
function parseGrid(value: string, clipping: boolean): GridSize | ClipGridSize {
  const grid = parseInteger(value, 'grid')
  if (clipping) {
    if (!isClipGridSize(grid)) throw new InvalidShareError('The grid size is not supported.')
    return grid
  }
  if (!isGridSize(grid)) {
    throw new InvalidShareError('The grid size is not supported.')
  }
  return grid
}

function parsePoint(value: string, label: string, grid: number): Point {
  const parts = value.split(',')
  if (parts.length !== 2) throw new InvalidShareError(`The ${label} endpoint must contain two coordinates.`)
  const point = { x: parseInteger(parts[0], `${label} x`), y: parseInteger(parts[1], `${label} y`) }
  if (!isPointInGrid(point, grid)) throw new InvalidShareError(`The ${label} endpoint is outside the grid.`)
  return point
}

function parseFlag(query: Map<string, string>, key: string, defaultValue: boolean, enabledValue = '0'): boolean {
  const value = query.get(key)
  if (value === undefined) return defaultValue
  if (value === enabledValue) return !defaultValue
  if (value === (enabledValue === '0' ? '1' : '0')) return defaultValue
  throw new InvalidShareError(`The ${key} toggle must be 0 or 1.`)
}

function parseQuery(input: string): Map<string, string> {
  if (input.length > MAX_SHARED_URL_LENGTH) {
    throw new InvalidShareError(`This share link is too long. The default preset will be used.`)
  }
  if (input.includes('#') || input.includes('?') && !input.startsWith('?')) {
    throw new InvalidShareError('This share link is malformed. The default preset will be used.')
  }
  const query = input.startsWith('?') ? input.slice(1) : input
  const values = new Map<string, string>()
  if (!query) return values
  for (const pair of query.split('&')) {
    const separator = pair.indexOf('=')
    if (separator <= 0 || separator !== pair.lastIndexOf('=')) {
      throw new InvalidShareError('This share link is malformed. The default preset will be used.')
    }
    let key: string
    let value: string
    try {
      key = decodeURIComponent(pair.slice(0, separator))
      value = decodeURIComponent(pair.slice(separator + 1))
    } catch (error) {
      if (error instanceof URIError) {
        throw new InvalidShareError('This share link contains invalid URL encoding. The default preset will be used.')
      }
      throw error
    }
    if (!key || !value) throw new InvalidShareError('This share link contains an empty setting. The default preset will be used.')
    if (values.has(key)) throw new InvalidShareError('A setting appears more than once. The default preset will be used.')
    values.set(key, value)
  }
  return values
}

function assertAllowedKeys(query: Map<string, string>, allowed: readonly string[]) {
  for (const key of query.keys()) {
    if (!allowed.includes(key)) throw new InvalidShareError('The link contains an unsupported setting. The default preset will be used.')
  }
}

function required(query: Map<string, string>, key: string): string {
  const value = query.get(key)
  if (value === undefined) throw new InvalidShareError(`The "${key}" setting is required. The default preset will be used.`)
  return value
}

function parseStep(query: Map<string, string>, maxStep: number): number | null {
  const raw = query.get('step')
  if (raw === undefined) return null
  const step = parseInteger(raw, 'step')
  if (step < 0 || step >= maxStep) {
    throw new InvalidShareError('The requested step is outside this scene. The default preset will be used.')
  }
  return step
}

function drawingMaxStep(config: LineDrawingShareConfig): number {
  if (config.mode === 'line') return traceBresenham(config.a, config.b).dMajor
  if (config.mode === 'string-art') return generateStringArt(config.grid, config.layout, config.lines).length
  return generateRadialLines(config.grid, config.rays).length
}

function clippingMaxStep(config: LineClippingShareConfig): number {
  return lineClippingMaxStep(config)
}

function parseLineDrawingQuery(query: Map<string, string>) {
  const mode = query.get('mode') ?? 'line'
  if (mode === 'line') {
    assertAllowedKeys(query, ['mode', 'grid', 'a', 'b', 'gridLines', 'coords', 'ideal', 'pixels', 'step'])
    const grid = parseGrid(required(query, 'grid'), false)
    const value: SingleLineShareConfig = {
      mode: 'line',
      grid,
      a: parsePoint(required(query, 'a'), 'A', grid),
      b: parsePoint(required(query, 'b'), 'B', grid),
      gridLines: parseFlag(query, 'gridLines', true),
      coords: parseFlag(query, 'coords', true),
      ideal: parseFlag(query, 'ideal', true),
      pixels: parseFlag(query, 'pixels', true),
    }
    return { value, step: parseStep(query, drawingMaxStep(value)) }
  }

  if (mode === 'string-art') {
    assertAllowedKeys(query, ['mode', 'grid', 'layout', 'lines', 'palette', 'gridLines', 'coords', 'step'])
    const grid = parseGrid(required(query, 'grid'), false)
    const layout = required(query, 'layout')
    const palette = required(query, 'palette')
    if (!isLayout(layout)) throw new InvalidShareError('The String Art layout is not supported.')
    if (!isPalette(palette)) throw new InvalidShareError('The color palette is not supported.')
    const lines = parseInteger(required(query, 'lines'), 'lines')
    if (lines < 6 || lines > 24) throw new InvalidShareError('String Art requires 6 to 24 lines per axis.')
    const value: StringArtShareConfig = {
      mode, grid, layout, lines, palette,
      gridLines: parseFlag(query, 'gridLines', true),
      coords: parseFlag(query, 'coords', true),
    }
    return { value, step: parseStep(query, drawingMaxStep(value)) }
  }

  if (mode === 'radial') {
    assertAllowedKeys(query, ['mode', 'grid', 'rays', 'palette', 'gridLines', 'coords', 'step'])
    const grid = parseGrid(required(query, 'grid'), false)
    const palette = required(query, 'palette')
    if (!isPalette(palette)) throw new InvalidShareError('The color palette is not supported.')
    const rays = parseInteger(required(query, 'rays'), 'rays')
    if (rays < 8 || rays > 32 || rays % 4 !== 0) {
      throw new InvalidShareError('Radial Lines requires a multiple of four from 8 to 32 rays.')
    }
    const value: RadialShareConfig = {
      mode, grid, rays, palette,
      gridLines: parseFlag(query, 'gridLines', true),
      coords: parseFlag(query, 'coords', true),
    }
    return { value, step: parseStep(query, drawingMaxStep(value)) }
  }

  throw new InvalidShareError('The Line Drawing mode is not supported. The default preset will be used.')
}

function parseRectangle(value: string, grid: number): Rectangle {
  const parts = value.split(',')
  if (parts.length !== 4) throw new InvalidShareError('Rectangle bounds must contain four coordinates.')
  const [xMin, yMin, xMax, yMax] = parts.map((part, index) => parseInteger(part, `rectangle coordinate ${index + 1}`))
  const rectangle = { xMin, yMin, xMax, yMax }
  if (xMin < 0 || yMin < 0 || xMax >= grid || yMax >= grid || xMax - xMin < 2 || yMax - yMin < 2) {
    throw new InvalidShareError('Rectangle bounds must be inside the grid and at least two cells wide and high.')
  }
  return rectangle
}

function parsePolygon(value: string, grid: ClipGridSize): Quadrilateral {
  const parts = value.split(',')
  if (parts.length !== 8) throw new InvalidShareError('A Freeform window must contain four coordinate pairs.')
  const coordinates = parts.map((part, index) => parseInteger(part, `polygon coordinate ${index + 1}`))
  const polygon: Quadrilateral = [
    { x: coordinates[0], y: coordinates[1] },
    { x: coordinates[2], y: coordinates[3] },
    { x: coordinates[4], y: coordinates[5] },
    { x: coordinates[6], y: coordinates[7] },
  ]
  if (!isValidQuadrilateral(polygon, grid)) {
    throw new InvalidShareError('Freeform vertices must form a strictly convex CCW window inside the grid.')
  }
  return polygon
}

function parseLineClippingQuery(query: Map<string, string>) {
  const mode = query.get('mode') ?? 'rectangle'
  if (mode === 'rectangle') {
    assertAllowedKeys(query, ['mode', 'grid', 'a', 'b', 'rect', 'codes', 'rast', 'gridLines', 'coords', 'step'])
    const grid = parseGrid(required(query, 'grid'), true)
    const value: RectangleShareConfig = {
      mode, grid,
      a: parsePoint(required(query, 'a'), 'A', grid),
      b: parsePoint(required(query, 'b'), 'B', grid),
      rect: parseRectangle(required(query, 'rect'), grid),
      codes: parseFlag(query, 'codes', false, '1'),
      rasterization: parseFlag(query, 'rast', false, '1'),
      gridLines: parseFlag(query, 'gridLines', true),
      coords: parseFlag(query, 'coords', true),
    }
    return { value, step: parseStep(query, clippingMaxStep(value)) }
  }

  if (mode === 'freeform') {
    assertAllowedKeys(query, ['mode', 'grid', 'a', 'b', 'poly', 'rast', 'gridLines', 'coords', 'step'])
    const grid = parseGrid(required(query, 'grid'), true)
    const value: FreeformShareConfig = {
      mode, grid,
      a: parsePoint(required(query, 'a'), 'A', grid),
      b: parsePoint(required(query, 'b'), 'B', grid),
      poly: parsePolygon(required(query, 'poly'), grid),
      rasterization: parseFlag(query, 'rast', false, '1'),
      gridLines: parseFlag(query, 'gridLines', true),
      coords: parseFlag(query, 'coords', true),
    }
    return { value, step: parseStep(query, clippingMaxStep(value)) }
  }

  throw new InvalidShareError('The Line Clipping mode is not supported. The default preset will be used.')
}

function failure(error: unknown, experiment: 'Line Drawing' | 'Line Clipping'): { ok: false; error: string } {
  if (error instanceof InvalidShareError) {
    const detail = error.message.includes('default preset will be used') ? error.message : `${error.message} The default preset will be used.`
    return { ok: false, error: detail }
  }
  if (error instanceof RangeError) {
    return { ok: false, error: `This ${experiment} share link contains unsupported settings. The default preset will be used.` }
  }
  throw error
}

export function parseLineDrawingShare(input: string): ShareParseResult<LineDrawingShareConfig> {
  try {
    const query = parseQuery(input)
    if (query.size === 0) return { ok: true, value: defaultLineDrawingShareConfig(), step: null }
    const parsed = parseLineDrawingQuery(query)
    return { ok: true, ...parsed }
  } catch (error) {
    return failure(error, 'Line Drawing')
  }
}

export function parseLineClippingShare(input: string): ShareParseResult<LineClippingShareConfig> {
  try {
    const query = parseQuery(input)
    if (query.size === 0) return { ok: true, value: defaultLineClippingShareConfig(), step: null }
    const parsed = parseLineClippingQuery(query)
    return { ok: true, ...parsed }
  } catch (error) {
    return failure(error, 'Line Clipping')
  }
}
