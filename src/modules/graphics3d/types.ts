export type Vec3 = readonly [number, number, number]
export type Vec4 = readonly [number, number, number, number]
/** Column-major 4 × 4 matrix: element (row, col) lives at `m[col * 4 + row]`. */
export type Mat4 = Float32Array

export type Axis = 'x' | 'y' | 'z'
export type Projection = 'perspective' | 'orthographic'
export type RenderMode = 'vertices' | 'wireframe' | 'solid' | 'solid-wireframe'
export type VertexIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export type TransformOrder = 'rt' | 'tr'
export type ClipPlane = 'Left' | 'Right' | 'Bottom' | 'Top' | 'Near' | 'Far'
export type FaceId = 'front' | 'right' | 'top' | 'left' | 'back' | 'bottom'

/** Scale, rotation (degrees, applied as `R = Rz · Ry · Rx`), and translation of one object. */
export interface Pose {
  rx: number
  ry: number
  rz: number
  sx: number
  sy: number
  sz: number
  tx: number
  ty: number
  tz: number
}

export interface ScreenPoint {
  x: number
  y: number
  /** Depth-buffer value in `[0, 1]` where `0` is the near plane. */
  z: number
}

export interface Size {
  width: number
  height: number
}

export interface CameraSpec {
  eye: Vec3
  target: Vec3
  up: Vec3
  projection: Projection
  /** Vertical field of view in degrees (perspective). */
  fovY: number
  /** Half-height of the orthographic viewing box in world units. */
  orthoHalfHeight: number
  near: number
  far: number
}

export interface CameraMatrices {
  spec: CameraSpec
  aspect: number
  view: Mat4
  projection: Mat4
  viewProjection: Mat4
}

export type TransformsMode = 'single' | 'order'
export type CameraMode = 'inspector' | 'projections' | 'relative'
export type ObserverPreset = 'iso' | 'side' | 'top'
export type RelativeAction = 'cube' | 'camera' | 'compare'
export type VisibilityMode = 'culling' | 'triangle' | 'depth'
export type TriangleGrid = 16 | 20 | 24
export type PipelineMode = 'pipeline' | 'parallel'
export type ParallelExec = 'seq' | 'batch'
export type ParallelCubeCount = 1 | 4 | 16 | 64 | 256
export type ParallelBatchSize = 8 | 16 | 32
export type SceneId = 'wave' | 'tunnel' | 'helix' | 'exploded'
export type SceneCameraPreset = 'orbit' | 'low' | 'top' | 'side'
export type WavePattern = 'linear' | 'radial' | 'interference' | 'spiral'
export type WavePalette = 'oceanic' | 'blue-amber' | 'aurora' | 'spectrum'
export type WaveGrid = 12 | 16 | 24 | 32
export type PlaybackSpeed = 0.25 | 0.5 | 1 | 2 | 4

export interface Rotation {
  rx: number
  ry: number
  rz: number
}

export interface Scale {
  sx: number
  sy: number
  sz: number
}

export interface Translation {
  tx: number
  ty: number
  tz: number
}

/** `/3d/transforms`: one SRT cube or the paired `Order Matters` experiment. */
export interface TransformsState {
  mode: TransformsMode
  pose: Pose
  render: RenderMode
  diagonals: boolean
  axes: boolean
  ghost: boolean
  trail: boolean
  /** Inspected vertex; `null` keeps the clean first screen without a trail target. */
  vertex: VertexIndex | null
  projection: Projection
  /** Transformation order applied to the left cube of `Order Matters`; the right cube uses the other one. */
  order: TransformOrder
  axis: Axis
  offset: number
  /** Sweep angle `θmax` in degrees reached by the synchronized `Order Matters` playback. */
  angle: number
  /** Paused `Order Matters` time in seconds; `null` while playing. */
  t: number | null
}

/** `/3d/camera`: Camera Inspector, Perspective vs Orthographic, and Object vs Camera. */
export interface CameraState {
  mode: CameraMode
  projection: Projection
  fov: number
  ortho: number
  /** Camera distance (`inspector`) or test-cube distance along the view axis (`projections`). */
  dist: number
  rotation: Rotation
  vertex: VertexIndex
  observer: ObserverPreset
  dz: number
  action: RelativeAction
  showObserver: boolean
}

/** `/3d/visibility`: back-face culling, triangle rasterization, and depth buffer. */
export interface VisibilityState {
  mode: VisibilityMode
  rotation: Rotation
  cull: boolean
  normals: boolean
  grid: TriangleGrid
  /** Inspected pixel on the zoomed grid (`triangle`) or the 400 × 300 depth frame (`depth`). */
  pixel: { x: number; y: number } | null
  zbuffer: boolean
  /** Paused triangle-rasterization step; `null` opens the completed run. */
  step: number | null
}

/** `/3d/pipeline`: eight-stage vertex-to-pixel trace and parallel vertex visualization. */
export interface PipelineState {
  mode: PipelineMode
  rotation: Rotation
  scale: Scale
  translation: Translation
  projection: Projection
  vertex: VertexIndex
  /** Step 7 loupe pixel in the 400 × 300 reference frame; `null` picks the default interior pixel. */
  pixel: { x: number; y: number } | null
  /** Pipeline stage `0..7`, or the paused parallel tick (`null` plays from tick `0`). */
  step: number | null
  exec: ParallelExec
  cubes: ParallelCubeCount
  batch: ParallelBatchSize
}

/** `/3d/scenes`: the four procedural compositions. */
export interface ScenesState {
  scene: SceneId
  pattern: WavePattern
  /** Explicit Cube Wave density; `null` follows the responsive default (`32` desktop, `16` mobile). */
  grid: WaveGrid | null
  amplitude: number
  frequency: number
  speed: PlaybackSpeed
  palette: WavePalette
  render: RenderMode
  projection: Projection
  camera: SceneCameraPreset | null
  /** Custom orbit (or tunnel look) angles from dragging; `null` follows the camera preset. */
  yaw: number | null
  pitch: number | null
  /** Cube Wave only: circles the `3/4 Orbit` preset with scene time until custom angles take over. */
  autoOrbit: boolean
  /** Tunnel cube count or Double Helix pair count. */
  count: number
  twist: number
  turns: number
  radius: number
  /** Manual Exploded Cube separation `0..1`; `null` oscillates with time. */
  explode: number | null
  track: boolean
  /** Paused time in seconds; `null` while playing. */
  t: number | null
}
