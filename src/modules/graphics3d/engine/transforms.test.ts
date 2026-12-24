import { describe, expect, it } from 'vitest'
import { cameraMatrices, clipToNdc, composeSRT, rotationY, transformPoint } from '../math/mat4'
import type { Pose } from '../types'
import { CUBE_VERTICES } from './geometry'
import {
  IDENTITY_POSE, ORDER_PERIOD_SECONDS, ORDER_SWEEP_SECONDS, interpolatePose, orderCamera, orderCenterPath, orderCube, orderSweepAngle,
  vertexTrail,
} from './transforms'

const close = (actual: readonly number[], expected: readonly number[], digits = 5) =>
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, digits))

describe('vertex trail', () => {
  it('runs from p_local to p_world = M · p_local', () => {
    const pose: Pose = { rx: 22, ry: -32, rz: 8, sx: 1.6, sy: 0.6, sz: 1, tx: 0.8, ty: -0.4, tz: 0.2 }
    const trail = vertexTrail(pose, 6)
    close(trail[0], CUBE_VERTICES[6])
    close(trail[trail.length - 1], transformPoint(composeSRT(pose), CUBE_VERTICES[6]).slice(0, 3))
    expect(interpolatePose(pose, 0)).toEqual(IDENTITY_POSE)
  })

  it('traces an exact arc around the rotation axis for a single-axis rotation', () => {
    const pose: Pose = { ...IDENTITY_POSE, ry: 45 }
    const trail = vertexTrail(pose, 6, 12)
    for (const [x, y, z] of trail) {
      expect(y).toBeCloseTo(1, 6)
      expect(Math.hypot(x, z)).toBeCloseTo(Math.SQRT2, 6)
    }
    close(trail[6], transformPoint(rotationY(22.5), CUBE_VERTICES[6]).slice(0, 3))
  })
})

describe('Order Matters', () => {
  it('eases the sweep 0 → θmax → 0 over one period', () => {
    expect(orderSweepAngle(120, 0)).toBe(0)
    expect(orderSweepAngle(120, ORDER_SWEEP_SECONDS)).toBeCloseTo(120, 9)
    expect(orderSweepAngle(120, ORDER_PERIOD_SECONDS)).toBeCloseTo(0, 9)
  })

  it('keeps the R → T center fixed at d while the T → R center orbits the origin at |d|', () => {
    for (const theta of [0, 37, 90, 120, 300]) {
      close(orderCube('rt', 'y', theta, 1.4).center, [1.4, 0, 0])
      const [x, y, z] = orderCube('tr', 'y', theta, 1.4).center
      expect(y).toBeCloseTo(0, 6)
      expect(Math.hypot(x, z)).toBeCloseTo(1.4, 6)
    }
    close(orderCube('tr', 'y', 90, 1.4).center, [0, 0, -1.4])
    close(orderCube('tr', 'x', 90, 1.4).center, [0, 0, 1.4])
  })

  it('samples the center path as a point for R → T and a circular arc for T → R', () => {
    expect(new Set(orderCenterPath('rt', 'z', 1, 0, 120, 8).map(point => point.map(value => value.toFixed(6)).join()))).toHaveLength(1)
    const arc = orderCenterPath('tr', 'z', 1, 0, 180, 8)
    close(arc[0], [1, 0, 0])
    close(arc[8], [-1, 0, 0])
    arc.forEach(([x, y]) => expect(Math.hypot(x, y)).toBeCloseTo(1, 6))
  })

  it('frames both cubes at the widest offset for every axis, angle, and viewport shape', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      for (const aspect of [0.6, 0.86, 1.9]) {
        const { viewProjection } = cameraMatrices(orderCamera('perspective', aspect, axis), aspect)
        for (let theta = 0; theta < 360; theta += 15) {
          for (const order of ['rt', 'tr'] as const) {
            for (const corner of CUBE_VERTICES) {
              const world = transformPoint(orderCube(order, axis, theta, 2).model, corner)
              const [x, y] = clipToNdc(transformPoint(viewProjection, [world[0], world[1], world[2]]))
              expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.97)
            }
          }
        }
      }
    }
  })
})
