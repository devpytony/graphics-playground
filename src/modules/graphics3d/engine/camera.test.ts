import { describe, expect, it } from 'vitest'
import { cameraMatrices, transformPoint } from '../math/mat4'
import { cross, dot, length, normalize, sub } from '../math/vec'
import { DEFAULT_CAMERA, PROJECTION_REFERENCE_DEPTH, defaultCameraState } from '../presets'
import type { CameraSpec, CameraState, Vec3, VertexIndex } from '../types'
import {
  CAMERA_VIEW_FRAME, COMPARISON_FRAME, OBSERVER_ORBITS, PROJECTION_EYE, PROJECTION_FORWARD, PROJECTION_PLANE_DISTANCE,
  REFERENCE_CUBES, RELATIVE_FOCUS, compareProjection, compareRelative, cubeRotation, edgePartner, inspectorCamera,
  inspectorFocus, inspectorMatrices, inspectorVolume, observerCamera, projectVertex, projectionCamera, relativeSetup,
  sliceCorners, testCubeCenter,
} from './camera'
import { CUBE_VERTICES } from './geometry'

const VERTICES: VertexIndex[] = [0, 1, 2, 3, 4, 5, 6, 7]
const close = (a: readonly number[], b: readonly number[], digits = 6) => a.forEach((value, index) => expect(value).toBeCloseTo(b[index], digits))

describe('Camera Inspector projection', () => {
  it('puts P′ on the projection plane and on the ray through the eye, landing on the same screen pixel', () => {
    const state: CameraState = { ...DEFAULT_CAMERA, rotation: { rx: 33, ry: -57, rz: 12 } }
    const camera = inspectorMatrices(state)
    const model = cubeRotation(state.rotation)
    for (const vertex of VERTICES) {
      const { trace, plane, planeWorld, rayOrigin } = projectVertex(vertex, model, camera)
      expect(rayOrigin).toEqual(camera.spec.eye)
      expect(planeWorld[2]).toBeCloseTo(state.dist - PROJECTION_PLANE_DISTANCE, 9)
      const toVertex = sub(trace.world, rayOrigin)
      const toPlane = sub(planeWorld, rayOrigin)
      expect(length(cross(toVertex, toPlane))).toBeLessThan(1e-6)
      expect(dot(toVertex, toPlane)).toBeGreaterThan(0)
      const clip = transformPoint(camera.viewProjection, planeWorld)
      const screen = [(clip[0] / clip[3] + 1) * 0.5 * CAMERA_VIEW_FRAME.width, (1 - clip[1] / clip[3]) * 0.5 * CAMERA_VIEW_FRAME.height]
      close(screen, [trace.screen!.x, trace.screen!.y], 3)
      close(plane, [trace.view[0] * PROJECTION_PLANE_DISTANCE / trace.depth, trace.view[1] * PROJECTION_PLANE_DISTANCE / trace.depth], 9)
    }
  })

  it('keeps orthographic rays parallel to the view axis with P′ = (x_view, y_view)', () => {
    const state: CameraState = { ...DEFAULT_CAMERA, projection: 'orthographic' }
    const camera = inspectorMatrices(state)
    const model = cubeRotation(state.rotation)
    const directions = VERTICES.map(vertex => {
      const { trace, plane, planeWorld, rayOrigin } = projectVertex(vertex, model, camera)
      close(plane, [trace.view[0], trace.view[1]], 9)
      expect(rayOrigin[2]).toBeCloseTo(state.dist, 9)
      return normalize(sub(planeWorld, rayOrigin))
    })
    directions.forEach(direction => close(direction, [0, 0, -1], 9))
  })

  it('moves the screen point of V6 when the projection switches, but never the 3D vertex', () => {
    const model = cubeRotation(DEFAULT_CAMERA.rotation)
    const perspective = projectVertex(6, model, inspectorMatrices(DEFAULT_CAMERA))
    const orthographic = projectVertex(6, model, inspectorMatrices({ ...DEFAULT_CAMERA, projection: 'orthographic' }))
    expect(orthographic.trace.world).toEqual(perspective.trace.world)
    expect(Math.hypot(orthographic.trace.screen!.x - perspective.trace.screen!.x, orthographic.trace.screen!.y - perspective.trace.screen!.y)).toBeGreaterThan(5)
  })
})

describe('Observer View framing', () => {
  it('keeps the inspected eye, its view volume, the projection plane, and the cube inside the observer frustum', () => {
    for (const [dist, fov, ortho] of [[3.2, 90, 4], [4.8, 48, 2.2], [8, 20, 0.8], [8, 90, 4]]) {
      for (const projection of ['perspective', 'orthographic'] as const) {
        const state: CameraState = { ...DEFAULT_CAMERA, dist, fov, ortho, projection }
        const focus = inspectorFocus(state)
        const volume = inspectorVolume(state)
        const plane = sliceCorners(inspectorCamera(state), 1, PROJECTION_PLANE_DISTANCE)
        const points: Vec3[] = [
          [0, 0, dist], ...volume.near, ...volume.far, ...plane,
          ...CUBE_VERTICES.map(vertex => transformPoint(cubeRotation(state.rotation), vertex).slice(0, 3) as unknown as Vec3),
        ]
        for (const orbit of Object.values(OBSERVER_ORBITS)) {
          for (const aspect of [0.7, 1.2, 1.8]) {
            const observer = cameraMatrices(observerCamera(orbit, focus, aspect), aspect)
            for (const point of points) {
              const [x, y, z, w] = transformPoint(observer.viewProjection, point)
              expect(w).toBeGreaterThan(0)
              expect(Math.max(Math.abs(x / w), Math.abs(y / w), Math.abs(z / w))).toBeLessThan(1)
            }
          }
        }
      }
    }
  })

  it('fits the scene below a reserved title without turning the observer', () => {
    const inset = 0.27
    const focus = inspectorFocus(DEFAULT_CAMERA)
    const volume = inspectorVolume(DEFAULT_CAMERA)
    const points: Vec3[] = [[0, 0, DEFAULT_CAMERA.dist], [2.2, 0, 0], [0, 2.2, 0], [0, 0, 2.2], ...volume.near, ...volume.far]
    const direction = ({ eye, target }: CameraSpec) => {
      const offset = eye.map((value, axis) => value - target[axis])
      return offset.map(value => value / Math.hypot(...offset))
    }
    for (const orbit of Object.values(OBSERVER_ORBITS)) {
      for (const aspect of [0.7, 1.7]) {
        const plain = observerCamera(orbit, focus, aspect)
        const titled = observerCamera(orbit, focus, aspect, inset)
        direction(titled).forEach((value, axis) => expect(value).toBeCloseTo(direction(plain)[axis], 9))
        const { viewProjection } = cameraMatrices(titled, aspect)
        const center = transformPoint(viewProjection, focus.center)
        expect(center[0] / center[3]).toBeCloseTo(0, 5)
        expect(center[1] / center[3]).toBeCloseTo(-inset, 5)
        for (const point of points) {
          const [x, y, , w] = transformPoint(viewProjection, point)
          expect(Math.abs(x / w)).toBeLessThan(1)
          expect(y / w).toBeGreaterThan(-1)
          expect(y / w).toBeLessThan(1 - 2 * inset)
        }
      }
    }
  })

  it('frames both relative-motion setups with one fixed observer', () => {
    const observer = cameraMatrices(observerCamera(OBSERVER_ORBITS.side, RELATIVE_FOCUS, 1.4), 1.4)
    for (const point of [[0, 0, 6], [0, 0, 3.5], [0, 0, 2.5 + Math.sqrt(3)], [0, 0, -Math.sqrt(3)]] as Vec3[]) {
      const [x, y, , w] = transformPoint(observer.viewProjection, point)
      expect(Math.max(Math.abs(x / w), Math.abs(y / w))).toBeLessThan(1)
    }
  })
})

describe('Perspective vs Ortho calibration', () => {
  it('slides the test cube exactly along the view axis', () => {
    const camera = cameraMatrices(projectionCamera('perspective', 48), 4 / 3)
    for (const dist of [4.5, 5, 8.5]) {
      const [x, y, z] = transformPoint(camera.view, testCubeCenter(dist))
      close([x, y, z], [0, 0, -dist], 6)
    }
    close(PROJECTION_FORWARD, normalize(sub(testCubeCenter(1), PROJECTION_EYE)), 9)
  })

  it('maps points at z_ref = -5 to identical pixels in both viewports and diverges elsewhere', () => {
    for (const fov of [20, 48, 90]) {
      const aspect = COMPARISON_FRAME.width / COMPARISON_FRAME.height
      const perspective = cameraMatrices(projectionCamera('perspective', fov), aspect)
      const orthographic = cameraMatrices(projectionCamera('orthographic', fov), aspect)
      const ndc = (camera: typeof perspective, point: Vec3) => {
        const [x, y, , w] = transformPoint(camera.viewProjection, point)
        return [x / w, y / w]
      }
      for (const cube of REFERENCE_CUBES) {
        const a = ndc(perspective, cube.center)
        const b = ndc(orthographic, cube.center)
        if (cube.depth === PROJECTION_REFERENCE_DEPTH) close(a, b, 5)
        else expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.01)
      }
    }
  })

  it('shrinks the perspective edge with distance while the orthographic edge stays invariant', () => {
    const base = defaultCameraState('projections')
    for (const vertex of VERTICES) {
      const perspective = [4.5, 5, 6.5, 8.5].map(dist => compareProjection({ ...base, vertex, dist }, 'perspective').edge!)
      const orthographic = [4.5, 5, 6.5, 8.5].map(dist => compareProjection({ ...base, vertex, dist }, 'orthographic').edge!)
      for (let index = 1; index < perspective.length; index++) expect(perspective[index]).toBeLessThan(perspective[index - 1])
      orthographic.forEach(edge => expect(edge).toBeCloseTo(orthographic[0], 3))
      expect(edgePartner(vertex)).toBe(vertex ^ 1)
    }
  })
})

describe('Object vs Camera', () => {
  it('renders identical frames and identical view coordinates for +Δz cube and -Δz camera', () => {
    for (const projection of ['perspective', 'orthographic'] as const) {
      for (const dz of [0, 0.35, 1.5, 2.5]) {
        const state: CameraState = { ...defaultCameraState('relative'), projection, dz, rotation: { rx: 18, ry: -41, rz: 9 } }
        const comparison = compareRelative(state, 0x152635)
        expect(comparison.difference).toEqual({ maxDelta: 0, differingPixels: 0 })
        expect(comparison.cameraView).toEqual(comparison.cubeView)
        expect(comparison.viewDelta).toBe(0)
      }
    }
  })

  it('moves different world-space objects for the two actions', () => {
    const state: CameraState = { ...defaultCameraState('relative'), dz: 1.5 }
    const cube = relativeSetup(state, 'cube')
    const camera = relativeSetup(state, 'camera')
    expect(cube.camera.eye).toEqual([0, 0, 6])
    expect(cube.model[14]).toBeCloseTo(1.5, 6)
    expect(camera.camera.eye).toEqual([0, 0, 4.5])
    expect(camera.model[14]).toBe(0)
  })
})
