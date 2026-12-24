/*
 * Human-readable share links for the three Fractal Explorer workbenches. Links are canonical (defaults omitted,
 * fixed key order), and parsing rejects unknown, duplicate, malformed, or out-of-range settings.
 */
import { PALETTE_IDS } from './engine/palettes'
import { ORBIT_LIMITS, PATIENCE_LIMITS } from './engine/orbits'
import { BOX_SHAPES, GRID_SIZES } from './geometry/boxCounting'
import { RULER_LIMITS } from './geometry/coastlines'
import { BARNSLEY_FERN, CHAOS_LIMITS, type FernMap } from './geometry/ifs'
import { KOCH_MAX_ITERATION } from './geometry/koch'
import {
  COORDINATE_LIMIT, ITERATION_LIMITS, JOURNEYS, ZOOM_LIMITS, defaultGeometryState, defaultMandelbrotJuliaState, defaultOrbitsState,
  journeyCamera, journeyById,
} from './presets'
import type { Camera, ChaosMode, Complex, GeometryState, GeometryTab, MandelbrotJuliaState, OrbitsMode, OrbitsState } from './types'

export const MAX_SHARED_URL_LENGTH = 1800

export const FRACTAL_ROUTES = {
  mandelbrotJulia: '/fractals/mandelbrot-julia',
  orbits: '/fractals/orbits',
  geometry: '/fractals/geometry',
} as const

export type ShareResult<T> = { ok: true; value: T } | { ok: false; error: string }

const FALLBACK = 'The default preset will be used.'

class InvalidShareError extends Error {}

/* ---------------------------------------------------------------- Value codecs */

const DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.\d{1,24})?(?:e[+-]?\d{1,3})?$/

function parseNumber(key: string, raw: string, min: number, max: number): number {
  const value = DECIMAL.test(raw) ? Number(raw) : Number.NaN
  if (!(value >= min && value <= max)) throw new InvalidShareError(`The "${key}" setting must be a number from ${min} to ${max}.`)
  return Object.is(value, -0) ? 0 : value
}

function parseInteger(key: string, raw: string, min: number, max: number): number {
  const value = /^(?:0|[1-9]\d*)$/.test(raw) ? Number(raw) : Number.NaN
  if (!(value >= min && value <= max)) throw new InvalidShareError(`The "${key}" setting must be a whole number from ${min} to ${max}.`)
  return value
}

function parseEnum<const T extends string>(key: string, raw: string, options: readonly T[]): T {
  if (!options.includes(raw as T)) throw new InvalidShareError(`The "${key}" setting is not supported.`)
  return raw as T
}

function parseFlag(key: string, raw: string): boolean {
  if (raw !== '1' && raw !== '0') throw new InvalidShareError(`The "${key}" toggle must be 0 or 1.`)
  return raw === '1'
}

/** Coordinates keep every significant digit of the Float64 value, so deep zooms round-trip exactly. */
function formatCoordinate(value: number): string {
  return String(value === 0 ? 0 : value)
}

function formatRounded(value: number, digits: number): string {
  return String(Number(value.toFixed(digits)) || 0)
}

function formatZoom(zoom: number): string {
  return String(Number(zoom.toPrecision(12)))
}

/* ---------------------------------------------------------------- Query handling */

function parseQuery(input: string): Map<string, string> {
  if (input.length > MAX_SHARED_URL_LENGTH) throw new InvalidShareError('This share link is too long.')
  if (input.includes('#') || (input.includes('?') && !input.startsWith('?')) || input.indexOf('?', 1) !== -1) {
    throw new InvalidShareError('This share link is malformed.')
  }
  const query = input.startsWith('?') ? input.slice(1) : input
  const values = new Map<string, string>()
  if (!query) return values
  for (const pair of query.split('&')) {
    const separator = pair.indexOf('=')
    if (separator <= 0 || separator !== pair.lastIndexOf('=')) throw new InvalidShareError('This share link is malformed.')
    let key: string
    let value: string
    try {
      key = decodeURIComponent(pair.slice(0, separator))
      value = decodeURIComponent(pair.slice(separator + 1))
    } catch {
      throw new InvalidShareError('This share link contains invalid URL encoding.')
    }
    if (!key || !value) throw new InvalidShareError('This share link contains an empty setting.')
    if (values.has(key)) throw new InvalidShareError('A setting appears more than once.')
    values.set(key, value)
  }
  return values
}

function checkKeys(query: Map<string, string>, allowed: readonly string[], pairs: readonly (readonly [string, string])[] = []) {
  for (const key of query.keys()) {
    if (!allowed.includes(key)) throw new InvalidShareError('The link contains an unsupported setting.')
  }
  for (const [first, second] of pairs) {
    if (query.has(first) !== query.has(second)) {
      throw new InvalidShareError(`The "${first}" and "${second}" settings must be shared together.`)
    }
  }
}

function decode<T>(input: string, read: (query: Map<string, string>) => T): ShareResult<T> {
  try {
    return { ok: true, value: read(parseQuery(input)) }
  } catch (error) {
    if (!(error instanceof InvalidShareError)) throw error
    return { ok: false, error: `${error.message} ${FALLBACK}` }
  }
}

type Pairs = [string, string][]

/** Adds a setting unless it matches the default for the state. */
function add(pairs: Pairs, key: string, value: string, fallback: string) {
  if (value !== fallback) pairs.push([key, value])
}

function serialize(path: string, pairs: Pairs): string {
  const query = pairs.map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%2C/g, ',')}`).join('&')
  const href = query ? `${path}?${query}` : path
  if (href.length > MAX_SHARED_URL_LENGTH) throw new RangeError(`A share URL must not exceed ${MAX_SHARED_URL_LENGTH} characters.`)
  return href
}

/* ---------------------------------------------------------------- Mandelbrot & Julia */

const MJ_KEYS = [
  'view', 'cx', 'cy', 'zoom', 'jx', 'jy', 'jzoom', 'jr', 'ji', 'iter', 'color', 'palette', 'shift', 'interior', 'prec',
  'inspector', 'journey', 'ju', 'lock',
] as const

function readCamera(query: Map<string, string>, keys: readonly [string, string, string], fallback: Camera): Camera {
  const [xKey, yKey, zoomKey] = keys
  const x = query.get(xKey)
  const y = query.get(yKey)
  const zoom = query.get(zoomKey)
  return {
    cx: x === undefined ? fallback.cx : parseNumber(xKey, x, -COORDINATE_LIMIT, COORDINATE_LIMIT),
    cy: y === undefined ? fallback.cy : parseNumber(yKey, y, -COORDINATE_LIMIT, COORDINATE_LIMIT),
    zoom: zoom === undefined ? fallback.zoom : parseNumber(zoomKey, zoom, ZOOM_LIMITS.min, ZOOM_LIMITS.max),
  }
}

export function parseMandelbrotJuliaShare(search: string): ShareResult<MandelbrotJuliaState> {
  return decode(search, query => {
    checkKeys(query, MJ_KEYS, [['cx', 'cy'], ['jx', 'jy'], ['jr', 'ji']])
    const state = defaultMandelbrotJuliaState()
    const value = (key: string) => query.get(key)
    const apply = <T>(key: string, parse: (raw: string) => T, set: (parsed: T) => void) => {
      const raw = value(key)
      if (raw !== undefined) set(parse(raw))
    }
    apply('view', raw => parseEnum('view', raw, ['linked', 'mandelbrot', 'julia']), view => { state.view = view })
    state.mandelbrot = readCamera(query, ['cx', 'cy', 'zoom'], state.mandelbrot)
    state.julia = readCamera(query, ['jx', 'jy', 'jzoom'], state.julia)
    apply('jr', raw => parseNumber('jr', raw, -COORDINATE_LIMIT, COORDINATE_LIMIT), re => { state.c = { ...state.c, re } })
    apply('ji', raw => parseNumber('ji', raw, -COORDINATE_LIMIT, COORDINATE_LIMIT), im => { state.c = { ...state.c, im } })
    apply('iter', raw => parseInteger('iter', raw, ITERATION_LIMITS.min, ITERATION_LIMITS.max), iter => { state.iter = iter })
    apply('color', raw => parseEnum('color', raw, ['bw', 'discrete', 'smooth']), color => { state.color = color })
    apply('palette', raw => parseEnum('palette', raw, PALETTE_IDS), palette => { state.palette = palette })
    apply('shift', raw => parseNumber('shift', raw, 0, 1), shift => { state.shift = shift })
    apply('interior', raw => {
      if (!/^#[\da-f]{6}$/i.test(raw)) throw new InvalidShareError('The "interior" color must be a six-digit hex color.')
      return raw.toLowerCase()
    }, interior => { state.interior = interior })
    apply('prec', raw => parseEnum('prec', raw, ['f64', 'f32']), precision => { state.precision = precision })
    apply('inspector', raw => parseFlag('inspector', raw), inspector => { state.inspector = inspector })
    apply('lock', raw => parseFlag('lock', raw), lock => { state.lock = lock })

    const journeyId = value('journey')
    if (journeyId === undefined) {
      if (query.has('ju')) throw new InvalidShareError('The "ju" setting needs a "journey".')
      return state
    }
    state.journey = parseEnum('journey', journeyId, JOURNEYS.map(journey => journey.id))
    apply('ju', raw => parseNumber('ju', raw, 0, 1), progress => { state.progress = progress })
    const journey = journeyById(state.journey)
    const cameraKeys = journey.set === 'mandelbrot' ? ['cx', 'cy', 'zoom'] : ['jx', 'jy', 'jzoom']
    if (cameraKeys.some(key => query.has(key))) {
      throw new InvalidShareError(`A "${journey.name}" journey link cannot also set its camera.`)
    }
    if (journey.c && !query.has('jr')) state.c = { ...journey.c }
    if (journey.set === 'mandelbrot') state.mandelbrot = journeyCamera(journey, state.progress)
    else state.julia = journeyCamera(journey, state.progress)
    return state
  })
}

export function mandelbrotJuliaHref(state: MandelbrotJuliaState): string {
  const base = defaultMandelbrotJuliaState()
  const pairs: Pairs = []
  const journey = state.journey ? journeyById(state.journey) : null
  add(pairs, 'view', state.view, base.view)
  const camera = (keys: readonly [string, string, string], value: Camera, fallback: Camera) => {
    if (value.cx !== fallback.cx || value.cy !== fallback.cy) {
      pairs.push([keys[0], formatCoordinate(value.cx)], [keys[1], formatCoordinate(value.cy)])
    }
    add(pairs, keys[2], formatZoom(value.zoom), formatZoom(fallback.zoom))
  }
  if (state.view !== 'julia' && journey?.set !== 'mandelbrot') camera(['cx', 'cy', 'zoom'], state.mandelbrot, base.mandelbrot)
  if (state.view !== 'mandelbrot' && journey?.set !== 'julia') camera(['jx', 'jy', 'jzoom'], state.julia, base.julia)
  const fallbackC = journey?.c ?? base.c
  if (state.c.re !== fallbackC.re || state.c.im !== fallbackC.im) {
    pairs.push(['jr', formatCoordinate(state.c.re)], ['ji', formatCoordinate(state.c.im)])
  }
  add(pairs, 'iter', String(state.iter), String(base.iter))
  add(pairs, 'color', state.color, base.color)
  add(pairs, 'palette', state.palette, base.palette)
  add(pairs, 'shift', formatRounded(state.shift, 3), '0')
  add(pairs, 'interior', state.interior, base.interior)
  add(pairs, 'prec', state.precision, base.precision)
  if (state.inspector) pairs.push(['inspector', '1'])
  if (journey) {
    pairs.push(['journey', journey.id])
    add(pairs, 'ju', formatRounded(state.progress, 4), '1')
  }
  if (state.lock && state.view !== 'julia') pairs.push(['lock', '1'])
  return serialize(FRACTAL_ROUTES.mandelbrotJulia, pairs)
}

/* ---------------------------------------------------------------- Orbits */

const ORBIT_KEYS = ['mode', 'zr', 'zi', 'cr', 'ci', 'limit', 'step'] as const

function readComplex(query: Map<string, string>, keys: readonly [string, string], fallback: Complex): Complex {
  const [re, im] = keys.map(key => query.get(key))
  return {
    re: re === undefined ? fallback.re : parseNumber(keys[0], re, -COORDINATE_LIMIT, COORDINATE_LIMIT),
    im: im === undefined ? fallback.im : parseNumber(keys[1], im, -COORDINATE_LIMIT, COORDINATE_LIMIT),
  }
}

export function parseOrbitsShare(search: string): ShareResult<OrbitsState> {
  return decode(search, query => {
    checkKeys(query, ORBIT_KEYS, [['zr', 'zi'], ['cr', 'ci']])
    const mode: OrbitsMode = query.has('mode') ? parseEnum('mode', query.get('mode')!, ['orbit', 'complex', 'patience']) : 'orbit'
    if (mode !== 'complex' && query.has('zr')) throw new InvalidShareError('The "zr" and "zi" settings belong to the complex plane.')
    if (mode !== 'orbit' && query.has('step')) throw new InvalidShareError('The "step" setting belongs to the Orbit Explorer.')
    const state = defaultOrbitsState(mode)
    state.z = readComplex(query, ['zr', 'zi'], state.z)
    state.c = readComplex(query, ['cr', 'ci'], state.c)
    const limits = mode === 'patience' ? PATIENCE_LIMITS : ORBIT_LIMITS
    const limit = query.get('limit')
    if (limit !== undefined) state.limit = parseInteger('limit', limit, limits.min, limits.max)
    const step = query.get('step')
    if (step !== undefined) state.step = parseInteger('step', step, 0, state.limit)
    return state
  })
}

export function orbitsHref(state: OrbitsState): string {
  const base = defaultOrbitsState(state.mode)
  const pairs: Pairs = []
  add(pairs, 'mode', state.mode, 'orbit')
  const complex = (keys: readonly [string, string], value: Complex, fallback: Complex) => {
    if (value.re !== fallback.re || value.im !== fallback.im) {
      pairs.push([keys[0], formatCoordinate(value.re)], [keys[1], formatCoordinate(value.im)])
    }
  }
  if (state.mode === 'complex') complex(['zr', 'zi'], state.z, base.z)
  complex(['cr', 'ci'], state.c, base.c)
  if (state.mode !== 'complex') add(pairs, 'limit', String(state.limit), String(base.limit))
  if (state.mode === 'orbit' && state.step !== null) pairs.push(['step', String(state.step)])
  return serialize(FRACTAL_ROUTES.orbits, pairs)
}

/** `Inspect Orbit` handoff: opens the Orbit Explorer for `c`. */
export function orbitHandoffHref(c: Complex): string {
  return serialize(FRACTAL_ROUTES.orbits, [['mode', 'orbit'], ['cr', formatCoordinate(c.re)], ['ci', formatCoordinate(c.im)]])
}

/** `Open in Mandelbrot & Julia` handoff: linked views with the Mandelbrot camera centred on `c`. */
export function mandelbrotHandoffHref(c: Complex): string {
  const [re, im] = [formatCoordinate(c.re), formatCoordinate(c.im)]
  return serialize(FRACTAL_ROUTES.mandelbrotJulia, [['view', 'linked'], ['cx', re], ['cy', im], ['jr', re], ['ji', im]])
}

/* ---------------------------------------------------------------- Nature & Geometry */

const FERN_KEYS = ['f1', 'f2', 'f3', 'f4'] as const
const GEOMETRY_KEYS = [
  'tab', 'coast', 'ruler', 'iter', 'box', 'shape', 'grid', 'mode', 'sview', 'depth', 'rows', 'verts', 'ratio', 'rule',
  'points', 'seed', 'fcolor', ...FERN_KEYS,
] as const

/** Accepted range for each Barnsley Fern coefficient `a, b, c, d, e, f, p`. */
export const FERN_COEFFICIENT_LIMITS = [1.5, 1.5, 1.5, 1.5, 5, 5, 1] as const

export function formatFernMap(map: FernMap): string {
  return [map.a, map.b, map.c, map.d, map.e, map.f, map.p].map(value => formatRounded(value, 4)).join(',')
}

function parseFernMap(key: string, raw: string): FernMap {
  const parts = raw.split(',')
  if (parts.length !== 7) throw new InvalidShareError(`The "${key}" transform needs seven coefficients.`)
  const [a, b, c, d, e, f, p] = parts.map((part, index) => {
    const limit = FERN_COEFFICIENT_LIMITS[index]
    return parseNumber(key, part, index === 6 ? 0 : -limit, limit)
  })
  return { a, b, c, d, e, f, p }
}

export function parseGeometryShare(search: string): ShareResult<GeometryState> {
  return decode(search, query => {
    checkKeys(query, GEOMETRY_KEYS)
    const tab: GeometryTab = query.has('tab') ? parseEnum('tab', query.get('tab')!, ['coastlines', 'koch', 'chaos']) : 'coastlines'
    const mode: ChaosMode = query.has('mode') ? parseEnum('mode', query.get('mode')!, ['sierpinski', 'fern']) : 'sierpinski'
    const state = defaultGeometryState(tab, mode)
    const apply = <T>(key: string, parse: (raw: string) => T, set: (parsed: T) => void) => {
      const raw = query.get(key)
      if (raw !== undefined) set(parse(raw))
    }
    const integer = (key: string, min: number, max: number) => (raw: string) => parseInteger(key, raw, min, max)
    apply('coast', raw => parseEnum('coast', raw, ['both', 'georgia', 'norway']), coast => { state.coast = coast })
    apply('ruler', raw => parseNumber('ruler', raw, RULER_LIMITS.min, RULER_LIMITS.max), ruler => { state.rulerKm = ruler })
    apply('iter', integer('iter', 0, KOCH_MAX_ITERATION), iterations => { state.iterations = iterations })
    apply('box', raw => parseFlag('box', raw), box => { state.boxCounting = box })
    apply('shape', raw => parseEnum('shape', raw, BOX_SHAPES), shape => { state.shape = shape })
    apply('grid', raw => Number(parseEnum('grid', raw, GRID_SIZES.map(String))), grid => { state.grid = grid })
    apply('sview', raw => parseEnum('sview', raw, ['compare', 'geometric', 'pascal', 'chaos']), sview => { state.sview = sview })
    apply('depth', integer('depth', 0, 6), depth => { state.depth = depth })
    apply('rows', raw => Number(parseEnum('rows', raw, ['8', '16', '32', '64'])), rows => { state.rows = rows })
    apply('verts', integer('verts', CHAOS_LIMITS.vertices.min, CHAOS_LIMITS.vertices.max), vertices => { state.vertices = vertices })
    apply('ratio', raw => parseNumber('ratio', raw, CHAOS_LIMITS.ratio.min, CHAOS_LIMITS.ratio.max), ratio => { state.ratio = ratio })
    apply('rule', raw => parseEnum('rule', raw, ['any', 'no-repeat', 'no-adjacent']), rule => { state.rule = rule })
    apply('points', integer('points', CHAOS_LIMITS.points.min, CHAOS_LIMITS.points.max), points => { state.points = points })
    apply('seed', integer('seed', CHAOS_LIMITS.seed.min, CHAOS_LIMITS.seed.max), seed => { state.seed = seed })
    apply('fcolor', raw => parseEnum('fcolor', raw, ['vertex', 'mono']), color => { state.colorMode = color })
    state.fern = BARNSLEY_FERN.map((map, index) => {
      const key = FERN_KEYS[index]
      const raw = query.get(key)
      return raw === undefined ? map : parseFernMap(key, raw)
    })
    if (state.fern.every(map => map.p === 0)) throw new InvalidShareError('At least one fern probability must be positive.')
    return state
  })
}

export function geometryHref(state: GeometryState): string {
  const base = defaultGeometryState(state.tab, state.mode)
  const pairs: Pairs = []
  const field = <K extends keyof GeometryState>(key: string, name: K) => add(pairs, key, String(state[name]), String(base[name]))
  add(pairs, 'tab', state.tab, 'coastlines')
  switch (state.tab) {
    case 'coastlines':
      field('coast', 'coast')
      add(pairs, 'ruler', formatRounded(state.rulerKm, 1), String(base.rulerKm))
      break
    case 'koch':
      field('iter', 'iterations')
      if (state.boxCounting) {
        pairs.push(['box', '1'])
        field('shape', 'shape')
        field('grid', 'grid')
      }
      break
    case 'chaos': {
      add(pairs, 'mode', state.mode, 'sierpinski')
      if (state.mode === 'sierpinski') {
        field('sview', 'sview')
        if (state.sview === 'geometric' || state.sview === 'compare') field('depth', 'depth')
        if (state.sview === 'pascal' || state.sview === 'compare') field('rows', 'rows')
        if (state.sview === 'chaos' || state.sview === 'compare') {
          field('verts', 'vertices')
          add(pairs, 'ratio', formatRounded(state.ratio, 3), String(base.ratio))
          field('rule', 'rule')
          field('points', 'points')
          field('seed', 'seed')
          field('fcolor', 'colorMode')
        }
      } else {
        field('points', 'points')
        field('seed', 'seed')
        state.fern.forEach((map, index) => add(pairs, FERN_KEYS[index], formatFernMap(map), formatFernMap(BARNSLEY_FERN[index])))
      }
    }
  }
  return serialize(FRACTAL_ROUTES.geometry, pairs)
}
