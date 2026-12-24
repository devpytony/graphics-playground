import type {
  CameraMode, CameraState, PipelineMode, PipelineState, SceneCameraPreset, SceneId, ScenesState, TransformsMode,
  TransformsState, VisibilityMode, VisibilityState,
} from './types'
import {
  AXES, CAMERA_MODES, DEFAULT_CAMERA, DEFAULT_PIPELINE, DEFAULT_SCENES, DEFAULT_TRANSFORMS, DEFAULT_VISIBILITY,
  OBSERVER_PRESETS, PARALLEL_EXECS, PIPELINE_MODES, PLAYBACK_SPEEDS, PROJECTIONS, RELATIVE_ACTIONS, RENDER_MODES,
  SCENE_RENDER_MODES, TRANSFORM_ORDERS, TRANSFORMS_MODES, TRIANGLE_GRIDS, VERTEX_INDICES, VISIBILITY_MODES, cameraIssues,
  defaultCameraState, defaultPipelineState, defaultScenesState, defaultVisibilityState, isOneOf, pipelineIssues,
  scenesIssues, transformsIssues, visibilityIssues,
} from './presets'
import { WAVE_GRIDS, WAVE_PALETTES, WAVE_PATTERNS } from './scenes/cubeWave'
import { SCENE_CAMERA_PRESETS, SCENE_IDS } from './scenes/compositions'
import { PARALLEL_BATCH_SIZES, PARALLEL_CUBE_COUNTS } from './scenes/parallelSim'

export const MAX_SHARED_URL_LENGTH = 1800

export const THREE_D_ROUTES = {
  transforms: '/3d/transforms',
  camera: '/3d/camera',
  visibility: '/3d/visibility',
  pipeline: '/3d/pipeline',
  scenes: '/3d/scenes',
} as const

export type ThreeDWorkbench = keyof typeof THREE_D_ROUTES

export type ThreeDShareResult<State> =
  | { ok: true; value: State }
  | { ok: false; error: string }

const FALLBACK = 'The default preset will be used.'
const SCENE_CAMERA_IDS = Object.keys(SCENE_CAMERA_PRESETS) as SceneCameraPreset[]

class InvalidShareError extends Error {}

/** Rounds a continuous time to the two decimals a share link carries. */
export function quantizeTime(t: number): number {
  return Math.round(t * 100) / 100
}

export function formatShareNumber(value: number, decimals: number): string {
  const rounded = Number(value.toFixed(decimals))
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

/* ---------------------------------------------------------------- Field codecs */

interface FieldCodec<State> {
  key: string
  /** Whether the field belongs to the canonical URL of the state's mode. */
  relevant: (state: State) => boolean
  /** Canonical value; an empty string means "unset". */
  read: (state: State) => string
  write: (state: State, raw: string) => State
}

type Relevance<State> = (state: State) => boolean
const always = () => true

function parseNumber(key: string, raw: string, decimals: number): number {
  const pattern = decimals === 0
    ? /^-?(?:0|[1-9]\d*)$/
    : new RegExp(`^-?(?:0|[1-9]\\d*)(?:\\.\\d{1,${decimals}})?$`)
  if (!pattern.test(raw)) {
    const kind = decimals === 0 ? 'an integer' : `a number with at most ${decimals} decimals`
    throw new InvalidShareError(`The "${key}" setting must be ${kind}.`)
  }
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new InvalidShareError(`The "${key}" setting is outside the supported range.`)
  return Object.is(value, -0) ? 0 : value
}

function numberField<State>(
  key: string,
  decimals: number,
  get: (state: State) => number | null,
  set: (state: State, value: number) => State,
  relevant: Relevance<State> = always,
): FieldCodec<State> {
  return {
    key,
    relevant,
    read: state => {
      const value = get(state)
      return value === null ? '' : formatShareNumber(value, decimals)
    },
    write: (state, raw) => set(state, parseNumber(key, raw, decimals)),
  }
}

function enumField<State, Value extends string | number>(
  key: string,
  options: readonly Value[],
  get: (state: State) => Value | null,
  set: (state: State, value: Value) => State,
  relevant: Relevance<State> = always,
): FieldCodec<State> {
  const numeric = typeof options[0] === 'number'
  const decimals = options.every(option => Number.isInteger(option)) ? 0 : 2
  return {
    key,
    relevant,
    read: state => {
      const value = get(state)
      return value === null ? '' : String(value)
    },
    write: (state, raw) => {
      const value = numeric ? parseNumber(key, raw, decimals) : raw
      if (!isOneOf<Value>(value, options)) throw new InvalidShareError(`The "${key}" setting is not supported.`)
      return set(state, value)
    },
  }
}

function flagField<State>(
  key: string,
  get: (state: State) => boolean,
  set: (state: State, value: boolean) => State,
  relevant: Relevance<State> = always,
): FieldCodec<State> {
  return {
    key,
    relevant,
    read: state => (get(state) ? '1' : '0'),
    write: (state, raw) => {
      if (raw !== '0' && raw !== '1') throw new InvalidShareError(`The "${key}" toggle must be 0 or 1.`)
      return set(state, raw === '1')
    },
  }
}

interface RouteCodec<State, Mode extends string> {
  modeKey: string
  modes: readonly Mode[]
  defaultState: State
  modeOf: (state: State) => Mode
  defaultsFor: (mode: Mode) => State
  fields: readonly FieldCodec<State>[]
  /** Keys that only make sense together. */
  pairs: readonly (readonly [string, string])[]
  issues: (state: State) => string[]
}

/* ---------------------------------------------------------------- Query parsing */

function parseQuery(input: string): Map<string, string> {
  if (input.length > MAX_SHARED_URL_LENGTH) throw new InvalidShareError(`This share link is too long. ${FALLBACK}`)
  if (input.includes('#') || (input.includes('?') && !input.startsWith('?')) || input.indexOf('?', 1) !== -1) {
    throw new InvalidShareError(`This share link is malformed. ${FALLBACK}`)
  }
  const query = input.startsWith('?') ? input.slice(1) : input
  const values = new Map<string, string>()
  if (!query) return values
  for (const pair of query.split('&')) {
    const separator = pair.indexOf('=')
    if (separator <= 0 || separator !== pair.lastIndexOf('=')) {
      throw new InvalidShareError(`This share link is malformed. ${FALLBACK}`)
    }
    let key: string
    let value: string
    try {
      key = decodeURIComponent(pair.slice(0, separator))
      value = decodeURIComponent(pair.slice(separator + 1))
    } catch (error) {
      if (error instanceof URIError) throw new InvalidShareError(`This share link contains invalid URL encoding. ${FALLBACK}`)
      throw error
    }
    if (!key || !value) throw new InvalidShareError(`This share link contains an empty setting. ${FALLBACK}`)
    if (values.has(key)) throw new InvalidShareError(`A setting appears more than once. ${FALLBACK}`)
    values.set(key, value)
  }
  return values
}

function decode<State, Mode extends string>(codec: RouteCodec<State, Mode>, input: string): ThreeDShareResult<State> {
  try {
    const query = parseQuery(input)
    const allowed = new Set([codec.modeKey, ...codec.fields.map(({ key }) => key)])
    for (const key of query.keys()) {
      if (!allowed.has(key)) throw new InvalidShareError(`The link contains an unsupported setting. ${FALLBACK}`)
    }
    for (const [first, second] of codec.pairs) {
      if (query.has(first) !== query.has(second)) {
        throw new InvalidShareError(`The "${first}" and "${second}" settings must be shared together.`)
      }
    }
    const rawMode = query.get(codec.modeKey) ?? codec.modeOf(codec.defaultState)
    if (!isOneOf<Mode>(rawMode, codec.modes)) throw new InvalidShareError(`The "${codec.modeKey}" setting is not supported.`)

    let state = codec.defaultsFor(rawMode)
    for (const field of codec.fields) {
      const raw = query.get(field.key)
      if (raw !== undefined) state = field.write(state, raw)
    }
    const invalid = codec.issues(state)
    if (invalid.length > 0) {
      throw new InvalidShareError(`The ${invalid.join(', ')} setting is outside the supported range for this mode.`)
    }
    return { ok: true, value: state }
  } catch (error) {
    if (error instanceof InvalidShareError) {
      const message = error.message.endsWith(FALLBACK) ? error.message : `${error.message} ${FALLBACK}`
      return { ok: false, error: message }
    }
    throw error
  }
}

function encode<State, Mode extends string>(codec: RouteCodec<State, Mode>, state: State): string {
  const invalid = codec.issues(state)
  if (invalid.length > 0) throw new RangeError(`Cannot share invalid 3D settings: ${invalid.join(', ')}.`)
  const mode = codec.modeOf(state)
  const pairs: [string, string][] = []
  if (mode !== codec.modeOf(codec.defaultState)) pairs.push([codec.modeKey, mode])
  const base = codec.defaultsFor(mode)
  for (const field of codec.fields) {
    if (!field.relevant(state)) continue
    const value = field.read(state)
    if (value !== '' && value !== field.read(base)) pairs.push([field.key, value])
  }
  const query = pairs.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')
  if (query.length + 1 > MAX_SHARED_URL_LENGTH) {
    throw new RangeError(`A share URL must not exceed ${MAX_SHARED_URL_LENGTH} characters.`)
  }
  return query ? `?${query}` : ''
}

/* ---------------------------------------------------------------- Transforms */

const isSingle = (state: TransformsState) => state.mode === 'single'
const isOrder = (state: TransformsState) => state.mode === 'order'

function poseField(key: 'rx' | 'ry' | 'rz' | 'sx' | 'sy' | 'sz' | 'tx' | 'ty' | 'tz', decimals: number) {
  return numberField<TransformsState>(
    key, decimals, state => state.pose[key], (state, value) => ({ ...state, pose: { ...state.pose, [key]: value } }), isSingle,
  )
}

const transformsCodec: RouteCodec<TransformsState, TransformsMode> = {
  modeKey: 'mode',
  modes: TRANSFORMS_MODES,
  defaultState: DEFAULT_TRANSFORMS,
  modeOf: state => state.mode,
  defaultsFor: mode => ({ ...DEFAULT_TRANSFORMS, mode }),
  fields: [
    poseField('rx', 0), poseField('ry', 0), poseField('rz', 0),
    poseField('sx', 2), poseField('sy', 2), poseField('sz', 2),
    poseField('tx', 2), poseField('ty', 2), poseField('tz', 2),
    enumField('render', RENDER_MODES, state => state.render, (state, render) => ({ ...state, render })),
    flagField('diag', state => state.diagonals, (state, diagonals) => ({ ...state, diagonals })),
    flagField('axes', state => state.axes, (state, axes) => ({ ...state, axes })),
    flagField('ghost', state => state.ghost, (state, ghost) => ({ ...state, ghost }), isSingle),
    flagField('trail', state => state.trail, (state, trail) => ({ ...state, trail }), isSingle),
    enumField('v', VERTEX_INDICES, state => state.vertex, (state, vertex) => ({ ...state, vertex }), isSingle),
    enumField('proj', PROJECTIONS, state => state.projection, (state, projection) => ({ ...state, projection })),
    enumField('order', TRANSFORM_ORDERS, state => state.order, (state, order) => ({ ...state, order }), isOrder),
    enumField('axis', AXES, state => state.axis, (state, axis) => ({ ...state, axis }), isOrder),
    numberField('offset', 2, state => state.offset, (state, offset) => ({ ...state, offset }), isOrder),
    numberField('angle', 0, state => state.angle, (state, angle) => ({ ...state, angle }), isOrder),
    numberField('t', 2, state => state.t, (state, t) => ({ ...state, t }), isOrder),
  ],
  pairs: [],
  issues: transformsIssues,
}

/* ---------------------------------------------------------------- Camera */

const cameraIn = (...modes: CameraMode[]) => (state: CameraState) => modes.includes(state.mode)

function cameraRotationField(key: 'rx' | 'ry' | 'rz') {
  return numberField<CameraState>(
    key, 0, state => state.rotation[key], (state, value) => ({ ...state, rotation: { ...state.rotation, [key]: value } }),
  )
}

const cameraCodec: RouteCodec<CameraState, CameraMode> = {
  modeKey: 'mode',
  modes: CAMERA_MODES,
  defaultState: DEFAULT_CAMERA,
  modeOf: state => state.mode,
  defaultsFor: defaultCameraState,
  fields: [
    enumField('proj', PROJECTIONS, state => state.projection, (state, projection) => ({ ...state, projection }), cameraIn('inspector', 'relative')),
    numberField('fov', 0, state => state.fov, (state, fov) => ({ ...state, fov })),
    numberField('ortho', 2, state => state.ortho, (state, ortho) => ({ ...state, ortho }), cameraIn('inspector', 'relative')),
    numberField('dist', 2, state => state.dist, (state, dist) => ({ ...state, dist }), cameraIn('inspector', 'projections')),
    cameraRotationField('rx'), cameraRotationField('ry'), cameraRotationField('rz'),
    enumField('v', VERTEX_INDICES, state => state.vertex, (state, vertex) => ({ ...state, vertex }), cameraIn('inspector', 'projections')),
    enumField('obs', OBSERVER_PRESETS, state => state.observer, (state, observer) => ({ ...state, observer }), cameraIn('inspector', 'relative')),
    numberField('dz', 2, state => state.dz, (state, dz) => ({ ...state, dz }), cameraIn('relative')),
    enumField('action', RELATIVE_ACTIONS, state => state.action, (state, action) => ({ ...state, action }), cameraIn('relative')),
    flagField('showObs', state => state.showObserver, (state, showObserver) => ({ ...state, showObserver }), cameraIn('relative')),
  ],
  pairs: [],
  issues: cameraIssues,
}

/* ---------------------------------------------------------------- Visibility */

const visibilityIn = (...modes: VisibilityMode[]) => (state: VisibilityState) => modes.includes(state.mode)

function visibilityRotationField(key: 'rx' | 'ry' | 'rz') {
  return numberField<VisibilityState>(
    key, 0, state => state.rotation[key], (state, value) => ({ ...state, rotation: { ...state.rotation, [key]: value } }),
  )
}

const visibilityCodec: RouteCodec<VisibilityState, VisibilityMode> = {
  modeKey: 'mode',
  modes: VISIBILITY_MODES,
  defaultState: DEFAULT_VISIBILITY,
  modeOf: state => state.mode,
  defaultsFor: defaultVisibilityState,
  fields: [
    visibilityRotationField('rx'), visibilityRotationField('ry'), visibilityRotationField('rz'),
    flagField('cull', state => state.cull, (state, cull) => ({ ...state, cull }), visibilityIn('culling')),
    flagField('normals', state => state.normals, (state, normals) => ({ ...state, normals }), visibilityIn('culling')),
    enumField('grid', TRIANGLE_GRIDS, state => state.grid, (state, grid) => ({ ...state, grid }), visibilityIn('triangle')),
    numberField('px', 0, state => state.pixel?.x ?? null,
      (state, x) => ({ ...state, pixel: { x, y: state.pixel?.y ?? 0 } }), visibilityIn('triangle', 'depth')),
    numberField('py', 0, state => state.pixel?.y ?? null,
      (state, y) => ({ ...state, pixel: { x: state.pixel?.x ?? 0, y } }), visibilityIn('triangle', 'depth')),
    flagField('zbuf', state => state.zbuffer, (state, zbuffer) => ({ ...state, zbuffer }), visibilityIn('depth')),
    numberField('step', 0, state => state.step, (state, step) => ({ ...state, step }), visibilityIn('triangle')),
  ],
  pairs: [['px', 'py']],
  issues: visibilityIssues,
}

/* ---------------------------------------------------------------- Pipeline */

const isTrace = (state: PipelineState) => state.mode === 'pipeline'
const isParallel = (state: PipelineState) => state.mode === 'parallel'

function pipelineVectorField<Group extends 'rotation' | 'scale' | 'translation'>(
  group: Group,
  key: keyof PipelineState[Group] & string,
  decimals: number,
) {
  return numberField<PipelineState>(
    key,
    decimals,
    state => (state[group] as unknown as Record<string, number>)[key],
    (state, value) => ({ ...state, [group]: { ...state[group], [key]: value } }),
    isTrace,
  )
}

const pipelineCodec: RouteCodec<PipelineState, PipelineMode> = {
  modeKey: 'mode',
  modes: PIPELINE_MODES,
  defaultState: DEFAULT_PIPELINE,
  modeOf: state => state.mode,
  defaultsFor: defaultPipelineState,
  fields: [
    pipelineVectorField('rotation', 'rx', 0), pipelineVectorField('rotation', 'ry', 0), pipelineVectorField('rotation', 'rz', 0),
    pipelineVectorField('scale', 'sx', 2), pipelineVectorField('scale', 'sy', 2), pipelineVectorField('scale', 'sz', 2),
    pipelineVectorField('translation', 'tx', 2), pipelineVectorField('translation', 'ty', 2), pipelineVectorField('translation', 'tz', 2),
    enumField('proj', PROJECTIONS, state => state.projection, (state, projection) => ({ ...state, projection }), isTrace),
    enumField('v', VERTEX_INDICES, state => state.vertex, (state, vertex) => ({ ...state, vertex }), isTrace),
    numberField('px', 0, state => state.pixel?.x ?? null, (state, x) => ({ ...state, pixel: { x, y: state.pixel?.y ?? 0 } }), isTrace),
    numberField('py', 0, state => state.pixel?.y ?? null, (state, y) => ({ ...state, pixel: { x: state.pixel?.x ?? 0, y } }), isTrace),
    numberField('step', 0, state => state.step, (state, step) => ({ ...state, step })),
    enumField('exec', PARALLEL_EXECS, state => state.exec, (state, exec) => ({ ...state, exec }), isParallel),
    enumField('cubes', PARALLEL_CUBE_COUNTS, state => state.cubes, (state, cubes) => ({ ...state, cubes }), isParallel),
    enumField('batch', PARALLEL_BATCH_SIZES, state => state.batch, (state, batch) => ({ ...state, batch }), isParallel),
  ],
  pairs: [['px', 'py']],
  issues: pipelineIssues,
}

/* ---------------------------------------------------------------- Scenes */

const sceneIn = (...scenes: SceneId[]) => (state: ScenesState) => scenes.includes(state.scene)
const notTunnel = sceneIn('wave', 'helix', 'exploded')

const scenesCodec: RouteCodec<ScenesState, SceneId> = {
  modeKey: 'scene',
  modes: SCENE_IDS,
  defaultState: DEFAULT_SCENES,
  modeOf: state => state.scene,
  defaultsFor: defaultScenesState,
  fields: [
    enumField('pattern', WAVE_PATTERNS, state => state.pattern, (state, pattern) => ({ ...state, pattern }), sceneIn('wave')),
    enumField('grid', WAVE_GRIDS, state => state.grid, (state, grid) => ({ ...state, grid }), sceneIn('wave')),
    numberField('amp', 2, state => state.amplitude, (state, amplitude) => ({ ...state, amplitude }), sceneIn('wave')),
    numberField('freq', 2, state => state.frequency, (state, frequency) => ({ ...state, frequency }), sceneIn('wave')),
    enumField('speed', PLAYBACK_SPEEDS, state => state.speed, (state, speed) => ({ ...state, speed })),
    enumField('palette', WAVE_PALETTES, state => state.palette, (state, palette) => ({ ...state, palette })),
    enumField('render', SCENE_RENDER_MODES, state => state.render, (state, render) => ({ ...state, render }), notTunnel),
    enumField('proj', PROJECTIONS, state => state.projection, (state, projection) => ({ ...state, projection })),
    enumField('cam', SCENE_CAMERA_IDS, state => state.camera, (state, camera) => ({ ...state, camera }), notTunnel),
    numberField('yaw', 0, state => state.yaw, (state, yaw) => ({ ...state, yaw })),
    numberField('pitch', 0, state => state.pitch, (state, pitch) => ({ ...state, pitch })),
    flagField(
      'orbit', state => state.autoOrbit, (state, autoOrbit) => ({ ...state, autoOrbit }),
      state => state.scene === 'wave' && state.camera === 'orbit' && state.yaw === null,
    ),
    numberField('count', 0, state => state.count, (state, count) => ({ ...state, count }), sceneIn('tunnel', 'helix')),
    numberField('twist', 0, state => state.twist, (state, twist) => ({ ...state, twist }), sceneIn('tunnel')),
    numberField('turns', 2, state => state.turns, (state, turns) => ({ ...state, turns }), sceneIn('helix')),
    numberField('radius', 2, state => state.radius, (state, radius) => ({ ...state, radius }), sceneIn('helix')),
    numberField('explode', 2, state => state.explode, (state, explode) => ({ ...state, explode }), sceneIn('exploded')),
    flagField('track', state => state.track, (state, track) => ({ ...state, track }), sceneIn('exploded')),
    numberField('t', 2, state => state.t, (state, t) => ({ ...state, t })),
  ],
  pairs: [['yaw', 'pitch']],
  issues: scenesIssues,
}

/* ---------------------------------------------------------------- Public API */

export function parseTransformsShare(search: string) {
  return decode(transformsCodec, search)
}

export function encodeTransformsShare(state: TransformsState) {
  return encode(transformsCodec, state)
}

export function parseCameraShare(search: string) {
  return decode(cameraCodec, search)
}

export function encodeCameraShare(state: CameraState) {
  return encode(cameraCodec, state)
}

export function parseVisibilityShare(search: string) {
  return decode(visibilityCodec, search)
}

export function encodeVisibilityShare(state: VisibilityState) {
  return encode(visibilityCodec, state)
}

export function parsePipelineShare(search: string) {
  return decode(pipelineCodec, search)
}

export function encodePipelineShare(state: PipelineState) {
  return encode(pipelineCodec, state)
}

export function parseScenesShare(search: string) {
  return decode(scenesCodec, search)
}

export function encodeScenesShare(state: ScenesState) {
  return encode(scenesCodec, state)
}

/** Every route key in canonical order, for documentation and tests. */
export const THREE_D_SHARE_KEYS: Record<ThreeDWorkbench, readonly string[]> = {
  transforms: [transformsCodec.modeKey, ...transformsCodec.fields.map(({ key }) => key)],
  camera: [cameraCodec.modeKey, ...cameraCodec.fields.map(({ key }) => key)],
  visibility: [visibilityCodec.modeKey, ...visibilityCodec.fields.map(({ key }) => key)],
  pipeline: [pipelineCodec.modeKey, ...pipelineCodec.fields.map(({ key }) => key)],
  scenes: [scenesCodec.modeKey, ...scenesCodec.fields.map(({ key }) => key)],
}

/* ---------------------------------------------------------------- Explicit pose handoff */

/** `Inspect in Camera →`: the camera workbench orbits a cube at the origin, so it takes rotation, projection, and vertex. */
export function cameraHandoff(state: TransformsState): CameraState {
  const { rx, ry, rz } = state.pose
  return { ...DEFAULT_CAMERA, rotation: { rx, ry, rz }, projection: state.projection, vertex: state.vertex ?? 6 }
}

/** `Trace V{k} in Pipeline →`: the full SRT pose, projection, and vertex, starting at stage `0`. */
export function pipelineHandoff(state: TransformsState): PipelineState {
  const { rx, ry, rz, sx, sy, sz, tx, ty, tz } = state.pose
  return {
    ...DEFAULT_PIPELINE,
    rotation: { rx, ry, rz },
    scale: { sx, sy, sz },
    translation: { tx, ty, tz },
    projection: state.projection,
    vertex: state.vertex ?? 6,
  }
}

/** `Trace V{k} in Pipeline →` from `Camera Inspector`: the cube there has unit scale and no translation. */
export function cameraPipelineHandoff(state: CameraState): PipelineState {
  return { ...DEFAULT_PIPELINE, rotation: { ...state.rotation }, projection: state.projection, vertex: state.vertex }
}

export function cameraHandoffHref(state: TransformsState): string {
  return `${THREE_D_ROUTES.camera}${encodeCameraShare(cameraHandoff(state))}`
}

export function pipelineHandoffHref(state: TransformsState): string {
  return `${THREE_D_ROUTES.pipeline}${encodePipelineShare(pipelineHandoff(state))}`
}

export function cameraPipelineHandoffHref(state: CameraState): string {
  return `${THREE_D_ROUTES.pipeline}${encodePipelineShare(cameraPipelineHandoff(state))}`
}
