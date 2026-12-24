import { describe, expect, it } from 'vitest'
import { clipToNdc, multiply, perspective, transformPoint, translation } from '../math/mat4'
import type { Vec4 } from '../types'
import {
  ALL_PLANES_MASK, CLIP_EPS, NEAR_PLANE_MASK, clipPolygon, clipSegment, clipTests, failingPlanes, isInsideFrustum, outcode,
  planeDistance,
} from './clipper'

const insideAll = (vertex: Vec4) => [0, 1, 2, 3, 4, 5].every(plane => planeDistance(plane, ...vertex) >= -CLIP_EPS)

describe('six-plane clip-space diagnostics', () => {
  it('passes every inequality for a vertex inside the frustum', () => {
    const tests = clipTests([0.2, -0.4, 0.5, 1])
    expect(tests.map(test => test.plane)).toEqual(['Left', 'Right', 'Bottom', 'Top', 'Near', 'Far'])
    expect(tests.every(test => test.pass)).toBe(true)
    expect(tests.map(test => test.inequality)).toEqual(['-w ≤ x', 'x ≤ w', '-w ≤ y', 'y ≤ w', '-w ≤ z', 'z ≤ w'])
    expect(isInsideFrustum([0.2, -0.4, 0.5, 1])).toBe(true)
  })

  it('reports the exact failing plane with its signed margin', () => {
    const tests = clipTests([5, 0, 0, 3])
    expect(tests.filter(test => !test.pass)).toEqual([{ plane: 'Right', inequality: 'x ≤ w', margin: -2, pass: false }])
    expect(failingPlanes([-5, 4, 0, 3])).toEqual(['Left', 'Top'])
    expect(failingPlanes([0, -4, -6, 3])).toEqual(['Bottom', 'Near'])
    expect(failingPlanes([0, 0, 7, 3])).toEqual(['Far'])
  })

  it('treats the boundary as inside and sets outcode bits per failing plane', () => {
    expect(failingPlanes([2, -2, 2, 2])).toEqual([])
    expect(outcode(2, -2, -2, 2)).toBe(0)
    expect(outcode(2.01, 0, 0, 2)).toBe(1 << 1)
    expect(outcode(-3, 0, -3, 2)).toBe((1 << 0) | (1 << 4))
  })

  it('rejects every plane for a vertex behind a perspective camera', () => {
    const clip = transformPoint(perspective(60, 1, 0.5, 50), [0, 0, 2])
    expect(clip[3]).toBeLessThan(0)
    expect(failingPlanes(clip)).toContain('Near')
  })
})

describe('homogeneous Sutherland–Hodgman clipping', () => {
  it('keeps a polygon that is fully inside unchanged', () => {
    const triangle: Vec4[] = [[0, 0, 0, 1], [0.5, 0, 0, 1], [0, 0.5, 0.2, 1]]
    expect(clipPolygon(triangle)).toEqual(triangle)
  })

  it('removes a polygon that is fully outside one plane', () => {
    expect(clipPolygon([[2, 0, 0, 1], [3, 0, 0, 1], [2, 1, 0, 1]])).toEqual([])
  })

  it('clips a triangle crossing w <= 0 at the near plane before any divide', () => {
    const projection = perspective(60, 1, 0.5, 50)
    const triangle = ([[0, 0, -4], [1, 0, -4], [0, 1, 3]] as const).map(point => transformPoint(projection, point))
    expect(triangle[2][3]).toBeLessThan(0)

    const clipped = clipPolygon(triangle, NEAR_PLANE_MASK)
    expect(clipped).toHaveLength(4)
    for (const vertex of clipped) {
      expect(vertex[2] + vertex[3]).toBeGreaterThanOrEqual(-CLIP_EPS)
      expect(vertex[3]).toBeGreaterThanOrEqual(0.5 - 1e-6)
      for (const value of clipToNdc(vertex)) expect(Number.isFinite(value)).toBe(true)
      expect(clipToNdc(vertex)[2]).toBeGreaterThanOrEqual(-1 - 1e-6)
    }
  })

  it('clips a triangle larger than the frustum against all six planes', () => {
    const projection = multiply(perspective(45, 1, 1, 20), translation(0, 0, -5))
    const triangle = ([[-30, -30, 0], [30, -30, 0], [0, 30, 0]] as const).map(point => transformPoint(projection, point))
    const clipped = clipPolygon(triangle, ALL_PLANES_MASK)
    expect(clipped.length).toBeGreaterThanOrEqual(4)
    expect(clipped.every(insideAll)).toBe(true)
    const xs = clipped.map(vertex => vertex[0] / vertex[3])
    expect(Math.min(...xs)).toBeCloseTo(-1, 6)
    expect(Math.max(...xs)).toBeCloseTo(1, 6)
  })

  it('clips a segment that crosses behind the camera to its visible part', () => {
    const projection = perspective(60, 1, 0.5, 50)
    const segment = clipSegment(transformPoint(projection, [0, 0, -2]), transformPoint(projection, [0, 0, 4]))
    expect(segment).not.toBeNull()
    const [, end] = segment!
    expect(clipToNdc(end)[2]).toBeCloseTo(-1, 6)
    expect(clipSegment([2, 0, 0, 1], [3, 0, 0, 1])).toBeNull()
  })
})
