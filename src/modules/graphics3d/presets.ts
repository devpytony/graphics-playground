import type {
  Axis, CameraMode, CameraState, ObserverPreset, ParallelBatchSize, ParallelCubeCount, ParallelExec, PipelineMode,
  PipelineState, PlaybackSpeed, Pose, Projection, RelativeAction, RenderMode, Rotation, SceneCameraPreset, SceneId,
  ScenesState, TransformOrder, TransformsMode, TransformsState, TriangleGrid, VertexIndex, VisibilityMode,
  VisibilityState, WaveGrid, WavePalette, WavePattern,
} from './types'
import { DEFAULT_POSE, REFERENCE_VIEWPORT } from './engine/frame'
import { DEFAULT_WAVE, WAVE_GRIDS, WAVE_PALETTES, WAVE_PATTERNS } from './scenes/cubeWave'
import {
  DEFAULT_SCENE_CAMERA, HELIX_PAIRS_RANGE, HELIX_RADIUS_RANGE, HELIX_TURNS_RANGE, SCENE_CAMERAS, SCENE_IDS,
  TUNNEL_COUNT_RANGE, TUNNEL_TWIST_RANGE,
} from './scenes/compositions'
import { PARALLEL_BATCH_SIZES, PARALLEL_CUBE_COUNTS, parallelTicks } from './scenes/parallelSim'

/** Inclusive numeric limit with the number of decimals a canonical value may carry. */
export interface NumericLimit {
  min: number
  max: number
  decimals: number
}

export const RENDER_MODES: readonly RenderMode[] = ['vertices', 'wireframe', 'solid', 'solid-wireframe']
export const RENDER_MODE_LABELS: Record<RenderMode, string> = {
  vertices: 'Vertices',
  wireframe: 'Wireframe',
  solid: 'Solid',
  'solid-wireframe': 'Solid + Wireframe',
}
/** Compositions draw whole cube batches, so per-vertex markers are not offered there. */
export const SCENE_RENDER_MODES: readonly RenderMode[] = ['solid', 'solid-wireframe', 'wireframe']
export const PROJECTIONS: readonly Projection[] = ['perspective', 'orthographic']
export const PROJECTION_LABELS: Record<Projection, string> = { perspective: 'Perspective', orthographic: 'Orthographic' }
export const AXES: readonly Axis[] = ['x', 'y', 'z']
export const VERTEX_INDICES: readonly VertexIndex[] = [0, 1, 2, 3, 4, 5, 6, 7]
export const TRANSFORM_ORDERS: readonly TransformOrder[] = ['rt', 'tr']
export const TRANSFORMS_MODES: readonly TransformsMode[] = ['single', 'order']
export const CAMERA_MODES: readonly CameraMode[] = ['inspector', 'projections', 'relative']
export const OBSERVER_PRESETS: readonly ObserverPreset[] = ['iso', 'side', 'top']
export const RELATIVE_ACTIONS: readonly RelativeAction[] = ['cube', 'camera', 'compare']
export const VISIBILITY_MODES: readonly VisibilityMode[] = ['culling', 'triangle', 'depth']
export const TRIANGLE_GRIDS: readonly TriangleGrid[] = [16, 20, 24]
export const PIPELINE_MODES: readonly PipelineMode[] = ['pipeline', 'parallel']
export const PARALLEL_EXECS: readonly ParallelExec[] = ['seq', 'batch']
export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.25, 0.5, 1, 2, 4]

export const ROTATION_LIMIT: NumericLimit = { min: -180, max: 180, decimals: 0 }
export const TIME_LIMIT: NumericLimit = { min: 0, max: 3600, decimals: 2 }

export function withinLimit(value: number, { min, max, decimals }: NumericLimit): boolean {
  if (!Number.isFinite(value) || value < min || value > max) return false
  const scaled = value * 10 ** decimals
  return Math.abs(scaled - Math.round(scaled)) < 1e-6
}

export function isOneOf<T>(value: unknown, options: readonly T[]): value is T {
  return options.includes(value as T)
}

function validRotation({ rx, ry, rz }: Rotation) {
  return withinLimit(rx, ROTATION_LIMIT) && withinLimit(ry, ROTATION_LIMIT) && withinLimit(rz, ROTATION_LIMIT)
}

function validTime(t: number | null) {
  return t === null || withinLimit(t, TIME_LIMIT)
}

function issues(checks: Record<string, boolean>): string[] {
  return Object.entries(checks).filter(([, valid]) => !valid).map(([field]) => field)
}

/* ---------------------------------------------------------------- Transforms */

export const TRANSFORMS_LIMITS = {
  rotation: ROTATION_LIMIT,
  scale: { min: 0.25, max: 2, decimals: 2 },
  translation: { min: -2, max: 2, decimals: 2 },
  offset: { min: 0.5, max: 2, decimals: 2 },
  angle: { min: 30, max: 360, decimals: 0 },
  time: TIME_LIMIT,
} as const satisfies Record<string, NumericLimit>

export const DEFAULT_TRANSFORMS: TransformsState = {
  mode: 'single',
  pose: DEFAULT_POSE,
  render: 'solid',
  diagonals: false,
  axes: false,
  ghost: false,
  trail: false,
  vertex: null,
  projection: 'perspective',
  order: 'rt',
  axis: 'y',
  offset: 1.4,
  angle: 120,
  t: null,
}

/** Curated paused `Order Matters` frame for `prefers-reduced-motion` (`θ ≈ 0.71 · θmax`). */
export const ORDER_STILL_TIME = 1.6

export function transformsIssues(state: TransformsState): string[] {
  const { pose } = state
  const scale = TRANSFORMS_LIMITS.scale
  const shift = TRANSFORMS_LIMITS.translation
  return issues({
    mode: isOneOf(state.mode, TRANSFORMS_MODES),
    rotation: validRotation(pose),
    scale: withinLimit(pose.sx, scale) && withinLimit(pose.sy, scale) && withinLimit(pose.sz, scale),
    translation: withinLimit(pose.tx, shift) && withinLimit(pose.ty, shift) && withinLimit(pose.tz, shift),
    render: isOneOf(state.render, RENDER_MODES),
    vertex: state.vertex === null || isOneOf(state.vertex, VERTEX_INDICES),
    projection: isOneOf(state.projection, PROJECTIONS),
    order: isOneOf(state.order, TRANSFORM_ORDERS),
    axis: isOneOf(state.axis, AXES),
    offset: withinLimit(state.offset, TRANSFORMS_LIMITS.offset),
    angle: withinLimit(state.angle, TRANSFORMS_LIMITS.angle),
    t: validTime(state.t) && (state.mode === 'order' || state.t === null),
  })
}

/* ---------------------------------------------------------------- Camera */

export const CAMERA_LIMITS = {
  rotation: ROTATION_LIMIT,
  fov: { min: 20, max: 90, decimals: 0 },
  ortho: { min: 0.8, max: 4, decimals: 2 },
  inspectorDistance: { min: 3.2, max: 8, decimals: 2 },
  testCubeDistance: { min: 4.5, max: 8.5, decimals: 2 },
  dz: { min: 0, max: 2.5, decimals: 2 },
} as const satisfies Record<string, NumericLimit>

/** Depth `|z_ref|` of the reference cube row where `Perspective vs Orthographic` viewports match pixel-for-pixel. */
export const PROJECTION_REFERENCE_DEPTH = 5

export function cameraDistanceLimit(mode: CameraMode): NumericLimit {
  return mode === 'projections' ? CAMERA_LIMITS.testCubeDistance : CAMERA_LIMITS.inspectorDistance
}

export const DEFAULT_CAMERA: CameraState = {
  mode: 'inspector',
  projection: 'perspective',
  fov: 48,
  ortho: 2.2,
  dist: 4.8,
  rotation: { rx: 20, ry: -28, rz: 0 },
  vertex: 6,
  observer: 'iso',
  dz: 1.5,
  action: 'cube',
  showObserver: false,
}

export function defaultCameraState(mode: CameraMode = 'inspector'): CameraState {
  return { ...DEFAULT_CAMERA, mode, dist: mode === 'projections' ? PROJECTION_REFERENCE_DEPTH : DEFAULT_CAMERA.dist }
}

export function cameraIssues(state: CameraState): string[] {
  return issues({
    mode: isOneOf(state.mode, CAMERA_MODES),
    projection: isOneOf(state.projection, PROJECTIONS),
    fov: withinLimit(state.fov, CAMERA_LIMITS.fov),
    ortho: withinLimit(state.ortho, CAMERA_LIMITS.ortho),
    dist: withinLimit(state.dist, cameraDistanceLimit(state.mode)),
    rotation: validRotation(state.rotation),
    vertex: isOneOf(state.vertex, VERTEX_INDICES),
    observer: isOneOf(state.observer, OBSERVER_PRESETS),
    dz: withinLimit(state.dz, CAMERA_LIMITS.dz),
    action: isOneOf(state.action, RELATIVE_ACTIONS),
  })
}

/* ---------------------------------------------------------------- Visibility */

/** Fixed internal frame of the `Depth Buffer` mode so probe pixels are device-independent. */
export const DEPTH_VIEWPORT = REFERENCE_VIEWPORT

export const VISIBILITY_ROTATIONS: Record<VisibilityMode, Rotation> = {
  culling: { rx: 24, ry: -35, rz: 0 },
  triangle: { rx: 18, ry: -26, rz: 0 },
  depth: { rx: 24, ry: -30, rz: 0 },
}

export const DEFAULT_VISIBILITY: VisibilityState = {
  mode: 'culling',
  rotation: VISIBILITY_ROTATIONS.culling,
  cull: true,
  normals: true,
  grid: 16,
  pixel: null,
  zbuffer: true,
  step: null,
}

export function defaultVisibilityState(mode: VisibilityMode = 'culling'): VisibilityState {
  return { ...DEFAULT_VISIBILITY, mode, rotation: VISIBILITY_ROTATIONS[mode] }
}

/** Number of triangle-rasterization steps: one sample per zoomed grid cell; a paused step is `0..limit - 1`. */
export function triangleStepLimit(grid: TriangleGrid): number {
  return grid * grid
}

function validVisibilityPixel(state: VisibilityState) {
  const { pixel, mode } = state
  if (pixel === null) return true
  if (mode === 'culling') return false
  const width = mode === 'triangle' ? state.grid : DEPTH_VIEWPORT.width
  const height = mode === 'triangle' ? state.grid : DEPTH_VIEWPORT.height
  return Number.isInteger(pixel.x) && Number.isInteger(pixel.y) && pixel.x >= 0 && pixel.y >= 0 && pixel.x < width && pixel.y < height
}

export function visibilityIssues(state: VisibilityState): string[] {
  const { step } = state
  return issues({
    mode: isOneOf(state.mode, VISIBILITY_MODES),
    rotation: validRotation(state.rotation),
    grid: isOneOf(state.grid, TRIANGLE_GRIDS),
    pixel: validVisibilityPixel(state),
    step: step === null || (state.mode === 'triangle' && Number.isInteger(step) && step >= 0 && step < triangleStepLimit(state.grid)),
  })
}

/* ---------------------------------------------------------------- Pipeline */

export const PIPELINE_LIMITS = {
  rotation: ROTATION_LIMIT,
  scale: TRANSFORMS_LIMITS.scale,
  tx: { min: -5, max: 5, decimals: 2 },
  ty: { min: -4, max: 4, decimals: 2 },
  tz: { min: -15, max: 4.5, decimals: 2 },
} as const satisfies Record<string, NumericLimit>

export const DEFAULT_PIPELINE: PipelineState = {
  mode: 'pipeline',
  rotation: { rx: DEFAULT_POSE.rx, ry: DEFAULT_POSE.ry, rz: DEFAULT_POSE.rz },
  scale: { sx: 1, sy: 1, sz: 1 },
  translation: { tx: 0, ty: 0, tz: 0 },
  projection: 'perspective',
  vertex: 6,
  pixel: null,
  step: 0,
  exec: 'batch',
  cubes: 16,
  batch: 16,
}

export function defaultPipelineState(mode: PipelineMode = 'pipeline'): PipelineState {
  return { ...DEFAULT_PIPELINE, mode, step: mode === 'pipeline' ? 0 : null }
}

export function pipelineStepLimit(state: Pick<PipelineState, 'mode' | 'cubes' | 'exec' | 'batch'>): number {
  return state.mode === 'pipeline' ? 7 : parallelTicks(state.cubes, state.exec, state.batch)
}

/** Full SRT pose of the traced cube. */
export function pipelinePose({ rotation, scale, translation }: Pick<PipelineState, 'rotation' | 'scale' | 'translation'>): Pose {
  return { ...rotation, ...scale, ...translation }
}

export function pipelineIssues(state: PipelineState): string[] {
  const { pixel, scale, step, translation } = state
  return issues({
    mode: isOneOf(state.mode, PIPELINE_MODES),
    rotation: validRotation(state.rotation),
    scale: withinLimit(scale.sx, PIPELINE_LIMITS.scale)
      && withinLimit(scale.sy, PIPELINE_LIMITS.scale) && withinLimit(scale.sz, PIPELINE_LIMITS.scale),
    translation: withinLimit(translation.tx, PIPELINE_LIMITS.tx)
      && withinLimit(translation.ty, PIPELINE_LIMITS.ty) && withinLimit(translation.tz, PIPELINE_LIMITS.tz),
    projection: isOneOf(state.projection, PROJECTIONS),
    vertex: isOneOf(state.vertex, VERTEX_INDICES),
    pixel: pixel === null || (state.mode === 'pipeline' && Number.isInteger(pixel.x) && Number.isInteger(pixel.y)
      && pixel.x >= 0 && pixel.y >= 0 && pixel.x < REFERENCE_VIEWPORT.width && pixel.y < REFERENCE_VIEWPORT.height),
    step: step === null
      ? state.mode === 'parallel'
      : Number.isInteger(step) && step >= 0 && step <= pipelineStepLimit(state),
    exec: isOneOf(state.exec, PARALLEL_EXECS),
    cubes: isOneOf(state.cubes, PARALLEL_CUBE_COUNTS),
    batch: isOneOf(state.batch, PARALLEL_BATCH_SIZES),
  })
}

/* ---------------------------------------------------------------- Scenes */

export const SCENES_LIMITS = {
  amplitude: { min: 0.2, max: 2, decimals: 2 },
  frequency: { min: 0.5, max: 4, decimals: 2 },
  orbitYaw: { min: -180, max: 180, decimals: 0 },
  orbitPitch: { min: -30, max: 90, decimals: 0 },
  tunnelLook: { min: -20, max: 20, decimals: 0 },
  tunnelCount: { ...TUNNEL_COUNT_RANGE, decimals: 0 },
  helixPairs: { ...HELIX_PAIRS_RANGE, decimals: 0 },
  twist: { ...TUNNEL_TWIST_RANGE, decimals: 0 },
  turns: { ...HELIX_TURNS_RANGE, decimals: 2 },
  radius: { ...HELIX_RADIUS_RANGE, decimals: 2 },
  explode: { min: 0, max: 1, decimals: 2 },
  time: TIME_LIMIT,
} as const satisfies Record<string, NumericLimit>

const WAVE_DEFAULTS: ScenesState = {
  scene: 'wave',
  pattern: DEFAULT_WAVE.pattern,
  grid: null,
  amplitude: DEFAULT_WAVE.amplitude,
  frequency: DEFAULT_WAVE.frequency,
  speed: 1,
  palette: DEFAULT_WAVE.palette,
  render: 'solid',
  projection: 'perspective',
  camera: DEFAULT_SCENE_CAMERA.wave,
  yaw: null,
  pitch: null,
  autoOrbit: true,
  count: 24,
  twist: 8,
  turns: 2,
  radius: 1.6,
  explode: null,
  track: true,
  t: null,
}

const SCENE_DEFAULTS: Record<SceneId, ScenesState> = {
  wave: WAVE_DEFAULTS,
  tunnel: { ...WAVE_DEFAULTS, scene: 'tunnel', palette: 'aurora', render: 'wireframe', camera: null, count: 24 },
  helix: { ...WAVE_DEFAULTS, scene: 'helix', palette: 'blue-amber', camera: DEFAULT_SCENE_CAMERA.helix, count: 18 },
  exploded: { ...WAVE_DEFAULTS, scene: 'exploded', palette: 'spectrum', camera: DEFAULT_SCENE_CAMERA.exploded },
}

export const DEFAULT_SCENES = SCENE_DEFAULTS.wave

export function defaultScenesState(scene: SceneId = 'wave'): ScenesState {
  return SCENE_DEFAULTS[scene]
}

/** Curated paused frame for `prefers-reduced-motion` and showcase stills. */
export const CURATED_SCENE_TIME: Record<SceneId, number> = { wave: 1.6, tunnel: 1.2, helix: 1.5, exploded: 2.2 }

export function sceneCountLimit(scene: SceneId): NumericLimit {
  return scene === 'helix' ? SCENES_LIMITS.helixPairs : SCENES_LIMITS.tunnelCount
}

export function sceneLookLimits(scene: SceneId): { yaw: NumericLimit; pitch: NumericLimit } {
  return scene === 'tunnel'
    ? { yaw: SCENES_LIMITS.tunnelLook, pitch: SCENES_LIMITS.tunnelLook }
    : { yaw: SCENES_LIMITS.orbitYaw, pitch: SCENES_LIMITS.orbitPitch }
}

export function isWaveGrid(value: number): value is WaveGrid {
  return isOneOf(value, WAVE_GRIDS)
}

export function scenesIssues(state: ScenesState): string[] {
  const look = sceneLookLimits(state.scene)
  return issues({
    scene: isOneOf(state.scene, SCENE_IDS),
    pattern: isOneOf<WavePattern>(state.pattern, WAVE_PATTERNS),
    grid: state.grid === null || isWaveGrid(state.grid),
    amplitude: withinLimit(state.amplitude, SCENES_LIMITS.amplitude),
    frequency: withinLimit(state.frequency, SCENES_LIMITS.frequency),
    speed: isOneOf(state.speed, PLAYBACK_SPEEDS),
    palette: isOneOf<WavePalette>(state.palette, WAVE_PALETTES),
    render: isOneOf(state.render, SCENE_RENDER_MODES) && (state.scene !== 'tunnel' || state.render === 'wireframe'),
    projection: isOneOf(state.projection, PROJECTIONS),
    camera: state.scene === 'tunnel'
      ? state.camera === null
      : isOneOf<SceneCameraPreset>(state.camera, SCENE_CAMERAS[state.scene]),
    yaw: state.yaw === null || withinLimit(state.yaw, look.yaw),
    pitch: state.pitch === null || withinLimit(state.pitch, look.pitch),
    count: withinLimit(state.count, sceneCountLimit(state.scene)),
    twist: withinLimit(state.twist, SCENES_LIMITS.twist),
    turns: withinLimit(state.turns, SCENES_LIMITS.turns),
    radius: withinLimit(state.radius, SCENES_LIMITS.radius),
    explode: state.explode === null || withinLimit(state.explode, SCENES_LIMITS.explode),
    t: validTime(state.t),
  })
}

/* ---------------------------------------------------------------- Curated presets */

export interface ThreeDPreset<State> {
  id: string
  name: string
  focus: string
  /** Canonical share URL (defaults omitted) that restores `state`. */
  href: string
  state: State
}

export const transformsPresets: readonly ThreeDPreset<TransformsState>[] = [
  {
    id: 'university-assignment',
    name: 'University Assignment',
    focus: 'Stationary multicolored cube with manual X/Y/Z rotation and in-place render modes',
    href: '/3d/transforms',
    state: DEFAULT_TRANSFORMS,
  },
  {
    id: 'single-axis-orbit-trace',
    name: 'Single-Axis Orbit Trace',
    focus: 'Axes, ghost silhouette, and the V6 trail under R_y(45°)',
    href: '/3d/transforms?rx=0&ry=45&rz=0&axes=1&ghost=1&trail=1&v=6',
    state: { ...DEFAULT_TRANSFORMS, pose: { ...DEFAULT_POSE, rx: 0, ry: 45, rz: 0 }, axes: true, ghost: true, trail: true, vertex: 6 },
  },
  {
    id: 'order-matters',
    name: 'Order Matters: R·T vs T·R',
    focus: 'Rotate → Translate spins in place while Translate → Rotate orbits the origin',
    href: '/3d/transforms?mode=order',
    state: { ...DEFAULT_TRANSFORMS, mode: 'order' },
  },
  {
    id: 'triangle-topology',
    name: 'Triangle Topology',
    focus: 'Twelve edges and six dashed face diagonals splitting each face into two triangles',
    href: '/3d/transforms?render=wireframe&diag=1',
    state: { ...DEFAULT_TRANSFORMS, render: 'wireframe', diagonals: true },
  },
  {
    id: 'full-srt',
    name: 'Full SRT Matrix',
    focus: 'Non-uniform scale in local axes, then rotation, then translation: M = T · R · S',
    href: '/3d/transforms?sx=1.6&sy=0.6&tx=0.8&axes=1&ghost=1',
    state: { ...DEFAULT_TRANSFORMS, pose: { ...DEFAULT_POSE, sx: 1.6, sy: 0.6, tx: 0.8 }, axes: true, ghost: true },
  },
]

export const cameraPresets: readonly ThreeDPreset<CameraState>[] = [
  {
    id: 'camera-inspector',
    name: 'Camera Inspector (Perspective)',
    focus: 'Observer View with converging rays linked to the Camera View through V6 and P′',
    href: '/3d/camera',
    state: DEFAULT_CAMERA,
  },
  {
    id: 'parallel-rays',
    name: 'Parallel Rays (Orthographic)',
    focus: 'Orthographic projection rays run perpendicular to the projection plane',
    href: '/3d/camera?proj=orthographic',
    state: { ...DEFAULT_CAMERA, projection: 'orthographic' },
  },
  {
    id: 'perspective-vs-orthographic',
    name: 'Perspective vs Orthographic',
    focus: 'A test cube beyond the reference row shrinks only in Perspective',
    href: '/3d/camera?mode=projections&dist=7.5',
    state: { ...defaultCameraState('projections'), dist: 7.5 },
  },
  {
    id: 'object-vs-camera',
    name: 'Object vs Camera',
    focus: 'Moving the cube +Δz and the camera −Δz produce identical frames',
    href: '/3d/camera?mode=relative&action=compare&showObs=1',
    state: { ...defaultCameraState('relative'), action: 'compare', showObserver: true },
  },
  {
    id: 'wide-angle-close-up',
    name: 'Wide-Angle Close-Up',
    focus: 'A wide field of view close to the cube exaggerates perspective convergence',
    href: '/3d/camera?fov=80&dist=3.4',
    state: { ...DEFAULT_CAMERA, fov: 80, dist: 3.4 },
  },
]

export const visibilityPresets: readonly ThreeDPreset<VisibilityState>[] = [
  {
    id: 'back-face-culling',
    name: 'Back-face Culling',
    focus: 'Three kept front faces and three culled back faces with live normals',
    href: '/3d/visibility',
    state: DEFAULT_VISIBILITY,
  },
  {
    id: 'shared-diagonal-split',
    name: 'Shared Diagonal Split',
    focus: 'The top-left rule gives every diagonal pixel to exactly one triangle',
    href: '/3d/visibility?mode=triangle&grid=20&step=42',
    state: { ...defaultVisibilityState('triangle'), grid: 20, step: 42 },
  },
  {
    id: 'intersecting-cubes',
    name: 'Intersecting Cubes',
    focus: 'Per-pixel depth testing resolves the exact intersection seam beside the Depth Map',
    href: '/3d/visibility?mode=depth',
    state: defaultVisibilityState('depth'),
  },
  {
    id: 'depth-buffer-off',
    name: 'Overlap Error (Z-Buffer Off)',
    focus: 'Draw order alone paints far faces over near ones',
    href: '/3d/visibility?mode=depth&zbuf=0',
    state: { ...defaultVisibilityState('depth'), zbuffer: false },
  },
]

export const pipelinePresets: readonly ThreeDPreset<PipelineState>[] = [
  {
    id: 'visible-v6',
    name: 'Visible V6',
    focus: 'V6 from Local Space to the pixel its front face owns',
    href: '/3d/pipeline?step=7',
    state: { ...DEFAULT_PIPELINE, step: 7 },
  },
  {
    id: 'clipped-right',
    name: 'Clipped Right',
    focus: 'Shifting the cube right pushes V6 outside the Right clip plane',
    href: '/3d/pipeline?tx=4.2&step=4',
    state: { ...DEFAULT_PIPELINE, translation: { tx: 4.2, ty: 0, tz: 0 }, step: 4 },
  },
  {
    id: 'hidden-corner',
    name: 'Hidden Corner V0',
    focus: 'All three faces around V0 face away, so no visible triangle owns it',
    href: '/3d/pipeline?v=0&step=7',
    state: { ...DEFAULT_PIPELINE, vertex: 0, step: 7 },
  },
  {
    id: 'parallel-vertices',
    name: 'Parallel Vertices',
    focus: '16 cubes, 128 independent vertex transforms highlighted in batches of 16',
    href: '/3d/pipeline?mode=parallel',
    state: defaultPipelineState('parallel'),
  },
]

export const scenesPresets: readonly ThreeDPreset<ScenesState>[] = [
  {
    id: 'cube-wave',
    name: 'Cube Wave (Radial)',
    focus: 'Concentric ripples across the cube grid with palette face tones',
    href: '/3d/scenes?pattern=radial',
    state: { ...DEFAULT_SCENES, pattern: 'radial' },
  },
  {
    id: 'interference-wave',
    name: 'Interference Wave',
    focus: 'Two radial sources reinforcing and cancelling each other',
    href: '/3d/scenes?pattern=interference&palette=aurora',
    state: { ...DEFAULT_SCENES, pattern: 'interference', palette: 'aurora' },
  },
  {
    id: 'infinite-tunnel',
    name: 'Infinite Tunnel',
    focus: 'Concentric wireframe cubes receding in perspective with cumulative twist',
    href: '/3d/scenes?scene=tunnel',
    state: defaultScenesState('tunnel'),
  },
  {
    id: 'double-helix',
    name: 'Double Helix',
    focus: 'Two intertwined strands of cubes joined by pair connectors',
    href: '/3d/scenes?scene=helix',
    state: defaultScenesState('helix'),
  },
  {
    id: 'exploded-cube',
    name: 'Exploded Cube',
    focus: '27 sub-cubes separating radially while the whole cube spins',
    href: '/3d/scenes?scene=exploded',
    state: defaultScenesState('exploded'),
  },
]

/**
 * Design-matrix URLs that spell out default values for readability. Each one restores the same state as the
 * canonical preset `href` it maps to.
 */
export const MATRIX_ALIASES: readonly { href: string; presetId: string }[] = [
  { href: '/3d/camera?v=6&proj=perspective', presetId: 'camera-inspector' },
  { href: '/3d/camera?mode=projections&dist=7.5&v=6', presetId: 'perspective-vs-orthographic' },
  { href: '/3d/camera?mode=relative&dz=1.5&action=compare&showObs=1', presetId: 'object-vs-camera' },
  { href: '/3d/transforms?mode=order&axis=y&offset=1.4&angle=120', presetId: 'order-matters' },
  { href: '/3d/visibility?mode=culling&normals=1&rx=24&ry=-35', presetId: 'back-face-culling' },
  { href: '/3d/visibility?mode=depth&zbuf=1', presetId: 'intersecting-cubes' },
  { href: '/3d/pipeline?v=6&step=7', presetId: 'visible-v6' },
  { href: '/3d/pipeline?tx=4.2&v=6&step=4', presetId: 'clipped-right' },
  { href: '/3d/pipeline?mode=parallel&cubes=16&batch=16', presetId: 'parallel-vertices' },
  { href: '/3d/scenes?scene=wave&pattern=radial&palette=oceanic', presetId: 'cube-wave' },
]
