import { describe, expect, it } from 'vitest'
import { cameraMatrices, composeSRT, multiply, rotationXYZ } from '../math/mat4'
import type { CameraSpec, Mat4, Pose, Vec3 } from '../types'
import { DEFAULT_FACE_RGB } from './geometry'
import {
  CubeProjector, LOUPE_RADIUS, LOUPE_SIZE, PIPELINE_CAMERA, PIPELINE_STAGES, classifyFaces, copyLoupe,
  frameDifference, inspectOwnership, projectOntoPlane, relativeMotion, traceVertex,
} from './pipeline'
import { DEFAULT_POSE, REFERENCE_VIEWPORT } from './frame'
import { Framebuffer, packColor, rasterizeTriangle } from './rasterizer'

const camera = cameraMatrices(PIPELINE_CAMERA, REFERENCE_VIEWPORT.width / REFERENCE_VIEWPORT.height)
const rad = (degrees: number) => (degrees * Math.PI) / 180

/** Independent textbook evaluation of `R = Rz · Ry · Rx` applied to a point. */
function rotate([x, y, z]: Vec3, rx: number, ry: number, rz: number): Vec3 {
  const [y1, z1] = [y * Math.cos(rad(rx)) - z * Math.sin(rad(rx)), y * Math.sin(rad(rx)) + z * Math.cos(rad(rx))]
  const [x2, z2] = [x * Math.cos(rad(ry)) + z1 * Math.sin(rad(ry)), -x * Math.sin(rad(ry)) + z1 * Math.cos(rad(ry))]
  return [x2 * Math.cos(rad(rz)) - y1 * Math.sin(rad(rz)), x2 * Math.sin(rad(rz)) + y1 * Math.cos(rad(rz)), z2]
}

function render(model: Mat4, spec: CameraSpec): Framebuffer {
  const matrices = cameraMatrices(spec, 4 / 3)
  const target = new Framebuffer(REFERENCE_VIEWPORT.width, REFERENCE_VIEWPORT.height)
  target.clear(packColor(0x152635))
  const projector = new CubeProjector()
  projector.transform(multiply(matrices.view, model), matrices.projection, spec.projection === 'orthographic')
  const count = projector.project(REFERENCE_VIEWPORT, 'back')
  const s = projector.screen
  for (let index = 0; index < count; index++) {
    const o = index * 9
    const triangle = projector.triangleOf[index]
    rasterizeTriangle(target, s[o], s[o + 1], s[o + 2], s[o + 3], s[o + 4], s[o + 5], s[o + 6], s[o + 7], s[o + 8],
      packColor(DEFAULT_FACE_RGB[triangle >> 1]), triangle, true)
  }
  return target
}

describe('eight-stage vertex-to-pixel trace', () => {
  it('names the stages from Local Space to Triangle & Pixel Ownership', () => {
    expect(PIPELINE_STAGES.map(stage => stage.title)).toEqual([
      'Local Space', 'World Space', 'View Space', 'Clip Space', 'Clipping Test', 'Divide by w (NDC)', 'Screen Space', 'Triangle & Pixel Ownership',
    ])
  })

  it('reports exact coordinates for the default visible V6', () => {
    const trace = traceVertex(6, composeSRT(DEFAULT_POSE), camera)
    const world = rotate([1, 1, 1], 22, -32, 8)
    const view: Vec3 = [world[0], world[1], world[2] - 6]
    const f = 1 / Math.tan(rad(22.5))
    const clip = [(f / (4 / 3)) * view[0], f * view[1], (-21 / 19) * view[2] - 40 / 19, -view[2]]
    const ndc = clip.slice(0, 3).map(value => value / clip[3])

    expect(trace.local).toEqual([1, 1, 1])
    trace.world.forEach((value, index) => expect(value).toBeCloseTo(world[index], 6))
    trace.view.forEach((value, index) => expect(value).toBeCloseTo(view[index], 6))
    expect(trace.depth).toBeCloseTo(4.3661, 4)
    trace.clip.forEach((value, index) => expect(value).toBeCloseTo(clip[index], 5))
    expect(trace.inside).toBe(true)
    expect(trace.tests.every(test => test.pass)).toBe(true)
    trace.ndc!.forEach((value, index) => expect(value).toBeCloseTo(ndc[index], 6))
    expect(trace.screen!.x).toBeCloseTo((ndc[0] + 1) * 200, 4)
    expect(trace.screen!.y).toBeCloseTo((1 - ndc[1]) * 150, 4)
    expect(trace.screen!.z).toBeCloseTo((ndc[2] + 1) / 2, 6)
    expect(trace.pixel).toEqual({ px: 206, py: 102 })
  })

  it('flags the exact failing plane for an out-of-frustum vertex', () => {
    const shifted = traceVertex(6, composeSRT({ ...DEFAULT_POSE, tx: 4.2 }), camera)
    expect(shifted.failing).toEqual(['Right'])
    expect(shifted.tests.find(test => test.plane === 'Right')!.margin).toBeLessThan(0)
    expect(shifted.ndc![0]).toBeGreaterThan(1)
    expect(shifted.screen).toBeNull()
    expect(shifted.pixel).toBeNull()

    const behind = traceVertex(6, composeSRT({ ...DEFAULT_POSE, tz: 7 }), camera)
    expect(behind.clip[3]).toBeLessThan(0)
    expect(behind.failing).toContain('Near')
    expect(behind.ndc).toBeNull()
  })
})

describe('back-face classification', () => {
  it('keeps Front, Right and Top at the default pose', () => {
    const faces = classifyFaces(composeSRT(DEFAULT_POSE), camera)
    expect(faces.filter(face => face.front).map(face => face.face.id)).toEqual(['front', 'right', 'top'])
    expect(faces.filter(face => !face.front).map(face => face.face.id)).toEqual(['left', 'back', 'bottom'])
  })

  it.each(['perspective', 'orthographic'] as const)('agrees with the 2D signed screen area (%s)', projection => {
    const matrices = cameraMatrices({ ...PIPELINE_CAMERA, projection }, 4 / 3)
    let seed = 3
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    let compared = 0
    for (let sample = 0; sample < 60; sample++) {
      const pose: Pose = {
        rx: random() * 360 - 180, ry: random() * 360 - 180, rz: random() * 360 - 180, sx: 1, sy: 1, sz: 1,
        tx: random() * 3 - 1.5, ty: random() * 2 - 1, tz: random() * 2 - 1,
      }
      for (const face of classifyFaces(composeSRT(pose), matrices)) {
        if (face.screenArea2 === null || Math.abs(face.screenArea2) < 1 || Math.abs(face.dot) < 1e-3) continue
        expect(face.front).toBe(face.screenArea2 < 0)
        compared++
      }
    }
    expect(compared).toBeGreaterThan(300)
  })

  it('uses the exact eye vector instead of a constant view direction in perspective', () => {
    const model = composeSRT({ ...DEFAULT_POSE, rx: 0, ry: 0, rz: 0, tx: 3.2 })
    const left = classifyFaces(model, camera).find(face => face.face.id === 'left')!
    expect(left.normalWorld[2]).toBeCloseTo(0, 6)
    expect(left.front).toBe(true)
    const orthographic = classifyFaces(model, cameraMatrices({ ...PIPELINE_CAMERA, projection: 'orthographic' }, 4 / 3))
    expect(orthographic.find(face => face.face.id === 'left')!.front).toBe(false)
  })
})

describe('Step 7 triangle and pixel ownership', () => {
  const model = composeSRT(DEFAULT_POSE)

  it('selects Front triangle T0 for V6 and proves the Z-buffer win at an interior pixel', () => {
    const report = inspectOwnership(6, model, camera)
    expect(report.status).toBe('owned')
    expect(report.triangle!.index).toBe(0)
    expect(report.triangle!.vertices).toContain(6)
    expect(report.face!.front).toBe(true)
    expect(report.sample!.covered).toBe(true)
    expect(report.sample!.frontFacing).toBe(true)
    expect(report.sample!.edges.every(value => value >= 0)).toBe(true)
    expect(report.ownsPixel).toBe(true)
    expect(report.competitors.length).toBeGreaterThan(0)
    for (const competitor of report.competitors) expect(competitor.z).toBeGreaterThan(report.sample!.z)

    const rendered = render(model, PIPELINE_CAMERA)
    const { px, py } = report.pixel!
    expect(rendered.owner[py * REFERENCE_VIEWPORT.width + px]).toBe(0)
  })

  it('honors a requested pixel and reports when the triangle does not own it', () => {
    const report = inspectOwnership(6, model, camera, REFERENCE_VIEWPORT, { px: 5, py: 5 })
    expect(report.pixel).toEqual({ px: 5, py: 5 })
    expect(report.ownsPixel).toBe(false)
    expect(report.probe!.winner).toBe(-1)
  })

  it('explains the hidden back corner and suggests V6', () => {
    const report = inspectOwnership(0, model, camera)
    expect(report.status).toBe('hidden-corner')
    expect(report.suggestedVertex).toBe(6)
  })

  it('reports a clipped vertex instead of a pixel', () => {
    const report = inspectOwnership(6, composeSRT({ ...DEFAULT_POSE, tx: 4.2 }), camera)
    expect(report.status).toBe('clipped')
    expect(report.pixel).toBeNull()
  })

  it('reports clipping before a hidden corner when both apply', () => {
    const shifted = composeSRT({ ...DEFAULT_POSE, tx: 5 })
    expect(traceVertex(1, shifted, camera).inside).toBe(false)
    const incident = classifyFaces(shifted, camera).filter(({ face }) => face.quad.includes(1))
    expect(incident.map(({ front }) => front)).toEqual([false, false, false])
    expect(inspectOwnership(1, shifted, camera)).toMatchObject({
      status: 'clipped', triangle: null, face: null, suggestedVertex: null, pixel: null, ownsPixel: false,
    })
  })

  it('copies the real 11 × 11 framebuffer window around the inspected pixel into the loupe', () => {
    const rendered = render(model, PIPELINE_CAMERA)
    const { px, py } = inspectOwnership(6, model, camera).pixel!
    const loupe = new Uint32Array(LOUPE_SIZE * LOUPE_SIZE)
    copyLoupe(rendered.color, rendered.width, rendered.height, px, py, loupe, 7)
    expect(loupe[LOUPE_RADIUS * LOUPE_SIZE + LOUPE_RADIUS]).toBe(rendered.color[rendered.index(px, py)])
    expect(loupe[0]).toBe(rendered.color[rendered.index(px - LOUPE_RADIUS, py - LOUPE_RADIUS)])
    expect(loupe[LOUPE_SIZE * LOUPE_SIZE - 1]).toBe(rendered.color[rendered.index(px + LOUPE_RADIUS, py + LOUPE_RADIUS)])

    copyLoupe(rendered.color, rendered.width, rendered.height, 0, 299, loupe, 7)
    expect(loupe[0]).toBe(7)
    expect(loupe[LOUPE_RADIUS * LOUPE_SIZE + LOUPE_RADIUS]).toBe(rendered.color[rendered.index(0, 299)])
    expect(loupe[(LOUPE_RADIUS + 1) * LOUPE_SIZE + LOUPE_RADIUS]).toBe(7)
  })
})

describe('camera inspector and relative motion', () => {
  it('projects onto the plane with converging or parallel rays', () => {
    expect(projectOntoPlane([1, 2, -4], 2, false)).toEqual([0.5, 1, -2])
    expect(projectOntoPlane([1, 2, -4], 2, true)).toEqual([1, 2, -2])
  })

  it.each([0, 0.1, 1.3, 1.5, 2.5])('renders identical frames for +Δz cube and -Δz camera (Δz = %s)', dz => {
    const rotation = rotationXYZ(22, -32, 8)
    const cube = relativeMotion(rotation, dz, PIPELINE_CAMERA, 'cube')
    const moved = relativeMotion(rotation, dz, PIPELINE_CAMERA, 'camera')
    const viewOf = (setup: typeof cube) => Array.from(multiply(cameraMatrices(setup.camera, 4 / 3).view, setup.model))
    expect(viewOf(cube)).toEqual(viewOf(moved))
    expect(frameDifference(render(cube.model, cube.camera).color, render(moved.model, moved.camera).color)).toEqual({ maxDelta: 0, differingPixels: 0 })
  })

  it('detects real frame differences', () => {
    const rotation = rotationXYZ(22, -32, 8)
    const still = relativeMotion(rotation, 0, PIPELINE_CAMERA, 'cube')
    const shifted = relativeMotion(rotation, 1.5, PIPELINE_CAMERA, 'cube')
    const difference = frameDifference(render(still.model, still.camera).color, render(shifted.model, shifted.camera).color)
    expect(difference.maxDelta).toBeGreaterThan(0)
    expect(difference.differingPixels).toBeGreaterThan(100)
  })
})
