import { describe, expect, it } from 'vitest'
import type { Pose, Rotation } from './types'
import { cameraMatrices, composeSRT, rotationY, transformPoint } from './math/mat4'
import { CUBE_VERTICES } from './engine/geometry'
import { CubeBatch } from './engine/renderer'
import { classifyFaces, inspectOwnership, PIPELINE_CAMERA, traceVertex } from './engine/pipeline'
import { DEFAULT_POSE, REFERENCE_VIEWPORT } from './engine/frame'
import { buildComposition, compositionCamera } from './scenes/compositions'
import { vertexTransforms } from './scenes/parallelSim'
import {
  CURATED_SCENE_TIME, DEFAULT_CAMERA, DEFAULT_PIPELINE, DEFAULT_SCENES, DEFAULT_TRANSFORMS, DEFAULT_VISIBILITY,
  MATRIX_ALIASES, PROJECTION_REFERENCE_DEPTH, cameraIssues, cameraPresets, defaultScenesState, pipelineIssues, pipelinePose,
  pipelinePresets, scenesIssues, scenesPresets, transformsIssues, transformsPresets, visibilityIssues,
  visibilityPresets, withinLimit,
} from './presets'
import { compositionSettings, galleryThreeDShowcases, homeThreeDShowcases } from './showcase'

const routes = {
  transforms: '/3d/transforms',
  camera: '/3d/camera',
  visibility: '/3d/visibility',
  pipeline: '/3d/pipeline',
  scenes: '/3d/scenes',
} as const

const groups = [
  { route: routes.transforms, presets: transformsPresets, issues: transformsIssues },
  { route: routes.camera, presets: cameraPresets, issues: cameraIssues },
  { route: routes.visibility, presets: visibilityPresets, issues: visibilityIssues },
  { route: routes.pipeline, presets: pipelinePresets, issues: pipelineIssues },
  { route: routes.scenes, presets: scenesPresets, issues: scenesIssues },
] as const

function pose(rotation: Rotation): Pose {
  return { ...rotation, sx: 1, sy: 1, sz: 1, tx: 0, ty: 0, tz: 0 }
}

const pipelineCamera = cameraMatrices(PIPELINE_CAMERA, REFERENCE_VIEWPORT.width / REFERENCE_VIEWPORT.height)

describe('curated 3D presets', () => {
  it('defines uniquely identified, valid presets with canonical links on every workbench', () => {
    const ids = groups.flatMap(({ presets }) => presets.map(({ id }) => id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const { route, presets, issues } of groups) {
      expect(presets.length).toBeGreaterThanOrEqual(4)
      for (const preset of presets) {
        expect((issues as (state: typeof preset.state) => string[])(preset.state), preset.id).toEqual([])
        expect(preset.href === route || preset.href.startsWith(`${route}?`), preset.href).toBe(true)
        expect(preset.href.length).toBeLessThanOrEqual(1800)
      }
    }
    expect(transformsPresets.map(({ name }) => name)).toEqual([
      'University Assignment', 'Single-Axis Orbit Trace', 'Order Matters: R·T vs T·R', 'Triangle Topology', 'Full SRT Matrix',
    ])
    expect(cameraPresets[0].name).toBe('Camera Inspector (Perspective)')
    expect(visibilityPresets.map(({ name }) => name)).toEqual([
      'Back-face Culling', 'Shared Diagonal Split', 'Intersecting Cubes', 'Overlap Error (Z-Buffer Off)',
    ])
    expect(pipelinePresets.slice(0, 2).map(({ name }) => name)).toEqual(['Visible V6', 'Clipped Right'])
    expect(scenesPresets.map(({ name }) => name)).toEqual([
      'Cube Wave (Radial)', 'Interference Wave', 'Infinite Tunnel', 'Double Helix', 'Exploded Cube',
    ])
  })

  it('opens every workbench in its documented default preset', () => {
    expect(transformsPresets[0]).toMatchObject({ href: routes.transforms, state: DEFAULT_TRANSFORMS })
    expect(DEFAULT_TRANSFORMS).toMatchObject({
      mode: 'single', pose: { rx: 22, ry: -32, rz: 8, sx: 1, sy: 1, sz: 1, tx: 0, ty: 0, tz: 0 },
      render: 'solid', diagonals: false, axes: false, ghost: false, trail: false, vertex: null, t: null,
    })
    expect(cameraPresets[0]).toMatchObject({ href: routes.camera, state: DEFAULT_CAMERA })
    expect(DEFAULT_CAMERA).toMatchObject({ mode: 'inspector', projection: 'perspective', dist: 4.8, fov: 48, vertex: 6 })
    expect(DEFAULT_CAMERA.rotation.ry).toBe(-28)
    expect(visibilityPresets[0]).toMatchObject({ href: routes.visibility, state: DEFAULT_VISIBILITY })
    expect(DEFAULT_VISIBILITY).toMatchObject({ mode: 'culling', cull: true, zbuffer: true, normals: true, rotation: { rx: 24, ry: -35, rz: 0 } })
    expect(DEFAULT_PIPELINE).toMatchObject({ mode: 'pipeline', vertex: 6, step: 0, rotation: { rx: 22, ry: -32, rz: 8 } })
    expect(DEFAULT_SCENES).toMatchObject({ scene: 'wave', grid: null, camera: 'orbit', render: 'solid', t: null })
  })

  it('lists the design-matrix spellings of each preset link', () => {
    const ids = new Set(groups.flatMap(({ presets }) => presets.map(({ id }) => id)))
    for (const alias of MATRIX_ALIASES) {
      expect(ids.has(alias.presetId), alias.presetId).toBe(true)
      const preset = groups.flatMap(({ presets }) => presets as readonly { id: string; href: string }[]).find(({ id }) => id === alias.presetId)!
      expect(alias.href.split('?')[0]).toBe(preset.href.split('?')[0])
    }
  })

  it('rejects out-of-range values and settings that do not apply to the mode', () => {
    expect(transformsIssues({ ...DEFAULT_TRANSFORMS, t: 1.5 })).toEqual(['t'])
    expect(transformsIssues({ ...DEFAULT_TRANSFORMS, mode: 'order', t: 1.5 })).toEqual([])
    expect(transformsIssues({ ...DEFAULT_TRANSFORMS, pose: { ...DEFAULT_POSE, rx: 22.5, sx: 3 } })).toEqual(['rotation', 'scale'])
    expect(cameraIssues({ ...DEFAULT_CAMERA, mode: 'projections', dist: 4 })).toEqual(['dist'])
    expect(cameraIssues({ ...DEFAULT_CAMERA, dist: 4 })).toEqual([])
    expect(visibilityIssues({ ...DEFAULT_VISIBILITY, pixel: { x: 1, y: 1 } })).toEqual(['pixel'])
    expect(visibilityIssues({ ...DEFAULT_VISIBILITY, mode: 'triangle', grid: 20, step: 399 })).toEqual([])
    expect(visibilityIssues({ ...DEFAULT_VISIBILITY, mode: 'triangle', grid: 20, step: 400 })).toEqual(['step'])
    expect(pipelineIssues({ ...DEFAULT_PIPELINE, step: 8 })).toEqual(['step'])
    expect(pipelineIssues({ ...DEFAULT_PIPELINE, step: null })).toEqual(['step'])
    expect(pipelineIssues({ ...DEFAULT_PIPELINE, scale: { sx: 1, sy: 2.5, sz: 1 } })).toEqual(['scale'])
    expect(pipelineIssues({ ...DEFAULT_PIPELINE, mode: 'parallel', exec: 'seq', cubes: 256, step: 2048 })).toEqual([])
    expect(scenesIssues({ ...defaultScenesState('tunnel'), render: 'solid' })).toEqual(['render'])
    expect(scenesIssues({ ...defaultScenesState('wave'), render: 'vertices' })).toEqual(['render'])
    expect(scenesIssues({ ...defaultScenesState('tunnel'), camera: 'orbit' })).toEqual(['camera'])
    expect(scenesIssues({ ...defaultScenesState('helix'), camera: 'low', count: 30 })).toEqual(['camera', 'count'])
    expect(withinLimit(0.125, { min: 0, max: 1, decimals: 2 })).toBe(false)
    expect(withinLimit(Number.NaN, { min: 0, max: 1, decimals: 2 })).toBe(false)
  })

  it('reproduces the documented transform and camera observations', () => {
    const orbit = transformsPresets[1].state
    const model = composeSRT(orbit.pose)
    expect(Array.from(transformPoint(model, CUBE_VERTICES[6]))).toEqual(Array.from(transformPoint(rotationY(45), CUBE_VERTICES[6])))
    expect(orbit).toMatchObject({ axes: true, ghost: true, trail: true, vertex: 6 })
    expect(transformsPresets[2].state).toMatchObject({ mode: 'order', axis: 'y', offset: 1.4, angle: 120, order: 'rt' })

    const projections = cameraPresets.find(({ id }) => id === 'perspective-vs-orthographic')!.state
    expect(projections.dist).toBe(7.5)
    expect(projections.dist).toBeGreaterThan(PROJECTION_REFERENCE_DEPTH)
    expect(cameraPresets.find(({ id }) => id === 'object-vs-camera')!.state).toMatchObject({ dz: 1.5, action: 'compare', showObserver: true })
  })

  it('reproduces the documented visibility and pipeline observations', () => {
    const culling = visibilityPresets.find(({ id }) => id === 'back-face-culling')!.state
    const faces = classifyFaces(composeSRT(pose(culling.rotation)), pipelineCamera)
    expect(faces.filter(({ front }) => front)).toHaveLength(3)

    const [visible, clipped, hidden, parallel] = pipelinePresets
    const visibleModel = composeSRT(pipelinePose(visible.state))
    expect(traceVertex(6, visibleModel, pipelineCamera).inside).toBe(true)
    expect(inspectOwnership(6, visibleModel, pipelineCamera).status).toBe('owned')

    const clippedModel = composeSRT(pipelinePose(clipped.state))
    expect(traceVertex(6, clippedModel, pipelineCamera).failing).toEqual(['Right'])

    expect(inspectOwnership(hidden.state.vertex, composeSRT(pipelinePose(hidden.state)), pipelineCamera).status).toBe('hidden-corner')
    expect(vertexTransforms(parallel.state.cubes)).toBe(128)
  })

  it('generates deterministic composition frames for every scene preset', () => {
    for (const { id, state } of scenesPresets) {
      const t = CURATED_SCENE_TIME[state.scene]
      const a = new CubeBatch()
      const b = new CubeBatch()
      const frame = buildComposition(state, t, a, 1280)
      expect(buildComposition(state, t, b, 1280), id).toEqual(frame)
      expect(frame.cubes).toBeGreaterThan(0)
      expect(Array.from(a.models.subarray(0, a.count * 16))).toEqual(Array.from(b.models.subarray(0, b.count * 16)))
      expect(Array.from(a.faceColors.subarray(0, a.count * 6))).toEqual(Array.from(b.faceColors.subarray(0, b.count * 6)))
      const camera = compositionCamera(state, 1.6)
      expect(camera.projection).toBe(state.projection)
    }
    const wave = scenesPresets[0].state
    expect(buildComposition(wave, 1.6, new CubeBatch(), 1280).cubes).toBe(1024)
    expect(buildComposition(wave, 1.6, new CubeBatch(), 390).cubes).toBe(256)
    expect(buildComposition({ ...wave, grid: 32 }, 1.6, new CubeBatch(), 390).cubes).toBe(1024)
    expect(buildComposition(defaultScenesState('exploded'), 2.2, new CubeBatch(), 1280).cubes).toBe(27)
    expect(buildComposition(defaultScenesState('helix'), 1.5, new CubeBatch(), 1280).cubes).toBe(18 * 3)
  })
})

describe('3D showcase descriptors', () => {
  it('features Cube Wave and Infinite Tunnel on Home and all four compositions in Gallery', () => {
    expect(homeThreeDShowcases.map(({ name }) => name)).toEqual(['Cube Wave', 'Infinite Tunnel'])
    expect(galleryThreeDShowcases.map(({ name }) => name)).toEqual(['Cube Wave', 'Infinite Tunnel', 'Double Helix', 'Exploded Cube'])
    for (const showcase of galleryThreeDShowcases) {
      const preset = scenesPresets.find(({ id }) => id === showcase.id)!
      expect(showcase).toMatchObject({ category: '3D Graphics', href: preset.href, state: preset.state })
      expect(showcase.href.startsWith('/3d/scenes?')).toBe(true)
      expect(showcase.stillTime).toBe(CURATED_SCENE_TIME[showcase.state.scene])
      expect(compositionSettings(showcase.state, 1280)).toHaveLength(4)
    }
  })

  it('summarizes the responsive Cube Wave density and composition parameters', () => {
    const wave = homeThreeDShowcases[0].state
    expect(compositionSettings(wave, 1280)).toEqual([
      { label: 'Pattern', value: 'Radial Wave' },
      { label: 'Grid', value: '32 × 32' },
      { label: 'Cubes', value: '1,024 · 8,192 vertices' },
      { label: 'Palette', value: 'Oceanic' },
    ])
    expect(compositionSettings(wave, 390)[1]).toEqual({ label: 'Grid', value: '16 × 16' })
    expect(compositionSettings(homeThreeDShowcases[1].state, 1280)[0]).toEqual({ label: 'Cubes', value: '24 concentric' })
  })
})
