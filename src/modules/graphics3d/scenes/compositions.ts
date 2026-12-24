import type { CameraSpec, Mat4, Projection, SceneCameraPreset, SceneId, ScenesState, Vec3, WaveGrid } from '../types'
import { degToRad } from '../math/vec'
import { mat4, multiply, orbitEye, rotationXYZ, rotationY, rotationZ, transformPoint, toVec3 } from '../math/mat4'
import { hexToRgb } from '../engine/geometry'
import type { CubeBatch } from '../engine/renderer'
import { THREE_D_RGB } from '../engine/colors'
import type { WavePalette } from './cubeWave'
import { buildCubeWave, defaultWaveGrid, paletteColor, writeFaceTones } from './cubeWave'

export type { SceneCameraPreset, SceneId } from '../types'

export const SCENE_IDS: readonly SceneId[] = ['wave', 'tunnel', 'helix', 'exploded']
export const SCENE_LABELS: Record<SceneId, string> = {
  wave: 'Cube Wave',
  tunnel: 'Infinite Tunnel',
  helix: 'Double Helix',
  exploded: 'Exploded Cube',
}

export const SCENE_CAMERA_PRESETS: Record<SceneCameraPreset, { yaw: number; pitch: number; label: string }> = {
  orbit: { yaw: 35, pitch: 28, label: '3/4 Orbit' },
  low: { yaw: 28, pitch: 8, label: 'Low Angle' },
  top: { yaw: 0, pitch: 90, label: 'Top-Down' },
  side: { yaw: 0, pitch: 0, label: 'Side' },
}
export const SCENE_CAMERAS: Record<SceneId, readonly SceneCameraPreset[]> = {
  wave: ['orbit', 'low', 'top', 'side'],
  tunnel: [],
  helix: ['side', 'orbit', 'top'],
  exploded: ['orbit', 'low', 'top', 'side'],
}
export const DEFAULT_SCENE_CAMERA: Record<SceneId, SceneCameraPreset> = { wave: 'orbit', tunnel: 'side', helix: 'orbit', exploded: 'orbit' }

/** Cube Wave `Auto-orbit` rate. A turn takes 45 s, so the one-hour clock wraps after whole turns without a jump. */
export const WAVE_ORBIT_DEGREES_PER_SECOND = 8

/** Orbit framing; the wave columns stand on a floor below the origin, so its target is lowered to their middle. */
const SCENE_FRAMING: Record<Exclude<SceneId, 'tunnel'>, { distance: number; fovY: number; targetY: number }> = {
  wave: { distance: 18.4, fovY: 36, targetY: -0.3 },
  helix: { distance: 11, fovY: 45, targetY: 0 },
  exploded: { distance: 10, fovY: 45, targetY: 0 },
}

/** Stages narrower than this aspect pull orbit cameras back so the composition still fits horizontally. */
export const SCENE_REFERENCE_ASPECT = 1.2
export const TUNNEL_EYE_Z = 3.2
const TUNNEL_LOOK_DISTANCE = 10

/**
 * Camera for a composition. Orbit scenes place the eye on a sphere around the origin; the tunnel keeps the eye on its
 * axis and uses `yaw`/`pitch` as a look direction. Orthographic framing matches the perspective scale at the target.
 */
export function sceneCamera(scene: SceneId, projection: Projection, yaw: number, pitch: number, aspect = 16 / 10): CameraSpec {
  if (scene === 'tunnel') {
    const eye: Vec3 = [0, 0, TUNNEL_EYE_Z]
    const cosPitch = Math.cos(degToRad(pitch))
    const target: Vec3 = [
      TUNNEL_LOOK_DISTANCE * cosPitch * Math.sin(degToRad(yaw)),
      TUNNEL_LOOK_DISTANCE * Math.sin(degToRad(pitch)),
      TUNNEL_EYE_Z - TUNNEL_LOOK_DISTANCE * cosPitch * Math.cos(degToRad(yaw)),
    ]
    return { eye, target, up: [0, 1, 0], projection, fovY: 60, orthoHalfHeight: 1.35, near: 0.1, far: 100 }
  }
  const { fovY, targetY } = SCENE_FRAMING[scene]
  const distance = SCENE_FRAMING[scene].distance * Math.max(1, SCENE_REFERENCE_ASPECT / Math.max(0.1, aspect))
  const target: Vec3 = [0, targetY, 0]
  return {
    eye: orbitEye(target, distance, yaw, pitch),
    target,
    up: [0, 1, 0],
    projection,
    fovY,
    orthoHalfHeight: distance * Math.tan(degToRad(fovY / 2)),
    near: 0.1,
    far: distance * 4,
  }
}

const scratchA = mat4()
const scratchB = mat4()
const scratchC = mat4()
const scratchFaces = new Uint32Array(6)

function setTranslateScale(out: Mat4, x: number, y: number, z: number, sx: number, sy: number, sz: number): Mat4 {
  out.fill(0)
  out[0] = sx
  out[5] = sy
  out[10] = sz
  out[12] = x
  out[13] = y
  out[14] = z
  out[15] = 1
  return out
}

function setTranslation(out: Mat4, x: number, y: number, z: number): Mat4 {
  return setTranslateScale(out, x, y, z, 1, 1, 1)
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function mixChannels(a: number, b: number, t: number): number {
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t)
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t)
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t)
  return (r << 16) | (g << 8) | bl
}

/* ---------------------------------------------------------------- Infinite Tunnel */

export interface TunnelSettings {
  /** Number of concentric cubes, `[12, 36]`. */
  count: number
  /** Accumulated roll per cube of depth, degrees. */
  twist: number
  palette: WavePalette
}

export const TUNNEL_COUNT_RANGE = { min: 12, max: 36 } as const
export const TUNNEL_TWIST_RANGE = { min: 0, max: 20 } as const
export const TUNNEL_HALF_SIZE = 1
export const TUNNEL_SPACING = 2.6
/** Cubes advance toward the eye at this rate (cube slots per second). */
export const TUNNEL_RATE = 1.1
/** Constant roll added on top of the depth twist, degrees per second. */
export const TUNNEL_SPIN = 12
/** Cube centers start one slot behind the eye so they leave the view before wrapping to the far end. */
export const TUNNEL_START_Z = TUNNEL_EYE_Z + 1.3

export interface TunnelCube {
  /** Continuous slot depth `d ∈ [0, count)`; `0` is nearest. */
  depth: number
  z: number
  roll: number
  fade: number
}

function tunnelDepth(k: number, count: number, t: number): number {
  const raw = (k - t * TUNNEL_RATE) % count
  return raw < 0 ? raw + count : raw
}

function tunnelFade(depth: number, count: number): number {
  return 1 - smoothstep(count * 0.55, count, depth)
}

/** Slot of cube `k` at time `t`: cubes slide from `d = count` toward `d = 0` and wrap back seamlessly. */
export function tunnelCube(k: number, settings: TunnelSettings, t: number): TunnelCube {
  const depth = tunnelDepth(k, settings.count, t)
  return {
    depth,
    z: TUNNEL_START_Z - depth * TUNNEL_SPACING,
    roll: settings.twist * depth + TUNNEL_SPIN * t,
    fade: tunnelFade(depth, settings.count),
  }
}

/** Writes `count` concentric cubes; edge colors fade into `background` toward the far end. */
export function buildTunnel(settings: TunnelSettings, t: number, batch: CubeBatch, background: number = THREE_D_RGB.background): number {
  const { count, twist, palette } = settings
  batch.clear()
  batch.reserve(count)
  for (let k = 0; k < count; k++) {
    const depth = tunnelDepth(k, count, t)
    rotationZ(twist * depth + TUNNEL_SPIN * t, scratchB)
    multiply(setTranslation(scratchA, 0, 0, TUNNEL_START_Z - depth * TUNNEL_SPACING), scratchB, scratchC)
    multiply(scratchC, setTranslateScale(scratchA, 0, 0, 0, TUNNEL_HALF_SIZE, TUNNEL_HALF_SIZE, TUNNEL_HALF_SIZE), scratchB)
    const base = paletteColor(palette, count === 1 ? 0.5 : k / (count - 1))
    writeFaceTones(base, scratchFaces)
    batch.add(scratchB, scratchFaces, mixChannels(background, base, tunnelFade(depth, count)))
  }
  return batch.count
}

/* ---------------------------------------------------------------- Double Helix */

export interface HelixSettings {
  /** Base pairs, `[10, 28]`. */
  pairs: number
  /** Full turns along the height, `[1, 3]`. */
  turns: number
  radius: number
  palette: WavePalette
}

export const HELIX_PAIRS_RANGE = { min: 10, max: 28 } as const
export const HELIX_TURNS_RANGE = { min: 1, max: 3 } as const
export const HELIX_RADIUS_RANGE = { min: 1, max: 2.4 } as const
export const HELIX_HEIGHT = 6
export const HELIX_CUBE_HALF = 0.24
export const HELIX_CONNECTOR_HALF = 0.04
/** Whole-helix spin around `+Y`, degrees per second. */
export const HELIX_SPIN = 24
const HELIX_CONNECTOR_RGB = THREE_D_RGB.border
const helixConnectorFaces = new Uint32Array(6)
writeFaceTones(HELIX_CONNECTOR_RGB, helixConnectorFaces)

export interface HelixPair {
  y: number
  /** Strand angle in degrees around `+Y`; strand B sits at `angle + 180°`. */
  angle: number
  a: Vec3
  b: Vec3
}

export function helixPair(index: number, settings: HelixSettings, t: number): HelixPair {
  const { pairs, turns, radius } = settings
  const s = pairs === 1 ? 0.5 : index / (pairs - 1)
  const y = (s - 0.5) * HELIX_HEIGHT
  const angle = 360 * turns * s + HELIX_SPIN * t
  const theta = degToRad(angle)
  return {
    y,
    angle,
    a: [radius * Math.cos(theta), y, radius * Math.sin(theta)],
    b: [-radius * Math.cos(theta), y, -radius * Math.sin(theta)],
  }
}

/** Writes `2 · pairs` strand cubes followed by `pairs` connector bars. */
export function buildHelix(settings: HelixSettings, t: number, batch: CubeBatch): { strandCubes: number; connectors: number } {
  const { pairs, turns, radius, palette } = settings
  batch.clear()
  batch.reserve(pairs * 3)
  const spin = scratchB
  for (let strand = 0; strand < 2; strand++) {
    for (let index = 0; index < pairs; index++) {
      const s = pairs === 1 ? 0.5 : index / (pairs - 1)
      const angle = 360 * turns * s + HELIX_SPIN * t + strand * 180
      const theta = degToRad(angle)
      rotationY(-angle, spin)
      multiply(setTranslation(scratchA, radius * Math.cos(theta), (s - 0.5) * HELIX_HEIGHT, radius * Math.sin(theta)), spin, scratchC)
      multiply(scratchC, setTranslateScale(scratchA, 0, 0, 0, HELIX_CUBE_HALF, HELIX_CUBE_HALF, HELIX_CUBE_HALF), scratchB)
      const base = paletteColor(palette, strand === 0 ? 0.08 + s * 0.36 : 0.56 + s * 0.36)
      writeFaceTones(base, scratchFaces)
      batch.add(scratchB, scratchFaces, base)
    }
  }
  const span = Math.max(0.05, radius - HELIX_CUBE_HALF)
  for (let index = 0; index < pairs; index++) {
    const s = pairs === 1 ? 0.5 : index / (pairs - 1)
    const angle = 360 * turns * s + HELIX_SPIN * t
    rotationY(-angle, spin)
    multiply(setTranslation(scratchA, 0, (s - 0.5) * HELIX_HEIGHT, 0), spin, scratchC)
    multiply(scratchC, setTranslateScale(scratchA, 0, 0, 0, span, HELIX_CONNECTOR_HALF, HELIX_CONNECTOR_HALF), scratchB)
    batch.add(scratchB, helixConnectorFaces, HELIX_CONNECTOR_RGB)
  }
  return { strandCubes: pairs * 2, connectors: pairs }
}

/* ---------------------------------------------------------------- Exploded Cube */

export interface ExplodedSettings {
  /** Separation `0..1`; `0` is the assembled cube. */
  explode: number
  /** Highlights the tracked piece and its trajectories. */
  track: boolean
  palette: WavePalette
}

export const EXPLODED_PIECES = 27
export const EXPLODED_PIECE_PITCH = 2 / 3
export const EXPLODED_PIECE_HALF = 0.3
/** Radial travel gain: piece centers move to `g · pitch · (1 + gain · explode)`. */
export const EXPLODED_GAIN = 1.4
/** Local piece spin at full separation, degrees around each grid axis. */
export const EXPLODED_LOCAL_SPIN = 90
/** Whole-cube spin around `+Y`, degrees per second. */
export const EXPLODED_SPIN = 20
export const EXPLODED_TILT = 18
/** Seconds for one explode → reassemble cycle while playing. */
export const EXPLODED_PERIOD = 6
/** Timeline length per composition: one Exploded Cube cycle, and a fixed window for the open-ended scenes. */
export const SCENE_TIMELINE_SECONDS: Record<SceneId, number> = { wave: 10, tunnel: 10, helix: 10, exploded: EXPLODED_PERIOD }
/** Tracked piece: the `(+1, +1, +1)` corner. */
export const TRACKED_PIECE = 26
const TRACKED_RGB = hexToRgb('#ffc284')

export function explodeAt(t: number): number {
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / EXPLODED_PERIOD)
}

export function pieceGrid(index: number): Vec3 {
  return [Math.floor(index / 9) - 1, (Math.floor(index / 3) % 3) - 1, (index % 3) - 1]
}

/** Piece center in the cube's own frame before the whole-cube rotation. */
export function pieceCenter(index: number, explode: number): Vec3 {
  const [gx, gy, gz] = pieceGrid(index)
  const k = EXPLODED_PIECE_PITCH * (1 + EXPLODED_GAIN * explode)
  return [gx * k, gy * k, gz * k]
}

export function wholeCubeRotation(t: number, out: Mat4 = mat4()): Mat4 {
  return rotationXYZ(EXPLODED_TILT, EXPLODED_SPIN * t + 25, 0, out)
}

export function buildExplodedCube(settings: ExplodedSettings, t: number, batch: CubeBatch): number {
  const { explode, track, palette } = settings
  batch.clear()
  batch.reserve(EXPLODED_PIECES)
  const whole = wholeCubeRotation(t, mat4())
  const k = EXPLODED_PIECE_PITCH * (1 + EXPLODED_GAIN * explode)
  for (let index = 0; index < EXPLODED_PIECES; index++) {
    const gx = Math.floor(index / 9) - 1
    const gy = (Math.floor(index / 3) % 3) - 1
    const gz = (index % 3) - 1
    const spin = EXPLODED_LOCAL_SPIN * explode
    rotationXYZ(gy * spin, gz * spin, gx * spin, scratchB)
    multiply(setTranslation(scratchA, gx * k, gy * k, gz * k), scratchB, scratchC)
    multiply(scratchC, setTranslateScale(scratchA, 0, 0, 0, EXPLODED_PIECE_HALF, EXPLODED_PIECE_HALF, EXPLODED_PIECE_HALF), scratchB)
    multiply(whole, scratchB, scratchC)
    const tracked = track && index === TRACKED_PIECE
    const base = tracked ? TRACKED_RGB : paletteColor(palette, (gx + gy + gz + 3) / 6)
    writeFaceTones(base, scratchFaces)
    batch.add(scratchC, scratchFaces, base)
  }
  return batch.count
}

export interface ExplodedTrajectory {
  /** Tracked piece center now (world space). */
  current: Vec3
  /** Straight radial path from the assembled slot to full separation (world space at time `t`). */
  radial: [Vec3, Vec3]
  /** Circle traced by the current center under the whole-cube spin alone. */
  orbit: Vec3[]
}

export function explodedTrajectory(explode: number, t: number, piece = TRACKED_PIECE, samples = 48): ExplodedTrajectory {
  const whole = wholeCubeRotation(t)
  const world = (p: Vec3): Vec3 => toVec3(transformPoint(whole, p))
  const center = pieceCenter(piece, explode)
  const orbit: Vec3[] = []
  for (let i = 0; i <= samples; i++) {
    orbit.push(toVec3(transformPoint(wholeCubeRotation(t + (i / samples) * (360 / EXPLODED_SPIN)), center)))
  }
  return { current: world(center), radial: [world(pieceCenter(piece, 0)), world(pieceCenter(piece, 1))], orbit }
}

/* ---------------------------------------------------------------- Composition dispatch */

export interface CompositionFrame {
  cubes: number
  vertices: number
}

/** Explicit `grid=` always wins; otherwise Cube Wave follows the responsive `32` desktop / `16` mobile default. */
export function resolveWaveGrid(state: Pick<ScenesState, 'grid'>, viewportWidth: number): WaveGrid {
  return state.grid ?? defaultWaveGrid(viewportWidth)
}

/** Fills `batch` with the composition described by `state` at scene time `t` (seconds). */
export function buildComposition(
  state: ScenesState,
  t: number,
  batch: CubeBatch,
  viewportWidth: number,
  background: number = THREE_D_RGB.background,
): CompositionFrame {
  const { palette } = state
  switch (state.scene) {
    case 'wave': {
      const { pattern, amplitude, frequency } = state
      const frame = buildCubeWave({ pattern, grid: resolveWaveGrid(state, viewportWidth), amplitude, frequency, palette }, t, batch)
      return { cubes: frame.cubes, vertices: frame.vertices }
    }
    case 'tunnel':
      buildTunnel({ count: state.count, twist: state.twist, palette }, t, batch, background)
      break
    case 'helix':
      buildHelix({ pairs: state.count, turns: state.turns, radius: state.radius, palette }, t, batch)
      break
    case 'exploded':
      buildExplodedCube({ explode: state.explode ?? explodeAt(t), track: state.track, palette }, t, batch)
      break
  }
  return { cubes: batch.count, vertices: batch.count * 8 }
}

/** `Auto-orbit` circles only the untouched `3/4 Orbit` view of Cube Wave. */
export function isAutoOrbiting(state: ScenesState): boolean {
  return state.scene === 'wave' && state.camera === 'orbit' && state.yaw === null && state.autoOrbit
}

/** Orbit (or tunnel look) angles in degrees at scene time `t`: custom angles win over the camera preset; yaw is unwrapped. */
export function compositionView(state: ScenesState, t: number): { yaw: number; pitch: number } {
  const preset = state.camera ? SCENE_CAMERA_PRESETS[state.camera] : { yaw: 0, pitch: 0 }
  const orbit = isAutoOrbiting(state) ? t * WAVE_ORBIT_DEGREES_PER_SECOND : 0
  return { yaw: (state.yaw ?? preset.yaw) + orbit, pitch: state.pitch ?? preset.pitch }
}

export function compositionCamera(state: ScenesState, aspect: number, t = 0): CameraSpec {
  const { yaw, pitch } = compositionView(state, t)
  return sceneCamera(state.scene, state.projection, yaw, pitch, aspect)
}
