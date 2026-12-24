import { composeOrder, composeSRT, orbitEye, transformPoint } from '../math/mat4'
import { degToRad } from '../math/vec'
import type { Axis, CameraSpec, Mat4, Pose, Projection, TransformOrder, Vec3, VertexIndex } from '../types'
import { CUBE_VERTICES } from './geometry'
import { PIPELINE_CAMERA } from './pipeline'

export const IDENTITY_POSE: Pose = { rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, tx: 0, ty: 0, tz: 0 }

/** Samples of the interpolated vertex trail (one per `1/TRAIL_SAMPLES` of the transform). */
export const TRAIL_SAMPLES = 48

/** `Single Cube` camera: the pipeline camera, pulled back on portrait canvases so the whole cube stays in frame. */
export function transformsCamera(projection: Projection, aspect: number): CameraSpec {
  const pullBack = Math.max(1, 1 / Math.max(0.1, aspect))
  return {
    ...PIPELINE_CAMERA,
    projection,
    eye: [0, 0, PIPELINE_CAMERA.eye[2] * pullBack],
    orthoHalfHeight: PIPELINE_CAMERA.orthoHalfHeight * pullBack,
    far: PIPELINE_CAMERA.far * pullBack,
  }
}

/** Raised three-quarter camera shared by both `Order Matters` viewports, framing the orbit circle and the cube. */
export const ORDER_CAMERA_YAW = 28
export const ORDER_CAMERA_PITCH = 24
export const ORDER_CAMERA_FOV = 45
/** World half-extents to keep in frame: the widest orbit (`|d| = 2` plus the cube half-diagonal) and, for `Y`, the flat orbit's height. */
const ORDER_HALF_WIDTH = 3.9
const ORDER_FLAT_HALF_HEIGHT = 3.1
/** Headroom for perspective magnification of the orbit's near side. */
const ORDER_FRAME_MARGIN = 1.15

/**
 * Shared `Order Matters` camera, fixed for every offset and angle so both cubes keep one scale: it frames the widest orbit,
 * and gets closer on wide viewports when the orbit lies flat (`Y` axis) and only needs the cube's height.
 */
export function orderCamera(projection: Projection, aspect: number, axis: Axis = 'y'): CameraSpec {
  const halfHeight = Math.max(axis === 'y' ? ORDER_FLAT_HALF_HEIGHT : ORDER_HALF_WIDTH, ORDER_HALF_WIDTH / Math.max(0.1, aspect))
  const tangent = Math.tan(degToRad(ORDER_CAMERA_FOV / 2))
  const distance = (halfHeight * ORDER_FRAME_MARGIN) / tangent
  return {
    eye: orbitEye([0, 0, 0], distance, ORDER_CAMERA_YAW, ORDER_CAMERA_PITCH),
    target: [0, 0, 0],
    up: [0, 1, 0],
    projection,
    fovY: ORDER_CAMERA_FOV,
    orthoHalfHeight: distance * tangent,
    near: 0.5,
    far: distance * 3,
  }
}

/** Pose reached after a fraction `s ∈ [0, 1]` of every SRT parameter, from the identity (`s = 0`) to `pose` (`s = 1`). */
export function interpolatePose(pose: Pose, s: number): Pose {
  const mix = (from: number, to: number) => from + (to - from) * s
  return {
    rx: mix(0, pose.rx), ry: mix(0, pose.ry), rz: mix(0, pose.rz),
    sx: mix(1, pose.sx), sy: mix(1, pose.sy), sz: mix(1, pose.sz),
    tx: mix(0, pose.tx), ty: mix(0, pose.ty), tz: mix(0, pose.tz),
  }
}

/**
 * World-space path of one vertex while every SRT parameter grows linearly from the identity to `pose`:
 * `p(s) = M(s) · p_local`. A single-axis rotation yields an exact circular arc around that axis.
 */
export function vertexTrail(pose: Pose, vertex: VertexIndex, samples = TRAIL_SAMPLES): Vec3[] {
  const local = CUBE_VERTICES[vertex]
  return Array.from({ length: samples + 1 }, (_, index) => worldPoint(composeSRT(interpolatePose(pose, index / samples)), local))
}

export function worldPoint(model: Mat4, local: Vec3): Vec3 {
  const [x, y, z] = transformPoint(model, local)
  return [x, y, z]
}

/** Half period (seconds) of the `Order Matters` sweep. */
export const ORDER_SWEEP_SECONDS = 2.5
/** Clock period of the sweep: `θ(t)` returns to `0` after `0 → θmax → 0`. */
export const ORDER_PERIOD_SECONDS = ORDER_SWEEP_SECONDS * 2

/** Eased sweep `θ(t) = θmax · (1 − cos(π t / T)) / 2`: `0` at `t = 0`, `θmax` at `t = T`, back to `0` at `2T`. */
export function orderSweepAngle(angle: number, t: number): number {
  return (angle * (1 - Math.cos((Math.PI * t) / ORDER_SWEEP_SECONDS))) / 2
}

export function otherOrder(order: TransformOrder): TransformOrder {
  return order === 'rt' ? 'tr' : 'rt'
}

export const ORDER_LABELS: Record<TransformOrder, { name: string; formula: string }> = {
  rt: { name: 'Rotate → Translate', formula: 'M = T(d) · R(θ)' },
  tr: { name: 'Translate → Rotate', formula: 'M = R(θ) · T(d)' },
}

export interface OrderCube {
  order: TransformOrder
  model: Mat4
  /** World position of the cube center, `M · (0, 0, 0, 1)`. */
  center: Vec3
}

export function orderCube(order: TransformOrder, axis: Axis, theta: number, offset: number): OrderCube {
  const model = composeOrder(order, axis, theta, offset)
  return { order, model, center: worldPoint(model, [0, 0, 0]) }
}

/** Path of the cube center while `θ` runs from `from` to `to` degrees (a fixed point for `rt`, a circular arc for `tr`). */
export function orderCenterPath(order: TransformOrder, axis: Axis, offset: number, from: number, to: number, samples = 64): Vec3[] {
  return Array.from({ length: samples + 1 }, (_, index) => orderCube(order, axis, from + ((to - from) * index) / samples, offset).center)
}
