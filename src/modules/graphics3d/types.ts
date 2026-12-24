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
