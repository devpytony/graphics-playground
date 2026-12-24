import { cameraMatrices, multiply, orbitEye, rotationXYZ, scaling, transformPoint, translation } from '../math/mat4'
import { add, degToRad, scale } from '../math/vec'
import { PROJECTION_REFERENCE_DEPTH } from '../presets'
import type {
  CameraMatrices, CameraSpec, CameraState, Mat4, ObserverPreset, Projection, Rotation, Size, Vec3, VertexIndex,
} from '../types'
import { CUBE_VERTICES, DEFAULT_FACE_RGB } from './geometry'
import {
  CubeProjector, RELATIVE_EYE_Z, type FrameDifference, type VertexTrace, cameraBasis, frameDifference,
  projectOntoPlane, relativeMotion, traceVertex, viewToWorld,
} from './pipeline'
import { REFERENCE_VIEWPORT } from './frame'
import { Framebuffer, packColor, rasterizeTriangle } from './rasterizer'

/** Square Camera View frame of `Camera Inspector`, so screen readouts in `px` never depend on the page layout. */
export const CAMERA_VIEW_FRAME: Size = { width: 400, height: 400 }
/** Frame shared by both `Perspective vs Ortho` viewports and both `Object vs Camera` renders. */
export const COMPARISON_FRAME: Size = REFERENCE_VIEWPORT
/** Distance `d` of the projection plane in front of the inspected camera; always nearer than the cube (`dist - √3 > d`). */
export const PROJECTION_PLANE_DISTANCE = 1.4
export const CUBE_RADIUS = Math.sqrt(3)
const CAMERA_NEAR = 0.5

export function cubeRotation(rotation: Rotation): Mat4 {
  return rotationXYZ(rotation.rx, rotation.ry, rotation.rz)
}

/* ---------------------------------------------------------------- Camera Inspector */

/** The inspected camera sits on `+Z` at `dist` and looks at the cube in the world origin. */
export function inspectorCamera(state: Pick<CameraState, 'projection' | 'fov' | 'ortho' | 'dist'>): CameraSpec {
  return {
    eye: [0, 0, state.dist],
    target: [0, 0, 0],
    up: [0, 1, 0],
    projection: state.projection,
    fovY: state.fov,
    orthoHalfHeight: state.ortho,
    near: CAMERA_NEAR,
    far: state.dist + 4,
  }
}

export function inspectorMatrices(state: CameraState): CameraMatrices {
  return cameraMatrices(inspectorCamera(state), CAMERA_VIEW_FRAME.width / CAMERA_VIEW_FRAME.height)
}

/** Half extents of a camera's view slice at depth `depth` (the projection plane rectangle at `d`). */
export function sliceHalfExtents(spec: CameraSpec, aspect: number, depth: number): { width: number; height: number } {
  const height = spec.projection === 'perspective' ? depth * Math.tan(degToRad(spec.fovY / 2)) : spec.orthoHalfHeight
  return { width: height * aspect, height }
}

export interface VertexProjection {
  /** World, view, clip, NDC, and screen coordinates (screen in the camera frame passed to `projectVertex`). */
  trace: VertexTrace
  /** `P′` in projection plane coordinates `(x′, y′)` at `z_view = -d`. */
  plane: [number, number]
  planeWorld: Vec3
  /** Where the drawn projection ray starts: the eye (perspective) or the vertex foot on the eye plane (orthographic). */
  rayOrigin: Vec3
}

/**
 * One vertex through `V` and `P`, plus its projection ray: perspective rays run through the eye, orthographic rays stay
 * parallel to the view axis, and both cross the projection plane in `P′`.
 */
export function projectVertex(vertex: VertexIndex, model: Mat4, camera: CameraMatrices, frame: Size = CAMERA_VIEW_FRAME): VertexProjection {
  const trace = traceVertex(vertex, model, camera, frame)
  const orthographic = camera.spec.projection === 'orthographic'
  const onPlane = projectOntoPlane(trace.view, PROJECTION_PLANE_DISTANCE, orthographic)
  const basis = cameraBasis(camera.spec)
  return {
    trace,
    plane: [onPlane[0], onPlane[1]],
    planeWorld: viewToWorld(basis, onPlane),
    rayOrigin: orthographic ? viewToWorld(basis, [trace.view[0], trace.view[1], 0]) : camera.spec.eye,
  }
}

/* ---------------------------------------------------------------- Observer camera */

export interface ObserverOrbit {
  yaw: number
  pitch: number
}

/** `3/4 View`, `Side YZ` (looking down `-X`), and `Top XZ` (looking down `-Y`); the inspected camera stays on the left. */
export const OBSERVER_ORBITS: Record<ObserverPreset, ObserverOrbit> = {
  iso: { yaw: 58, pitch: 26 },
  side: { yaw: 90, pitch: 0 },
  top: { yaw: 90, pitch: 89 },
}
export const OBSERVER_LABELS: Record<ObserverPreset, string> = { iso: '3/4 View', side: 'Side YZ', top: 'Top XZ' }
export const OBSERVER_PITCH_LIMIT = 89
export const OBSERVER_FOV = 40

export interface ObserverFocus {
  center: Vec3
  radius: number
}

/**
 * Corners of the drawn view volume: a pyramid from the eye (perspective) or a box from the eye plane (orthographic) to the
 * slice through the cube center at view depth `dist`.
 */
export function inspectorVolume(state: CameraState): { near: Vec3[]; far: Vec3[] } {
  const spec = inspectorCamera(state)
  const aspect = CAMERA_VIEW_FRAME.width / CAMERA_VIEW_FRAME.height
  const far = sliceCorners(spec, aspect, state.dist)
  const near = spec.projection === 'perspective' ? far.map(() => spec.eye) : sliceCorners(spec, aspect, 0)
  return { near, far }
}

/** Corners (`bottom-left, bottom-right, top-right, top-left`) of the inspected camera's slice at view depth `depth`. */
export function sliceCorners(spec: CameraSpec, aspect: number, depth: number): Vec3[] {
  const { width, height } = sliceHalfExtents(spec, aspect, depth)
  const [ex, ey, ez] = spec.eye
  return [[-width, -height], [width, -height], [width, height], [-width, height]].map(([x, y]): Vec3 => [ex + x, ey + y, ez - depth])
}

/** Bounding sphere of the inspected camera, its view volume, its projection plane, and the cube, so every orbit keeps them in frame. */
export function inspectorFocus(state: CameraState): ObserverFocus {
  const spec = inspectorCamera(state)
  const center: Vec3 = [0, 0, (state.dist - CUBE_RADIUS) / 2]
  const volume = inspectorVolume(state)
  const corners = [...volume.near, ...volume.far, ...sliceCorners(spec, CAMERA_VIEW_FRAME.width / CAMERA_VIEW_FRAME.height, PROJECTION_PLANE_DISTANCE)]
  const reach = (point: Vec3) => Math.hypot(point[0] - center[0], point[1] - center[1], point[2] - center[2])
  const radius = Math.max(reach(spec.eye), Math.abs(center[2]) + CUBE_RADIUS, ...corners.map(reach))
  return { center, radius: radius + 0.35 }
}

/** `Object vs Camera` keeps one framing for every `Δz`: original eye, moved eye, original cube, and moved cube. */
export const RELATIVE_FOCUS: ObserverFocus = (() => {
  const near = -CUBE_RADIUS
  const far = RELATIVE_EYE_Z
  return { center: [0, 0, (near + far) / 2], radius: (far - near) / 2 + 0.45 }
})()

/**
 * Perspective observer orbiting the focus sphere, pulled back until the sphere fits both the width and the height.
 * `topInset` reserves that fraction of the height for an overlaid title: the sphere is fitted and centered below it by
 * sliding the camera up its own image plane, which keeps the view direction unchanged.
 */
export function observerCamera(orbit: ObserverOrbit, focus: ObserverFocus, aspect: number, topInset = 0): CameraSpec {
  const slope = Math.tan(degToRad(OBSERVER_FOV / 2))
  const vertical = Math.atan(slope * (1 - topInset))
  const horizontal = Math.atan(slope * Math.max(0.1, aspect))
  const distance = focus.radius / Math.sin(Math.min(vertical, horizontal))
  const pitch = Math.max(-OBSERVER_PITCH_LIMIT, Math.min(OBSERVER_PITCH_LIMIT, orbit.pitch))
  const centered = orbitEye(focus.center, distance, orbit.yaw, pitch)
  const lift = scale(orbitEye([0, 0, 0], 1, orbit.yaw, pitch + 90), distance * slope * topInset)
  return {
    eye: add(centered, lift),
    target: add(focus.center, lift),
    up: [0, 1, 0],
    projection: 'perspective',
    fovY: OBSERVER_FOV,
    orthoHalfHeight: 1,
    near: Math.max(0.05, distance - focus.radius * 1.5),
    far: distance + focus.radius * 4,
  }
}

/* ---------------------------------------------------------------- Perspective vs Orthographic */

/** Downward tilt of both calibrated cameras, so the ground grid stays visible in the orthographic view as well. */
export const PROJECTION_PITCH = 12
export const PROJECTION_EYE: Vec3 = [0, 1.4, 4]
export const PROJECTION_CUBE_SCALE = 0.5
export const PROJECTION_GROUND_Y = -1
export const REFERENCE_ROW_X = 1.6
/** View depths of the reference cube centers; the calibrated `z_ref` row is the one at `PROJECTION_REFERENCE_DEPTH`. */
export const REFERENCE_DEPTHS: readonly number[] = [PROJECTION_REFERENCE_DEPTH, 6.5, 8, 9.5, 11, 12.5]

export const PROJECTION_FORWARD: Vec3 = [0, -Math.sin(degToRad(PROJECTION_PITCH)), -Math.cos(degToRad(PROJECTION_PITCH))]

/**
 * Both viewports share the eye, view direction, and aspect. The orthographic half-height `tan(fovY / 2) · |z_ref|` equals
 * the perspective view slice at `z_ref`, so points at that depth land on identical pixels.
 */
export function projectionCamera(projection: Projection, fov: number): CameraSpec {
  return {
    eye: PROJECTION_EYE,
    target: add(PROJECTION_EYE, PROJECTION_FORWARD),
    up: [0, 1, 0],
    projection,
    fovY: fov,
    orthoHalfHeight: Math.tan(degToRad(fov / 2)) * PROJECTION_REFERENCE_DEPTH,
    near: CAMERA_NEAR,
    far: 30,
  }
}

/** The movable test cube slides along the view axis: its center is `eye + forward · dist`. */
export function testCubeCenter(dist: number): Vec3 {
  return add(PROJECTION_EYE, scale(PROJECTION_FORWARD, dist))
}

export function testCubeModel(dist: number, rotation: Rotation): Mat4 {
  const [x, y, z] = testCubeCenter(dist)
  const s = PROJECTION_CUBE_SCALE
  return multiply(multiply(translation(x, y, z), cubeRotation(rotation)), scaling(s, s, s))
}

export interface ReferenceCube {
  depth: number
  side: -1 | 1
  center: Vec3
  model: Mat4
}

/** World `z` of a point at height `y` on the `x = 0` plane whose view depth along the tilted axis is `depth`. */
export function worldZAtDepth(depth: number, y: number): number {
  const [, fy, fz] = PROJECTION_FORWARD
  return PROJECTION_EYE[2] + (depth - (y - PROJECTION_EYE[1]) * fy) / fz
}

/** Two rows of identical cubes resting on the ground grid on both sides of the view axis, receding along `-Z`. */
export const REFERENCE_CUBES: readonly ReferenceCube[] = REFERENCE_DEPTHS.flatMap(depth => ([-1, 1] as const).map(side => {
  const y = PROJECTION_GROUND_Y + PROJECTION_CUBE_SCALE
  const center: Vec3 = [side * REFERENCE_ROW_X, y, worldZAtDepth(depth, y)]
  const s = PROJECTION_CUBE_SCALE
  return { depth, side, center, model: multiply(translation(center[0], center[1], center[2]), scaling(s, s, s)) }
}))

const GROUND_NEAR_Z = worldZAtDepth(2, PROJECTION_GROUND_Y)
const GROUND_FAR_Z = worldZAtDepth(16, PROJECTION_GROUND_Y)
const GROUND_STEP = 0.8

/** Ground grid of the projection comparison: lines along `-Z` converge only in `Perspective`. */
export const GROUND_LINES: readonly (readonly Vec3[])[] = [
  ...Array.from({ length: 11 }, (_, index): Vec3[] => {
    const x = (index - 5) * GROUND_STEP
    return [[x, PROJECTION_GROUND_Y, GROUND_NEAR_Z], [x, PROJECTION_GROUND_Y, GROUND_FAR_Z]]
  }),
  ...Array.from({ length: Math.floor((GROUND_NEAR_Z - GROUND_FAR_Z) / GROUND_STEP) + 1 }, (_, index): Vec3[] => {
    const z = GROUND_NEAR_Z - index * GROUND_STEP
    return [[-5 * GROUND_STEP, PROJECTION_GROUND_Y, z], [5 * GROUND_STEP, PROJECTION_GROUND_Y, z]]
  }),
]

/** `x`-neighbor of a vertex (`V0–V1`, `V2–V3`, `V4–V5`, `V6–V7`), the edge measured in the projection comparison. */
export function edgePartner(vertex: VertexIndex): VertexIndex {
  return (vertex ^ 1) as VertexIndex
}

export interface ProjectedVertex {
  screen: { x: number; y: number } | null
  /** Projected length of the edge `Vk – edgePartner(Vk)` in frame pixels. */
  edge: number | null
}

export function compareProjection(state: CameraState, projection: Projection, frame: Size = COMPARISON_FRAME): ProjectedVertex {
  const model = testCubeModel(state.dist, state.rotation)
  const camera = cameraMatrices(projectionCamera(projection, state.fov), frame.width / frame.height)
  const a = traceVertex(state.vertex, model, camera, frame).screen
  const b = traceVertex(edgePartner(state.vertex), model, camera, frame).screen
  return {
    screen: a && { x: a.x, y: a.y },
    edge: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null,
  }
}

/* ---------------------------------------------------------------- Object vs Camera */

export function relativeBaseCamera(state: Pick<CameraState, 'projection' | 'fov' | 'ortho'>): CameraSpec {
  return {
    eye: [0, 0, RELATIVE_EYE_Z],
    target: [0, 0, 0],
    up: [0, 1, 0],
    projection: state.projection,
    fovY: state.fov,
    orthoHalfHeight: state.ortho,
    near: CAMERA_NEAR,
    far: 20,
  }
}

export function relativeSetup(state: CameraState, action: 'cube' | 'camera') {
  return relativeMotion(cubeRotation(state.rotation), state.dz, relativeBaseCamera(state), action)
}

/** Renders one landmark-free cube frame with the shared `p_clip = P · (V · M) · p` software path. */
export function renderCubeFrame(model: Mat4, spec: CameraSpec, frame: Size, background: number, target?: Framebuffer): Framebuffer {
  const buffer = target ?? new Framebuffer(frame.width, frame.height)
  buffer.resize(frame.width, frame.height)
  buffer.clear(packColor(background))
  const camera = cameraMatrices(spec, frame.width / frame.height)
  const projector = new CubeProjector()
  if (!projector.transform(multiply(camera.view, model), camera.projection, spec.projection === 'orthographic')) return buffer
  const count = projector.project(frame, 'back')
  const s = projector.screen
  for (let index = 0; index < count; index++) {
    const o = index * 9
    const triangle = projector.triangleOf[index]
    rasterizeTriangle(buffer, s[o], s[o + 1], s[o + 2], s[o + 3], s[o + 4], s[o + 5], s[o + 6], s[o + 7], s[o + 8],
      packColor(DEFAULT_FACE_RGB[triangle >> 1]), triangle, true)
  }
  return buffer
}

export interface RelativeComparison {
  difference: FrameDifference
  /** `p_view = V · M · p_local` of all eight vertices for `Move Cube (+Δz)` and `Move Camera (-Δz)`. */
  cubeView: Vec3[]
  cameraView: Vec3[]
  /** Largest coordinate difference between both `p_view` sets. */
  viewDelta: number
}

function viewCoordinates(model: Mat4, spec: CameraSpec): Vec3[] {
  const modelView = multiply(cameraMatrices(spec, 1).view, model)
  return CUBE_VERTICES.map(vertex => {
    const [x, y, z] = transformPoint(modelView, vertex)
    return [x, y, z]
  })
}

/** Renders both relative-motion setups into real framebuffers and compares them channel by channel. */
export function compareRelative(state: CameraState, background: number, frame: Size = COMPARISON_FRAME): RelativeComparison {
  const cube = relativeSetup(state, 'cube')
  const moved = relativeSetup(state, 'camera')
  const difference = frameDifference(
    renderCubeFrame(cube.model, cube.camera, frame, background).color,
    renderCubeFrame(moved.model, moved.camera, frame, background).color,
  )
  const cubeView = viewCoordinates(cube.model, cube.camera)
  const cameraView = viewCoordinates(moved.model, moved.camera)
  let viewDelta = 0
  cubeView.forEach((point, index) => point.forEach((value, axis) => {
    viewDelta = Math.max(viewDelta, Math.abs(value - cameraView[index][axis]))
  }))
  return { difference, cubeView, cameraView, viewDelta }
}
