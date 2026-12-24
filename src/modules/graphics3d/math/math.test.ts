import { describe, expect, it } from 'vitest'
import type { Pose, Vec3 } from '../types'
import {
  clipToNdc, composeOrder, composeSRT, fromRows, identity, lookAt, mat4At, multiply, ndcToScreen, orbitEye,
  orthographic, perspective, rotationX, rotationXYZ, rotationY, rotationZ, scaling, toRows, toVec3, transformPoint, translation,
} from './mat4'
import { cross, dot, length, normalize } from './vec'

const pose = (overrides: Partial<Pose> = {}): Pose => ({ rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1, tx: 0, ty: 0, tz: 0, ...overrides })

function expectVec(actual: readonly number[], expected: readonly number[], digits = 5) {
  expect(actual).toHaveLength(expected.length)
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, digits))
}

function expectMatrix(actual: Float32Array, expected: Float32Array) {
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, 5))
}

describe('column-major matrices', () => {
  it('stores element (row, col) at m[col * 4 + row] and reads it back with mat4At', () => {
    const m = fromRows([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]])
    expect(Array.from(m.slice(0, 4))).toEqual([1, 5, 9, 13])
    expect(mat4At(m, 0, 3)).toBe(4)
    expect(mat4At(m, 3, 0)).toBe(13)
    expect(toRows(m)).toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]])
  })

  it('treats the identity as the neutral element and supports aliasing output', () => {
    const m = fromRows([[2, 0, 1, 3], [0, 1, 0, -2], [1, 0, 1, 4], [0, 0, 0, 1]])
    expectMatrix(multiply(identity(), m), m)
    expectMatrix(multiply(m, identity()), m)
    const squared = multiply(m, m)
    const aliased = Float32Array.from(m)
    multiply(aliased, aliased, aliased)
    expectMatrix(aliased, squared)
  })

  it('applies translation only to points with w = 1', () => {
    expectVec(transformPoint(translation(2, -3, 4), [1, 1, 1]), [3, -2, 5, 1])
    expectVec(transformPoint(scaling(2, 3, 4), [1, 1, 1]), [2, 3, 4, 1])
  })

  it('rotates counter-clockwise about each right-handed axis', () => {
    expectVec(transformPoint(rotationX(90), [0, 1, 0]), [0, 0, 1, 1])
    expectVec(transformPoint(rotationY(90), [0, 0, 1]), [1, 0, 0, 1])
    expectVec(transformPoint(rotationZ(90), [1, 0, 0]), [0, 1, 0, 1])
  })

  it('composes R = Rz · Ry · Rx so the X rotation is applied first', () => {
    const point: Vec3 = [0, 1, 0]
    const afterX = toVec3(transformPoint(rotationX(90), point))
    const afterY = toVec3(transformPoint(rotationY(90), afterX))
    expectVec(afterX, [0, 0, 1])
    expectVec(afterY, [1, 0, 0])
    expectVec(transformPoint(rotationXYZ(90, 90, 90), point), transformPoint(rotationZ(90), afterY))
    expectVec(transformPoint(rotationXYZ(90, 90, 90), point), [0, 1, 0, 1])
    expectVec(transformPoint(rotationXYZ(0, 90, 90), [0, 0, 1]), [0, 1, 0, 1])
  })

  it('composes M = T · R · S: scale, then rotate, then translate', () => {
    const m = composeSRT(pose({ sx: 2, rz: 90, tx: 5 }))
    expectVec(transformPoint(m, [1, 0, 0]), [5, 2, 0, 1])
    expectMatrix(m, multiply(translation(5, 0, 0), multiply(rotationZ(90), scaling(2, 1, 1))))
  })
})

describe('non-commutative transform order', () => {
  it('shows T · R differs from R · T', () => {
    const tr = multiply(translation(2, 0, 0), rotationY(90))
    const rt = multiply(rotationY(90), translation(2, 0, 0))
    expect(Array.from(tr)).not.toEqual(Array.from(rt))
    expectVec(transformPoint(tr, [0, 0, 0]), [2, 0, 0, 1])
    expectVec(transformPoint(rt, [0, 0, 0]), [0, 0, -2, 1])
  })

  it('keeps the R → T center fixed while the T → R center orbits the origin at radius |d|', () => {
    for (const angle of [0, 45, 120, 250]) {
      expectVec(transformPoint(composeOrder('rt', 'y', angle, 1.4), [0, 0, 0]), [1.4, 0, 0, 1])
      const orbit = transformPoint(composeOrder('tr', 'y', angle, 1.4), [0, 0, 0])
      expect(Math.hypot(orbit[0], orbit[1], orbit[2])).toBeCloseTo(1.4, 5)
      expect(orbit[1]).toBeCloseTo(0, 6)
    }
    expectVec(transformPoint(composeOrder('tr', 'y', 90, 1.4), [0, 0, 0]), [0, 0, -1.4, 1])
    expectVec(transformPoint(composeOrder('tr', 'x', 90, 1.2), [0, 0, 0]), [0, 0, 1.2, 1])
  })
})

describe('camera matrices', () => {
  it('builds an orthonormal right-handed lookAt basis that maps the eye to the origin', () => {
    const eye: Vec3 = [3, 4, 5]
    const view = lookAt(eye, [0, 0, 0], [0, 1, 0])
    const rows = toRows(view).slice(0, 3).map(([x, y, z]): Vec3 => [x, y, z])
    for (const row of rows) expect(length(row)).toBeCloseTo(1, 6)
    expect(dot(rows[0], rows[1])).toBeCloseTo(0, 6)
    expect(dot(rows[1], rows[2])).toBeCloseTo(0, 6)
    expect(dot(rows[0], rows[2])).toBeCloseTo(0, 6)
    expectVec(cross(rows[0], rows[1]), rows[2])
    expectVec(rows[2], normalize(eye))
    expectVec(transformPoint(view, eye), [0, 0, 0, 1])
    expectVec(transformPoint(view, [0, 0, 0]), [0, 0, -Math.hypot(3, 4, 5), 1], 4)
  })

  it('maps perspective near and far planes to NDC z = -1 and +1 with w_c = -z_view', () => {
    const projection = perspective(60, 1.5, 0.5, 40)
    const near = transformPoint(projection, [0, 0, -0.5])
    const far = transformPoint(projection, [0, 0, -40])
    expect(near[3]).toBeCloseTo(0.5, 6)
    expect(far[3]).toBeCloseTo(40, 4)
    expect(clipToNdc(near)[2]).toBeCloseTo(-1, 5)
    expect(clipToNdc(far)[2]).toBeCloseTo(1, 4)
    const edge = Math.tan(Math.PI / 6) * 10
    expectVec(clipToNdc(transformPoint(projection, [edge * 1.5, edge, -10])), [1, 1, clipToNdc(transformPoint(projection, [0, 0, -10]))[2]])
  })

  it('maps the orthographic box to [-1, 1]³ with w_c = 1', () => {
    const projection = orthographic(4, 3, 1, 21)
    expectVec(transformPoint(projection, [-4, -3, -1]), [-1, -1, -1, 1])
    expectVec(transformPoint(projection, [4, 3, -21]), [1, 1, 1, 1])
    expectVec(transformPoint(projection, [2, 1.5, -11]), [0.5, 0.5, 0, 1])
  })

  it('maps y-up NDC to a y-down framebuffer and z_buf to [0, 1]', () => {
    const size = { width: 400, height: 300 }
    expect(ndcToScreen([-1, 1, -1], size)).toEqual({ x: 0, y: 0, z: 0 })
    expect(ndcToScreen([1, -1, 1], size)).toEqual({ x: 400, y: 300, z: 1 })
    expect(ndcToScreen([0, 0.5, 0], size)).toEqual({ x: 200, y: 75, z: 0.5 })
  })

  it('orbits the eye around the target by yaw and pitch', () => {
    expectVec(orbitEye([0, 0, 0], 5, 0, 0), [0, 0, 5])
    expectVec(orbitEye([0, 0, 0], 5, 90, 0), [5, 0, 0])
    expectVec(orbitEye([1, 2, 3], 2, 0, 90), [1, 4, 3])
  })
})
