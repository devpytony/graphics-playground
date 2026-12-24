import { describe, expect, it } from 'vitest'
import { cameraMatrices, transformPoint } from '../math/mat4'
import { distance, length } from '../math/vec'
import type { ScenesState, Vec3 } from '../types'
import { DEFAULT_ANIMATION_PERIOD } from '../playback/animationClock'
import { defaultScenesState } from '../presets'
import { CUBE_FACES } from '../engine/geometry'
import { PIPELINE_CAMERA } from '../engine/pipeline'
import { CubeBatch, SoftwareRenderer } from '../engine/renderer'
import { THREE_D_RGB } from '../engine/colors'
import {
  CUBE_PITCH_RATIO,
  DEFAULT_WAVE,
  FACE_TONES,
  WAVE_GRIDS,
  WAVE_PALETTES,
  WAVE_PATTERNS,
  WAVE_SPAN,
  buildCubeWave,
  defaultWaveGrid,
  faceTones,
  luminance,
  paletteColor,
  WAVE_PARITY_TONE,
  waveCellColor,
  waveFloor,
  waveHeight,
  wavePitch,
} from './cubeWave'
import {
  EXPLODED_GAIN,
  EXPLODED_PIECES,
  EXPLODED_PIECE_HALF,
  EXPLODED_PIECE_PITCH,
  HELIX_HEIGHT,
  TRACKED_PIECE,
  TUNNEL_EYE_Z,
  TUNNEL_HALF_SIZE,
  TUNNEL_RATE,
  WAVE_ORBIT_DEGREES_PER_SECOND,
  buildExplodedCube,
  buildHelix,
  buildTunnel,
  compositionCamera,
  explodeAt,
  explodedTrajectory,
  helixPair,
  pieceCenter,
  sceneCamera,
  tunnelCube,
} from './compositions'
import {
  ANALYTICAL_SCALE,
  PARALLEL_CUBE_COUNTS,
  PARALLEL_DISCLAIMER,
  buildParallelScene,
  formatCount,
  parallelProgress,
  parallelTicks,
  vertexTransforms,
} from './parallelSim'

const origin = (batch: CubeBatch, index: number): Vec3 => {
  const m = batch.models.subarray(index * 16, index * 16 + 16)
  return [m[12], m[13], m[14]]
}

const halfSize = (batch: CubeBatch, index: number): number => {
  const m = batch.models.subarray(index * 16, index * 16 + 16)
  return Math.hypot(m[0], m[1], m[2])
}

describe('Cube Wave', () => {
  it('builds grid × grid cubes with 8 vertices each for every density', () => {
    const batch = new CubeBatch()
    for (const grid of WAVE_GRIDS) {
      const frame = buildCubeWave({ ...DEFAULT_WAVE, grid }, 1.6, batch)
      expect(frame.cubes).toBe(grid * grid)
      expect(frame.vertices).toBe(8 * grid * grid)
      expect(batch.count).toBe(grid * grid)
      expect(halfSize(batch, 0) * 2).toBeCloseTo(CUBE_PITCH_RATIO * wavePitch(grid), 5)
      expect(distance(origin(batch, 0), origin(batch, 1)) >= wavePitch(grid) - 1e-6 || frame.cubes === 1).toBe(true)
      expect(Math.abs(origin(batch, 0)[0]) + halfSize(batch, 0)).toBeLessThanOrEqual(WAVE_SPAN / 2 + 1e-6)
    }
    expect(buildCubeWave({ ...DEFAULT_WAVE, grid: 32 }, 0, batch).cubes).toBe(1024)
  })

  it('keeps every pattern within the amplitude band and exercises its full range', () => {
    const batch = new CubeBatch()
    for (const pattern of WAVE_PATTERNS) {
      for (const t of [0, 0.8, 1.6, 4.2]) {
        const frame = buildCubeWave({ ...DEFAULT_WAVE, pattern, grid: 24, amplitude: 1.2, frequency: 2 }, t, batch)
        expect(frame.minHeight).toBeGreaterThanOrEqual(-1.2 - 1e-9)
        expect(frame.maxHeight).toBeLessThanOrEqual(1.2 + 1e-9)
        expect(frame.maxHeight - frame.minHeight).toBeGreaterThan(1.2)
      }
    }
  })

  it('stands every column on the shared floor with its top face at A · h', () => {
    const batch = new CubeBatch()
    const settings = { ...DEFAULT_WAVE, pattern: 'radial' as const, grid: 16 as const }
    buildCubeWave(settings, 1.6, batch)
    const edge = CUBE_PITCH_RATIO * wavePitch(16)
    const floor = waveFloor(settings.amplitude, 16)
    expect(floor).toBeCloseTo(-settings.amplitude - edge, 12)
    for (const index of [0, 37, 136, 255]) {
      const m = batch.models.subarray(index * 16, index * 16 + 16)
      const u = ((index % 16) / 15) * 2 - 1
      const v = (Math.floor(index / 16) / 15) * 2 - 1
      const h = waveHeight('radial', u, v, 1.6, settings.frequency)
      expect(m[13] - m[5]).toBeCloseTo(floor, 5)
      expect(m[13] + m[5]).toBeCloseTo(settings.amplitude * h, 5)
      expect(m[0]).toBeCloseTo(edge / 2, 6)
      expect(m[10]).toBeCloseTo(edge / 2, 6)
      expect(2 * m[5]).toBeGreaterThanOrEqual(edge - 1e-5)
    }
  })

  it('matches the documented height formulas and their symmetries', () => {
    expect(waveHeight('linear', 0.25, 0.9, 0.3, 2)).toBeCloseTo(Math.sin(2 * 0.25 * Math.PI - 0.3), 12)
    expect(waveHeight('linear', 0.25, 0.9, 0.3, 2)).toBeCloseTo(waveHeight('linear', 0.25, -0.4, 0.3, 2), 12)
    expect(waveHeight('radial', 0.3, 0.7, 1, 1.5)).toBeCloseTo(waveHeight('radial', -0.7, 0.3, 1, 1.5), 12)
    expect(waveHeight('interference', 0.3, 0.7, 1, 1.5)).toBeCloseTo(waveHeight('interference', -0.3, 0.7, 1, 1.5), 12)
    expect(waveHeight('interference', 0.45, 0, 0, 1)).toBeCloseTo(0.5 * Math.sin(0.9 * Math.PI), 12)
    expect(waveHeight('spiral', 0.3, 0.7, 1, 1.5)).toBeCloseTo(waveHeight('spiral', -0.3, -0.7, 1, 1.5), 12)
    expect(waveHeight('spiral', 0.5, 0, 0, 1)).not.toBeCloseTo(waveHeight('spiral', 0, 0.5, 0, 1), 3)
  })

  it('is deterministic for a frozen time and moves when time advances', () => {
    const a = new CubeBatch()
    const b = new CubeBatch()
    buildCubeWave({ ...DEFAULT_WAVE, grid: 16 }, 1.6, a)
    buildCubeWave({ ...DEFAULT_WAVE, grid: 16 }, 1.6, b)
    expect(a.models.subarray(0, a.count * 16)).toEqual(b.models.subarray(0, b.count * 16))
    expect(a.faceColors.subarray(0, a.count * 6)).toEqual(b.faceColors.subarray(0, b.count * 6))
    buildCubeWave({ ...DEFAULT_WAVE, grid: 16 }, 2.1, b)
    expect(a.models.subarray(0, a.count * 16)).not.toEqual(b.models.subarray(0, b.count * 16))
  })

  it('separates face tones deterministically without a lighting engine', () => {
    const byAxis = Object.fromEntries(CUBE_FACES.map((face, index) => [face.axis, FACE_TONES[index]]))
    expect(byAxis).toEqual({ '+Z': 0.78, '+X': 0.78, '+Y': 1, '-X': 0.58, '-Z': 0.58, '-Y': 0.42 })
    for (const palette of WAVE_PALETTES) {
      for (const s of [0, 0.3, 0.7, 1]) {
        const base = paletteColor(palette, s)
        const tones = faceTones(base)
        const lum = (axis: string) => luminance(tones[CUBE_FACES.findIndex(face => face.axis === axis)])
        expect(tones[CUBE_FACES.findIndex(face => face.axis === '+Y')]).toBe(base)
        expect(lum('+Y')).toBeGreaterThan(lum('+X'))
        expect(lum('+X')).toBeGreaterThan(lum('-X'))
        expect(lum('-Z')).toBeGreaterThan(lum('-Y'))
        expect(lum('-Y') / lum('+Y')).toBeCloseTo(0.42, 1)
      }
    }
    const batch = new CubeBatch()
    buildCubeWave({ ...DEFAULT_WAVE, grid: 12 }, 0, batch)
    expect(Array.from(batch.faceColors.subarray(0, 6))).toEqual(faceTones(batch.edgeColors[0]))
    const h = waveHeight('linear', 1, -1, 0, DEFAULT_WAVE.frequency)
    expect(batch.edgeColors[11]).toBe(waveCellColor('oceanic', h, 11, 0))
    expect(luminance(waveCellColor('oceanic', h, 11, 0)) / luminance(waveCellColor('oceanic', h, 10, 0))).toBeCloseTo(WAVE_PARITY_TONE, 2)
    expect(waveCellColor('oceanic', h, 11, 1)).toBe(paletteColor('oceanic', (h + 1) / 2))
  })

  it('defaults to 32 × 32 on desktop and 16 × 16 on mobile', () => {
    expect(defaultWaveGrid(1440)).toBe(32)
    expect(defaultWaveGrid(768)).toBe(32)
    expect(defaultWaveGrid(767)).toBe(16)
    expect(defaultWaveGrid(390)).toBe(16)
  })

  it('frames the whole grid at maximum amplitude in Top-Down Ortho and through a full 3/4 auto-orbit turn', () => {
    const half = WAVE_SPAN / 2
    // Column tops reach the maximum amplitude `2`; the floor sits one (coarsest, 12 × 12) cube edge below `-2`.
    const floor = waveFloor(2, 12)
    const corners: Vec3[] = [-half, half].flatMap(x => [-half, half].flatMap(z => [[x, 2, z], [x, floor, z]] as Vec3[]))
    const turn = Array.from({ length: 72 }, (_, index) => index * 5)
    const views = [
      ['orthographic', 0, 90, 1.6] as const,
      ...turn.flatMap(yaw => [['perspective', yaw, 28, 1.6] as const, ['perspective', yaw, 28, 0.9] as const]),
    ]
    for (const [projection, yaw, pitch, aspect] of views) {
      const camera = cameraMatrices(sceneCamera('wave', projection, yaw, pitch, aspect), aspect)
      for (const corner of corners) {
        const clip = transformPoint(camera.viewProjection, corner)
        expect(Math.abs(clip[0] / clip[3])).toBeLessThan(1)
        expect(Math.abs(clip[1] / clip[3])).toBeLessThan(1)
      }
    }
  })

  it('circles the 3/4 Orbit camera with scene time and holds every other view still', () => {
    const wave = defaultScenesState('wave')
    const eyeAt = (state: ScenesState, t: number) => compositionCamera(state, 1.6, t).eye
    const start = eyeAt(wave, 0)
    const later = eyeAt(wave, 2)
    expect(start).toEqual(sceneCamera('wave', 'perspective', 35, 28, 1.6).eye)
    expect(later).toEqual(sceneCamera('wave', 'perspective', 35 + 2 * WAVE_ORBIT_DEGREES_PER_SECOND, 28, 1.6).eye)
    expect(later[1]).toBeCloseTo(start[1], 9)
    const wrapped = eyeAt(wave, DEFAULT_ANIMATION_PERIOD)
    wrapped.forEach((value, axis) => expect(value).toBeCloseTo(start[axis], 6))

    const still: ScenesState[] = [
      { ...wave, autoOrbit: false },
      { ...wave, camera: 'top' },
      { ...wave, camera: 'low' },
      { ...wave, yaw: 35, pitch: 28 },
      defaultScenesState('tunnel'), defaultScenesState('helix'), defaultScenesState('exploded'),
    ]
    for (const state of still) expect(eyeAt(state, 2)).toEqual(eyeAt(state, 0))
  })

  it('renders a 32 × 32 wave without allocating new batch storage between frames', () => {
    const renderer = new SoftwareRenderer(sceneCamera('wave', 'perspective', 35, 28))
    renderer.resize({ width: 320, height: 200 }, 1, 1280)
    const batch = new CubeBatch(1024)
    const models = batch.models
    for (const t of [0, 0.5]) {
      buildCubeWave({ ...DEFAULT_WAVE, grid: 32 }, t, batch)
      renderer.beginFrame(THREE_D_RGB.background)
      renderer.drawBatch(batch, { mode: 'solid' })
    }
    expect(batch.models).toBe(models)
    expect(renderer.stats.cubes).toBe(1024)
    expect(renderer.stats.pixels).toBeGreaterThan(5000)
  })
})

describe('Infinite Tunnel', () => {
  const settings = { count: 24, twist: 8, palette: 'oceanic' as const }

  it('keeps count concentric cubes whose depth slots repeat one slot later', () => {
    const batch = new CubeBatch()
    expect(buildTunnel(settings, 2.3, batch)).toBe(24)
    const slots = (t: number) => Array.from({ length: 24 }, (_, k) => tunnelCube(k, settings, t).depth).sort((a, b) => a - b)
    const now = slots(2.3)
    const later = slots(2.3 + 1 / TUNNEL_RATE)
    now.forEach((depth, index) => expect(later[index]).toBeCloseTo(depth, 6))
    for (const depth of now) {
      expect(depth).toBeGreaterThanOrEqual(0)
      expect(depth).toBeLessThan(24)
    }
  })

  it('wraps from the near end behind the eye to an invisible far end', () => {
    const k = 3
    const wrapTime = k / TUNNEL_RATE
    const before = tunnelCube(k, settings, wrapTime - 1e-4)
    const after = tunnelCube(k, settings, wrapTime + 1e-4)
    expect(before.depth).toBeLessThan(0.01)
    expect(before.z - TUNNEL_HALF_SIZE).toBeGreaterThan(TUNNEL_EYE_Z)
    expect(after.depth).toBeGreaterThan(23.99)
    expect(after.fade).toBeLessThan(0.001)
    expect(before.fade).toBe(1)
  })

  it('twists cubes cumulatively with depth and fades edge colors into the background', () => {
    const a = tunnelCube(0, settings, 0)
    const b = tunnelCube(1, settings, 0)
    expect(b.roll - a.roll).toBeCloseTo(settings.twist * (b.depth - a.depth), 6)
    const batch = new CubeBatch()
    buildTunnel(settings, 0, batch, THREE_D_RGB.background)
    const farthest = Array.from({ length: 24 }, (_, k) => k).reduce((best, k) => (tunnelCube(k, settings, 0).depth > tunnelCube(best, settings, 0).depth ? k : best), 0)
    const edge = batch.edgeColors[farthest]
    expect(Math.abs(luminance(edge) - luminance(THREE_D_RGB.background))).toBeLessThan(25)
  })

  it('renders as a see-through perspective tunnel without rejecting near cubes outright', () => {
    const renderer = new SoftwareRenderer(sceneCamera('tunnel', 'perspective', 0, 0))
    renderer.resize({ width: 320, height: 200 }, 1, 1280)
    const batch = new CubeBatch()
    buildTunnel(settings, 1.2, batch)
    renderer.beginFrame(THREE_D_RGB.background)
    renderer.drawBatch(batch, { mode: 'wireframe', seeThrough: true })
    const lit = renderer.framebuffer.color.filter(color => color !== renderer.framebuffer.color[0]).length
    expect(lit).toBeGreaterThan(800)
  })
})

describe('Double Helix', () => {
  const settings = { pairs: 18, turns: 2, radius: 1.6, palette: 'aurora' as const }

  it('writes two strands plus one connector per pair', () => {
    const batch = new CubeBatch()
    expect(buildHelix(settings, 0.7, batch)).toEqual({ strandCubes: 36, connectors: 18 })
    expect(batch.count).toBe(54)
    for (let index = 0; index < 18; index++) {
      const pair = helixPair(index, settings, 0.7)
      const a = origin(batch, index)
      const b = origin(batch, 18 + index)
      a.forEach((value, axis) => expect(value).toBeCloseTo(pair.a[axis], 5))
      b.forEach((value, axis) => expect(value).toBeCloseTo(pair.b[axis], 5))
      expect(Math.hypot(a[0], a[2])).toBeCloseTo(1.6, 5)
      expect(a[0] + b[0]).toBeCloseTo(0, 5)
      expect(a[2] + b[2]).toBeCloseTo(0, 5)
      expect(origin(batch, 36 + index)[1]).toBeCloseTo(pair.y, 5)
    }
  })

  it('spans the helix height with the requested number of turns', () => {
    for (const turns of [1, 2, 3]) {
      const first = helixPair(0, { ...settings, turns }, 0)
      const last = helixPair(17, { ...settings, turns }, 0)
      expect(last.y - first.y).toBeCloseTo(HELIX_HEIGHT, 9)
      expect(last.angle - first.angle).toBeCloseTo(360 * turns, 9)
    }
  })

  it('keeps both strands visible in Side and Top-Down cameras', () => {
    for (const [yaw, pitch] of [[0, 0], [0, 90], [35, 28]]) {
      const camera = cameraMatrices(sceneCamera('helix', 'perspective', yaw, pitch), 16 / 10)
      for (let index = 0; index < 18; index++) {
        for (const p of [helixPair(index, settings, 0).a, helixPair(index, settings, 0).b]) {
          const clip = transformPoint(camera.viewProjection, p)
          expect(Math.abs(clip[0] / clip[3])).toBeLessThan(1)
          expect(Math.abs(clip[1] / clip[3])).toBeLessThan(1)
        }
      }
    }
  })
})

describe('Exploded Cube', () => {
  const settings = { explode: 0, track: true, palette: 'spectrum' as const }

  it('assembles 27 pieces into the unit cube and separates them radially', () => {
    const batch = new CubeBatch()
    expect(buildExplodedCube(settings, 0, batch)).toBe(EXPLODED_PIECES)
    for (let index = 0; index < 27; index++) {
      const center = pieceCenter(index, 0)
      center.forEach(value => expect(Math.abs(value) + EXPLODED_PIECE_HALF).toBeLessThanOrEqual(1 + 1e-9))
      expect(halfSize(batch, index)).toBeCloseTo(EXPLODED_PIECE_HALF, 5)
    }
    expect(pieceCenter(13, 1)).toEqual([0, 0, 0])
    expect(pieceCenter(TRACKED_PIECE, 0)).toEqual([EXPLODED_PIECE_PITCH, EXPLODED_PIECE_PITCH, EXPLODED_PIECE_PITCH])
    expect(length(pieceCenter(TRACKED_PIECE, 1))).toBeCloseTo(Math.sqrt(3) * EXPLODED_PIECE_PITCH * (1 + EXPLODED_GAIN), 9)
    expect(explodeAt(0)).toBe(0)
    expect(explodeAt(3)).toBeCloseTo(1, 12)
  })

  it('tracks one piece along its radial path and the whole-cube orbit', () => {
    const t = 1.3
    const explode = 0.4
    const batch = new CubeBatch()
    buildExplodedCube({ ...settings, explode }, t, batch)
    const trajectory = explodedTrajectory(explode, t)
    origin(batch, TRACKED_PIECE).forEach((value, axis) => expect(value).toBeCloseTo(trajectory.current[axis], 5))
    const [start, end] = trajectory.radial
    const cross = [
      start[1] * end[2] - start[2] * end[1],
      start[2] * end[0] - start[0] * end[2],
      start[0] * end[1] - start[1] * end[0],
    ]
    expect(Math.hypot(...cross)).toBeLessThan(1e-5)
    expect(distance(start, trajectory.current) + distance(trajectory.current, end)).toBeCloseTo(distance(start, end), 5)
    const radius = Math.hypot(trajectory.current[0], trajectory.current[2])
    for (const point of trajectory.orbit) {
      expect(point[1]).toBeCloseTo(trajectory.current[1], 5)
      expect(Math.hypot(point[0], point[2])).toBeCloseTo(radius, 5)
    }
    expect(batch.faceColors[TRACKED_PIECE * 6 + 2]).not.toBe(batch.faceColors[0 * 6 + 2])
  })
})

describe('Parallel Vertices', () => {
  it('counts 8N unique vertex transforms and scales analytically', () => {
    expect(PARALLEL_CUBE_COUNTS.map(vertexTransforms)).toEqual([8, 32, 128, 512, 2048])
    expect(ANALYTICAL_SCALE.map(({ cubes, vertices }) => `${formatCount(cubes)} → ${formatCount(vertices)}`)).toEqual([
      '1,024 → 8,192',
      '10,000 → 80,000',
      '100,000 → 800,000',
    ])
    expect(PARALLEL_DISCLAIMER).toContain('does not benchmark CPU vs GPU hardware speed')
  })

  it('steps one vertex per tick sequentially and whole batches in parallel', () => {
    expect(parallelTicks(16, 'seq', 16)).toBe(128)
    expect(parallelTicks(16, 'batch', 16)).toBe(8)
    expect(parallelTicks(1, 'batch', 32)).toBe(1)
    expect(parallelProgress(16, 'seq', 16, 0)).toMatchObject({ processed: 0, activeStart: 0, activeEnd: 0, complete: false })
    expect(parallelProgress(16, 'seq', 16, 5)).toMatchObject({ processed: 5, activeStart: 4, activeEnd: 5 })
    expect(parallelProgress(16, 'batch', 16, 3)).toMatchObject({ processed: 48, activeStart: 32, activeEnd: 48 })
    expect(parallelProgress(1, 'batch', 32, 1)).toMatchObject({ processed: 8, activeStart: 0, activeEnd: 8, complete: true })
    for (const exec of ['seq', 'batch'] as const) {
      const done = parallelProgress(64, exec, 32, Number.MAX_SAFE_INTEGER)
      expect(done).toMatchObject({ processed: 512, total: 512, complete: true })
    }
  })

  it('produces one identical in-frustum scene for every cube count', () => {
    const renderer = new SoftwareRenderer(PIPELINE_CAMERA)
    renderer.resize({ width: 400, height: 300 }, 1, 1280)
    const batch = new CubeBatch()
    for (const cubes of PARALLEL_CUBE_COUNTS) {
      buildParallelScene(cubes, batch)
      renderer.beginFrame()
      renderer.drawBatch(batch, { mode: 'solid' })
      expect(renderer.stats).toMatchObject({ cubes, rejected: 0 })
      const owners = new Set(Array.from(renderer.framebuffer.owner).filter(owner => owner >= 0).map(owner => Math.floor(owner / 12)))
      expect(owners.size).toBe(cubes)
    }
    const again = new CubeBatch()
    buildParallelScene(256, again)
    expect(again.models.subarray(0, 256 * 16)).toEqual(batch.models.subarray(0, 256 * 16))
  })
})
