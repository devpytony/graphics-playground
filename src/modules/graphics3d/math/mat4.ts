import type { Axis, CameraMatrices, CameraSpec, Mat4, Pose, ScreenPoint, Size, TransformOrder, Vec3, Vec4 } from '../types'
import { cross, degToRad, dot, normalize, sub } from './vec'

export function mat4(): Mat4 {
  return new Float32Array(16)
}

export function identity(out: Mat4 = mat4()): Mat4 {
  out.fill(0)
  out[0] = 1
  out[5] = 1
  out[10] = 1
  out[15] = 1
  return out
}

/** Reads element `(row, col)` so matrices can be displayed in textbook orientation. */
export function mat4At(m: Mat4, row: number, col: number): number {
  return m[col * 4 + row]
}

/** Builds a column-major matrix from four textbook rows. */
export function fromRows(rows: readonly (readonly number[])[], out: Mat4 = mat4()): Mat4 {
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) out[col * 4 + row] = rows[row][col]
  }
  return out
}

export function toRows(m: Mat4): number[][] {
  return [0, 1, 2, 3].map(row => [0, 1, 2, 3].map(col => mat4At(m, row, col)))
}

/** `out = a · b`; `out` may alias either operand. */
export function multiply(a: Mat4, b: Mat4, out: Mat4 = mat4()): Mat4 {
  const a00 = a[0], a10 = a[1], a20 = a[2], a30 = a[3]
  const a01 = a[4], a11 = a[5], a21 = a[6], a31 = a[7]
  const a02 = a[8], a12 = a[9], a22 = a[10], a32 = a[11]
  const a03 = a[12], a13 = a[13], a23 = a[14], a33 = a[15]
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3]
    out[col * 4] = a00 * b0 + a01 * b1 + a02 * b2 + a03 * b3
    out[col * 4 + 1] = a10 * b0 + a11 * b1 + a12 * b2 + a13 * b3
    out[col * 4 + 2] = a20 * b0 + a21 * b1 + a22 * b2 + a23 * b3
    out[col * 4 + 3] = a30 * b0 + a31 * b1 + a32 * b2 + a33 * b3
  }
  return out
}

export function multiplyAll(...matrices: Mat4[]): Mat4 {
  const out = identity()
  for (const matrix of matrices) multiply(out, matrix, out)
  return out
}

export function scaling(sx: number, sy: number, sz: number, out: Mat4 = mat4()): Mat4 {
  identity(out)
  out[0] = sx
  out[5] = sy
  out[10] = sz
  return out
}

export function translation(tx: number, ty: number, tz: number, out: Mat4 = mat4()): Mat4 {
  identity(out)
  out[12] = tx
  out[13] = ty
  out[14] = tz
  return out
}

export function rotationX(degrees: number, out: Mat4 = mat4()): Mat4 {
  const c = Math.cos(degToRad(degrees))
  const s = Math.sin(degToRad(degrees))
  return fromRows([[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]], out)
}

export function rotationY(degrees: number, out: Mat4 = mat4()): Mat4 {
  const c = Math.cos(degToRad(degrees))
  const s = Math.sin(degToRad(degrees))
  return fromRows([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]], out)
}

export function rotationZ(degrees: number, out: Mat4 = mat4()): Mat4 {
  const c = Math.cos(degToRad(degrees))
  const s = Math.sin(degToRad(degrees))
  return fromRows([[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], out)
}

export function rotationAxis(axis: Axis, degrees: number, out: Mat4 = mat4()): Mat4 {
  if (axis === 'x') return rotationX(degrees, out)
  if (axis === 'y') return rotationY(degrees, out)
  return rotationZ(degrees, out)
}

/** `R = Rz(θz) · Ry(θy) · Rx(θx)`: the X rotation is applied first to column vectors. */
export function rotationXYZ(rx: number, ry: number, rz: number, out: Mat4 = mat4()): Mat4 {
  return multiply(multiply(rotationZ(rz), rotationY(ry)), rotationX(rx), out)
}

/** `M = T · R · S`. */
export function composeSRT(pose: Pose, out: Mat4 = mat4()): Mat4 {
  const rotation = rotationXYZ(pose.rx, pose.ry, pose.rz)
  multiply(rotation, scaling(pose.sx, pose.sy, pose.sz), out)
  return multiply(translation(pose.tx, pose.ty, pose.tz), out, out)
}

/** Offset direction perpendicular to each rotation axis used by `Order Matters`. */
export function orderOffset(axis: Axis, offset: number): Vec3 {
  return axis === 'x' ? [0, offset, 0] : [offset, 0, 0]
}

/**
 * `rt` (Rotate → Translate) is `T(d) · R(θ)`: the cube spins around its own center fixed at `d`.
 * `tr` (Translate → Rotate) is `R(θ) · T(d)`: the cube center orbits the world origin at radius `|d|`.
 */
export function composeOrder(order: TransformOrder, axis: Axis, degrees: number, offset: number, out: Mat4 = mat4()): Mat4 {
  const [dx, dy, dz] = orderOffset(axis, offset)
  const rotation = rotationAxis(axis, degrees)
  const shift = translation(dx, dy, dz)
  return order === 'rt' ? multiply(shift, rotation, out) : multiply(rotation, shift, out)
}

/** View matrix whose `+Z` axis is `normalize(eye - target)`, so the camera looks down `-Z`. */
export function lookAt(eye: Vec3, target: Vec3, up: Vec3, out: Mat4 = mat4()): Mat4 {
  const forward = normalize(sub(eye, target))
  let right = normalize(cross(up, forward))
  if (right[0] === 0 && right[1] === 0 && right[2] === 0) right = normalize(cross([0, 0, -1], forward))
  const trueUp = cross(forward, right)
  return fromRows([
    [right[0], right[1], right[2], -dot(right, eye)],
    [trueUp[0], trueUp[1], trueUp[2], -dot(trueUp, eye)],
    [forward[0], forward[1], forward[2], -dot(forward, eye)],
    [0, 0, 0, 1],
  ], out)
}

/** OpenGL perspective: `z_view = -near → z_ndc = -1`, `z_view = -far → +1`, and `w_c = -z_view`. */
export function perspective(fovYDegrees: number, aspect: number, near: number, far: number, out: Mat4 = mat4()): Mat4 {
  const f = 1 / Math.tan(degToRad(fovYDegrees) / 2)
  return fromRows([
    [f / aspect, 0, 0, 0],
    [0, f, 0, 0],
    [0, 0, (far + near) / (near - far), (2 * far * near) / (near - far)],
    [0, 0, -1, 0],
  ], out)
}

/** Maps `[-halfW, halfW] × [-halfH, halfH] × [-near, -far]` to `[-1, 1]³` with `w_c = 1`. */
export function orthographic(halfWidth: number, halfHeight: number, near: number, far: number, out: Mat4 = mat4()): Mat4 {
  return fromRows([
    [1 / halfWidth, 0, 0, 0],
    [0, 1 / halfHeight, 0, 0],
    [0, 0, -2 / (far - near), -(far + near) / (far - near)],
    [0, 0, 0, 1],
  ], out)
}

export function projectionMatrix(spec: CameraSpec, aspect: number, out: Mat4 = mat4()): Mat4 {
  return spec.projection === 'perspective'
    ? perspective(spec.fovY, aspect, spec.near, spec.far, out)
    : orthographic(spec.orthoHalfHeight * aspect, spec.orthoHalfHeight, spec.near, spec.far, out)
}

export function cameraMatrices(spec: CameraSpec, aspect: number): CameraMatrices {
  const view = lookAt(spec.eye, spec.target, spec.up)
  const projection = projectionMatrix(spec, aspect)
  return { spec, aspect, view, projection, viewProjection: multiply(projection, view) }
}

/** Eye position orbiting `target` by yaw around `+Y` and pitch above the XZ plane (degrees). */
export function orbitEye(target: Vec3, distance: number, yaw: number, pitch: number): Vec3 {
  const cosPitch = Math.cos(degToRad(pitch))
  return [
    target[0] + distance * cosPitch * Math.sin(degToRad(yaw)),
    target[1] + distance * Math.sin(degToRad(pitch)),
    target[2] + distance * cosPitch * Math.cos(degToRad(yaw)),
  ]
}

export function transformPoint(m: Mat4, p: Vec3): Vec4 {
  return transformVec4(m, [p[0], p[1], p[2], 1])
}

export function transformVec4(m: Mat4, v: Vec4): Vec4 {
  const [x, y, z, w] = v
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ]
}

/** Allocation-free `M · (x, y, z, 1)` written to `out[offset..offset + 3]`. */
export function transformPointInto(m: Mat4, x: number, y: number, z: number, out: Float32Array | Float64Array, offset: number): void {
  out[offset] = m[0] * x + m[4] * y + m[8] * z + m[12]
  out[offset + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]
  out[offset + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
  out[offset + 3] = m[3] * x + m[7] * y + m[11] * z + m[15]
}

export function toVec3(v: Vec4): Vec3 {
  return [v[0], v[1], v[2]]
}

export function clipToNdc(clip: Vec4): Vec3 {
  return [clip[0] / clip[3], clip[1] / clip[3], clip[2] / clip[3]]
}

/** Viewport transform from `y-up` NDC to a `y-down` framebuffer with `z_buf ∈ [0, 1]`. */
export function ndcToScreen(ndc: Vec3, size: Size): ScreenPoint {
  return {
    x: (ndc[0] + 1) * 0.5 * size.width,
    y: (1 - ndc[1]) * 0.5 * size.height,
    z: (ndc[2] + 1) * 0.5,
  }
}
