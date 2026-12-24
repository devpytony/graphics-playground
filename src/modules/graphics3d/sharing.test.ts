import { describe, expect, it } from 'vitest'
import type { CameraState, PipelineState, ScenesState, TransformsState, VisibilityState } from './types'
import {
  DEFAULT_CAMERA, DEFAULT_PIPELINE, DEFAULT_SCENES, DEFAULT_TRANSFORMS, DEFAULT_VISIBILITY, MATRIX_ALIASES,
  cameraPresets, defaultCameraState, defaultPipelineState, defaultScenesState, defaultVisibilityState, pipelinePresets,
  scenesPresets, transformsPresets, visibilityPresets,
} from './presets'
import type { ThreeDPreset } from './presets'
import {
  MAX_SHARED_URL_LENGTH, THREE_D_ROUTES, THREE_D_SHARE_KEYS, cameraHandoff, cameraHandoffHref, cameraPipelineHandoff,
  cameraPipelineHandoffHref, encodeCameraShare, encodePipelineShare, encodeScenesShare, encodeTransformsShare,
  encodeVisibilityShare, formatShareNumber,
  parseCameraShare, parsePipelineShare, parseScenesShare, parseTransformsShare, parseVisibilityShare, pipelineHandoff,
  pipelineHandoffHref, quantizeTime,
} from './sharing'
import type { ThreeDShareResult, ThreeDWorkbench } from './sharing'

interface Codec<State> {
  parse: (search: string) => ThreeDShareResult<State>
  encode: (state: State) => string
  presets: readonly ThreeDPreset<State>[]
  defaults: State
}

/** Erases the state type so all five route codecs can be iterated together. */
function erase<State>(codec: Codec<State>): Codec<unknown> {
  return codec as unknown as Codec<unknown>
}

const codecs: Record<ThreeDWorkbench, Codec<unknown>> = {
  transforms: erase({ parse: parseTransformsShare, encode: encodeTransformsShare, presets: transformsPresets, defaults: DEFAULT_TRANSFORMS }),
  camera: erase({ parse: parseCameraShare, encode: encodeCameraShare, presets: cameraPresets, defaults: DEFAULT_CAMERA }),
  visibility: erase({ parse: parseVisibilityShare, encode: encodeVisibilityShare, presets: visibilityPresets, defaults: DEFAULT_VISIBILITY }),
  pipeline: erase({ parse: parsePipelineShare, encode: encodePipelineShare, presets: pipelinePresets, defaults: DEFAULT_PIPELINE }),
  scenes: erase({ parse: parseScenesShare, encode: encodeScenesShare, presets: scenesPresets, defaults: DEFAULT_SCENES }),
}

const workbenches = Object.keys(THREE_D_ROUTES) as ThreeDWorkbench[]

function query(href: string) {
  const index = href.indexOf('?')
  return index === -1 ? '' : href.slice(index)
}

function value<State>(result: ThreeDShareResult<State>): State {
  if (!result.ok) throw new Error(result.error)
  return result.value
}

function roundTrip<State>(parse: (search: string) => ThreeDShareResult<State>, encode: (state: State) => string, state: State) {
  const search = encode(state)
  expect(value(parse(search))).toEqual(state)
  return search
}

function keysOf(search: string) {
  return search ? search.slice(1).split('&').map(pair => pair.split('=')[0]) : []
}

describe('canonical 3D share links', () => {
  it('opens every default route without query parameters', () => {
    for (const workbench of workbenches) {
      const { parse, encode, defaults } = codecs[workbench]
      expect(value(parse(''))).toEqual(defaults)
      expect(value(parse('?'))).toEqual(defaults)
      expect(encode(defaults)).toBe('')
    }
  })

  it('round-trips every curated preset through its canonical link', () => {
    for (const workbench of workbenches) {
      const { parse, encode, presets } = codecs[workbench]
      for (const preset of presets) {
        expect(preset.href.split('?')[0], preset.id).toBe(THREE_D_ROUTES[workbench])
        expect(value(parse(query(preset.href))), preset.id).toEqual(preset.state)
        expect(`${THREE_D_ROUTES[workbench]}${encode(preset.state)}`, preset.id).toBe(preset.href)
      }
    }
  })

  it('accepts the design-matrix spellings with explicit defaults and canonicalizes them', () => {
    const presets = workbenches.flatMap(workbench => codecs[workbench].presets.map(preset => ({ workbench, preset })))
    for (const alias of MATRIX_ALIASES) {
      const { workbench, preset } = presets.find(({ preset }) => preset.id === alias.presetId)!
      const { parse, encode } = codecs[workbench]
      const parsed = value(parse(query(alias.href)))
      expect(parsed, alias.href).toEqual(preset.state)
      expect(`${THREE_D_ROUTES[workbench]}${encode(parsed)}`).toBe(preset.href)
    }
    expect(value(parseVisibilityShare('?mode=depth&zbuf=0')).zbuffer).toBe(false)
  })

  it('emits keys in the documented canonical order', () => {
    expect(THREE_D_SHARE_KEYS.transforms).toEqual([
      'mode', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz', 'tx', 'ty', 'tz', 'render', 'diag', 'axes', 'ghost', 'trail', 'v', 'proj',
      'order', 'axis', 'offset', 'angle', 't',
    ])
    expect(THREE_D_SHARE_KEYS.camera).toEqual(['mode', 'proj', 'fov', 'ortho', 'dist', 'rx', 'ry', 'rz', 'v', 'obs', 'dz', 'action', 'showObs'])
    expect(THREE_D_SHARE_KEYS.visibility).toEqual(['mode', 'rx', 'ry', 'rz', 'cull', 'normals', 'grid', 'px', 'py', 'zbuf', 'step'])
    expect(THREE_D_SHARE_KEYS.pipeline).toEqual([
      'mode', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz', 'tx', 'ty', 'tz', 'proj', 'v', 'px', 'py', 'step', 'exec', 'cubes', 'batch',
    ])
    expect(THREE_D_SHARE_KEYS.scenes).toEqual([
      'scene', 'pattern', 'grid', 'amp', 'freq', 'speed', 'palette', 'render', 'proj', 'cam', 'yaw', 'pitch', 'orbit', 'count', 'twist',
      'turns', 'radius', 'explode', 'track', 't',
    ])

    const search = encodeTransformsShare({
      ...DEFAULT_TRANSFORMS,
      pose: { rx: -40, ry: 135, rz: 0, sx: 1.25, sy: 1, sz: 0.5, tx: -0.75, ty: 0, tz: 1.5 },
      render: 'solid-wireframe', diagonals: true, trail: true, vertex: 2, projection: 'orthographic',
    })
    expect(search).toBe('?rx=-40&ry=135&rz=0&sx=1.25&sz=0.5&tx=-0.75&tz=1.5&render=solid-wireframe&diag=1&trail=1&v=2&proj=orthographic')
    const keys = keysOf(search)
    const order = THREE_D_SHARE_KEYS.transforms
    expect([...keys].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(keys)
  })
})

describe('restoring configured and paused 3D scenes', () => {
  it('restores transforms poses, layers, and a paused Order Matters frame', () => {
    roundTrip(parseTransformsShare, encodeTransformsShare, {
      ...DEFAULT_TRANSFORMS,
      pose: { rx: 180, ry: -180, rz: 45, sx: 2, sy: 0.25, sz: 1.5, tx: 2, ty: -2, tz: 0.4 },
      render: 'vertices', axes: true, ghost: true, vertex: 0,
    } satisfies TransformsState)
    const order = roundTrip(parseTransformsShare, encodeTransformsShare, {
      ...DEFAULT_TRANSFORMS, mode: 'order', order: 'tr', axis: 'x', offset: 0.75, angle: 270, t: 2.37, render: 'wireframe',
    } satisfies TransformsState)
    expect(order).toBe('?mode=order&render=wireframe&order=tr&axis=x&offset=0.75&angle=270&t=2.37')
  })

  it('restores camera modes, the inspected vertex, and relative-motion settings', () => {
    expect(roundTrip(parseCameraShare, encodeCameraShare, {
      ...DEFAULT_CAMERA, projection: 'orthographic', ortho: 3.25, dist: 6.5, vertex: 3, observer: 'top', rotation: { rx: -15, ry: 60, rz: 5 },
    } satisfies CameraState)).toBe('?proj=orthographic&ortho=3.25&dist=6.5&rx=-15&ry=60&rz=5&v=3&obs=top')
    roundTrip(parseCameraShare, encodeCameraShare, { ...defaultCameraState('projections'), fov: 30, dist: 8.5, vertex: 1 } satisfies CameraState)
    roundTrip(parseCameraShare, encodeCameraShare, {
      ...defaultCameraState('relative'), dz: 2.5, action: 'camera', showObserver: true, observer: 'side',
    } satisfies CameraState)
  })

  it('restores visibility pixels, z-buffer toggles, and a paused triangle step', () => {
    expect(roundTrip(parseVisibilityShare, encodeVisibilityShare, {
      ...defaultVisibilityState('triangle'), grid: 24, pixel: { x: 0, y: 23 }, step: 0,
    } satisfies VisibilityState)).toBe('?mode=triangle&grid=24&px=0&py=23&step=0')
    roundTrip(parseVisibilityShare, encodeVisibilityShare, {
      ...defaultVisibilityState('depth'), zbuffer: false, pixel: { x: 399, y: 299 }, rotation: { rx: 10, ry: -20, rz: 30 },
    } satisfies VisibilityState)
    expect(roundTrip(parseVisibilityShare, encodeVisibilityShare, {
      ...DEFAULT_VISIBILITY, cull: false, normals: false,
    } satisfies VisibilityState)).toBe('?cull=0&normals=0')
  })

  it('restores the traced SRT pose, loupe pixel, stage, and paused parallel tick', () => {
    expect(roundTrip(parsePipelineShare, encodePipelineShare, {
      ...DEFAULT_PIPELINE,
      scale: { sx: 1.5, sy: 1, sz: 1 },
      translation: { tx: -5, ty: 4, tz: -15 },
      projection: 'orthographic', vertex: 5, pixel: { x: 210, y: 140 }, step: 7,
    } satisfies PipelineState)).toBe('?sx=1.5&tx=-5&ty=4&tz=-15&proj=orthographic&v=5&px=210&py=140&step=7')
    expect(roundTrip(parsePipelineShare, encodePipelineShare, {
      ...defaultPipelineState('parallel'), exec: 'seq', cubes: 256, batch: 32, step: 2048,
    } satisfies PipelineState)).toBe('?mode=parallel&step=2048&exec=seq&cubes=256&batch=32')
    roundTrip(parsePipelineShare, encodePipelineShare, { ...defaultPipelineState('parallel'), step: 0 } satisfies PipelineState)
  })

  it('restores every composition with an explicit grid, custom orbit, and paused moment', () => {
    expect(roundTrip(parseScenesShare, encodeScenesShare, {
      ...DEFAULT_SCENES, pattern: 'spiral', grid: 32, amplitude: 0.85, frequency: 3.5, speed: 0.25, palette: 'spectrum',
      render: 'wireframe', projection: 'orthographic', camera: 'top', yaw: -30, pitch: 0, t: 4.25,
    } satisfies ScenesState)).toBe(
      '?pattern=spiral&grid=32&amp=0.85&freq=3.5&speed=0.25&palette=spectrum&render=wireframe&proj=orthographic&cam=top&yaw=-30&pitch=0&t=4.25',
    )
    roundTrip(parseScenesShare, encodeScenesShare, { ...defaultScenesState('tunnel'), count: 36, twist: 0, yaw: 20, pitch: -20, t: 0 } satisfies ScenesState)
    roundTrip(parseScenesShare, encodeScenesShare, { ...defaultScenesState('helix'), count: 10, turns: 2.75, radius: 2.4, camera: 'side' } satisfies ScenesState)
    expect(roundTrip(parseScenesShare, encodeScenesShare, {
      ...defaultScenesState('exploded'), explode: 0.35, track: false, t: 12.5,
    } satisfies ScenesState)).toBe('?scene=exploded&explode=0.35&track=0&t=12.5')
    expect(value(parseScenesShare('?scene=exploded&track=1'))).toEqual(defaultScenesState('exploded'))
  })

  it('shares a disabled Cube Wave auto-orbit only where the camera could orbit', () => {
    const still: ScenesState = { ...DEFAULT_SCENES, autoOrbit: false }
    expect(encodeScenesShare(DEFAULT_SCENES)).toBe('')
    expect(roundTrip(parseScenesShare, encodeScenesShare, still)).toBe('?orbit=0')
    expect(roundTrip(parseScenesShare, encodeScenesShare, { ...still, pattern: 'radial', t: 1.6 })).toBe('?pattern=radial&orbit=0&t=1.6')
    expect(value(parseScenesShare('?orbit=1'))).toEqual(DEFAULT_SCENES)
    expect(encodeScenesShare({ ...still, camera: 'top', projection: 'orthographic' })).toBe('?proj=orthographic&cam=top')
    expect(encodeScenesShare({ ...still, yaw: 8, pitch: 18 })).toBe('?yaw=8&pitch=18')
    expect(encodeScenesShare({ ...defaultScenesState('helix'), autoOrbit: false })).toBe('?scene=helix')
  })

  it('accepts route settings unused by the current mode and drops them from the canonical link', () => {
    const culling = value(parseVisibilityShare('?zbuf=0&grid=24'))
    expect(culling).toMatchObject({ mode: 'culling', zbuffer: false, grid: 24 })
    expect(encodeVisibilityShare(culling)).toBe('')
    expect(encodeTransformsShare({ ...DEFAULT_TRANSFORMS, mode: 'order', ghost: true, vertex: 4 })).toBe('?mode=order')
    expect(encodeScenesShare({ ...defaultScenesState('tunnel'), pattern: 'radial', explode: 0.5 })).toBe('?scene=tunnel')
  })

  it('quantizes continuous time and formats canonical numbers', () => {
    expect(quantizeTime(4.2549)).toBe(4.25)
    expect(quantizeTime(1.005 + 1e-9)).toBe(1.01)
    expect(formatShareNumber(-0, 2)).toBe('0')
    expect(formatShareNumber(1.5, 2)).toBe('1.5')
    expect(formatShareNumber(2, 2)).toBe('2')
    expect(encodeScenesShare({ ...DEFAULT_SCENES, t: quantizeTime(3.14159) })).toBe('?t=3.14')
  })
})

describe('rejecting unsafe 3D share links', () => {
  const fallback = 'The default preset will be used.'

  function rejects(parse: (search: string) => ThreeDShareResult<unknown>, search: string, message?: RegExp) {
    const result = parse(search)
    expect(result.ok, search).toBe(false)
    if (result.ok) return
    expect(result.error.endsWith(fallback), result.error).toBe(true)
    if (message) expect(result.error).toMatch(message)
  }

  it('rejects malformed, unknown, duplicate, empty, and oversized queries on every route', () => {
    for (const workbench of workbenches) {
      const { parse } = codecs[workbench]
      rejects(parse, '?unknown=1', /unsupported setting/)
      rejects(parse, '?a', /malformed/)
      rejects(parse, '?a=1=2', /malformed/)
      rejects(parse, '?=1', /malformed/)
      rejects(parse, '?mode=%E0%A4%A', /invalid URL encoding/)
      rejects(parse, '?proj=', /empty setting/)
      rejects(parse, '?x=1#frag', /malformed/)
      rejects(parse, `?${'a'.repeat(MAX_SHARED_URL_LENGTH)}=1`, /too long/)
    }
    rejects(parseTransformsShare, '?rx=10&rx=10', /more than once/)
    rejects(parseCameraShare, '?v=1&v=2', /more than once/)
    rejects(parseScenesShare, '?scene=wave&scene=helix', /more than once/)
    rejects(parseTransformsShare, '?mode=single?rx=1', /malformed/)
  })

  it('rejects malformed numbers and invalid enums', () => {
    for (const search of ['?rx=abc', '?rx=1e2', '?rx=01', '?rx=22.5', '?rx=+5', '?rx=.5', '?sx=1.', '?sx=0.125', '?v=6.0', '?rx=Infinity']) {
      rejects(parseTransformsShare, search)
    }
    rejects(parseTransformsShare, '?render=shaded', /"render" setting is not supported/)
    rejects(parseTransformsShare, '?mode=animated', /"mode" setting is not supported/)
    rejects(parseTransformsShare, '?diag=yes', /toggle must be 0 or 1/)
    rejects(parseCameraShare, '?obs=front')
    rejects(parseVisibilityShare, '?mode=triangle&grid=32')
    rejects(parsePipelineShare, '?mode=parallel&cubes=1000')
    rejects(parsePipelineShare, '?mode=parallel&batch=16.0')
    rejects(parseScenesShare, '?scene=cathedral')
    rejects(parseScenesShare, '?speed=3')
    rejects(parseScenesShare, '?grid=20')
    rejects(parseScenesShare, '?cam=bird')
    rejects(parseScenesShare, '?render=vertices')
  })

  it('rejects out-of-range values and settings that do not apply to the mode', () => {
    rejects(parseTransformsShare, '?rx=181', /rotation setting is outside/)
    rejects(parseTransformsShare, '?sx=2.5', /scale/)
    rejects(parseTransformsShare, '?tx=-2.01', /translation/)
    rejects(parseTransformsShare, '?v=8')
    rejects(parseTransformsShare, '?t=1.5', /\bt setting/)
    rejects(parseTransformsShare, '?mode=order&angle=20', /angle/)
    rejects(parseCameraShare, '?fov=10', /fov/)
    rejects(parseCameraShare, '?mode=projections&dist=4', /dist/)
    rejects(parseCameraShare, '?dz=3', /dz/)
    rejects(parseVisibilityShare, '?px=1&py=1', /pixel/)
    rejects(parseVisibilityShare, '?mode=triangle&px=3', /"px" and "py"/)
    rejects(parseVisibilityShare, '?mode=triangle&grid=20&step=400', /step/)
    rejects(parseVisibilityShare, '?step=4', /step/)
    rejects(parseVisibilityShare, '?mode=depth&px=400&py=0', /pixel/)
    rejects(parsePipelineShare, '?step=8', /step/)
    rejects(parsePipelineShare, '?step=-1', /step/)
    rejects(parsePipelineShare, '?mode=parallel&cubes=16&batch=16&step=9', /step/)
    rejects(parsePipelineShare, '?tz=5', /translation/)
    rejects(parsePipelineShare, '?mode=parallel&px=1&py=1', /pixel/)
    rejects(parseScenesShare, '?amp=2.5', /amplitude/)
    rejects(parseScenesShare, '?t=3600.01')
    rejects(parseScenesShare, '?scene=tunnel&render=solid', /render/)
    rejects(parseScenesShare, '?scene=tunnel&cam=orbit', /camera/)
    rejects(parseScenesShare, '?scene=tunnel&yaw=30&pitch=0', /yaw/)
    rejects(parseScenesShare, '?scene=helix&count=40', /count/)
    rejects(parseScenesShare, '?yaw=10', /"yaw" and "pitch"/)
    rejects(parseScenesShare, '?scene=exploded&explode=1.5', /explode/)
  })

  it('refuses to encode invalid settings', () => {
    expect(() => encodeTransformsShare({ ...DEFAULT_TRANSFORMS, angle: 10 })).toThrow(RangeError)
    expect(() => encodePipelineShare({ ...DEFAULT_PIPELINE, step: null })).toThrow(RangeError)
    expect(() => encodeScenesShare({ ...DEFAULT_SCENES, t: 1.234 })).toThrow(RangeError)
  })
})

describe('explicit pose handoff', () => {
  const rotated: TransformsState = {
    ...DEFAULT_TRANSFORMS,
    pose: { rx: 40, ry: 65, rz: -10, sx: 1.2, sy: 0.8, sz: 1, tx: 0.5, ty: -0.25, tz: 0 },
    projection: 'orthographic',
    vertex: 5,
  }

  it('opens Camera with the transferred rotation, projection, and vertex', () => {
    expect(cameraHandoff(rotated)).toEqual({
      ...DEFAULT_CAMERA, rotation: { rx: 40, ry: 65, rz: -10 }, projection: 'orthographic', vertex: 5,
    })
    const href = cameraHandoffHref(rotated)
    expect(href).toBe('/3d/camera?proj=orthographic&rx=40&ry=65&rz=-10&v=5')
    expect(value(parseCameraShare(query(href)))).toEqual(cameraHandoff(rotated))
    expect(cameraHandoff(DEFAULT_TRANSFORMS).vertex).toBe(6)
  })

  it('opens Pipeline with the exact SRT pose, projection, and vertex at stage 0', () => {
    expect(pipelineHandoff(rotated)).toEqual({
      ...DEFAULT_PIPELINE,
      rotation: { rx: 40, ry: 65, rz: -10 },
      scale: { sx: 1.2, sy: 0.8, sz: 1 },
      translation: { tx: 0.5, ty: -0.25, tz: 0 },
      projection: 'orthographic',
      vertex: 5,
      step: 0,
    })
    const href = pipelineHandoffHref(rotated)
    expect(href).toBe('/3d/pipeline?rx=40&ry=65&rz=-10&sx=1.2&sy=0.8&tx=0.5&ty=-0.25&proj=orthographic&v=5')
    expect(value(parsePipelineShare(query(href)))).toEqual(pipelineHandoff(rotated))
    expect(pipelineHandoffHref(DEFAULT_TRANSFORMS)).toBe('/3d/pipeline')
  })

  it('traces the inspected camera vertex in Pipeline with a unit-scale cube at the origin', () => {
    const inspected = { ...DEFAULT_CAMERA, rotation: { rx: 12, ry: -70, rz: 5 }, projection: 'orthographic' as const, vertex: 2 as const, dist: 7 }
    expect(cameraPipelineHandoff(inspected)).toEqual({
      ...DEFAULT_PIPELINE, rotation: { rx: 12, ry: -70, rz: 5 }, projection: 'orthographic', vertex: 2,
    })
    const href = cameraPipelineHandoffHref(inspected)
    expect(href).toBe('/3d/pipeline?rx=12&ry=-70&rz=5&proj=orthographic&v=2')
    expect(value(parsePipelineShare(query(href)))).toEqual(cameraPipelineHandoff(inspected))
  })
})
