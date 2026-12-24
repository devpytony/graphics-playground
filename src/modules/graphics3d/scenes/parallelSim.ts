import type { Mat4 } from '../types'
import { composeSRT } from '../math/mat4'
import { DEFAULT_FACE_RGB } from '../engine/geometry'
import type { CubeBatch } from '../engine/renderer'
import { THREE_D_RGB } from '../engine/renderer'

export type ParallelExec = 'seq' | 'batch'
export type ParallelCubeCount = 1 | 4 | 16 | 64 | 256
export type ParallelBatchSize = 8 | 16 | 32

export const PARALLEL_CUBE_COUNTS: readonly ParallelCubeCount[] = [1, 4, 16, 64, 256]
export const PARALLEL_BATCH_SIZES: readonly ParallelBatchSize[] = [8, 16, 32]
export const PARALLEL_EXEC_LABELS: Record<ParallelExec, string> = { seq: 'Sequential', batch: 'Parallel Batch' }
export const VERTICES_PER_CUBE = 8
export const PARALLEL_DISCLAIMER =
  'Conceptual visualization of independent parallel vertex work — timing is illustrative and does not benchmark CPU vs GPU hardware speed.'

/** Analytical large-scene strip: vertex transforms per frame for scenes too large to animate. */
export const ANALYTICAL_SCALE: readonly { cubes: number; vertices: number }[] = [1024, 10000, 100000].map(cubes => ({
  cubes,
  vertices: vertexTransforms(cubes),
}))

/** Unique vertex transforms per frame: each cube contributes its own `8` independent `P · V · M · v` products. */
export function vertexTransforms(cubes: number): number {
  return VERTICES_PER_CUBE * cubes
}

/** Vertices transformed per tick: `1` sequentially, or the batch width in parallel. */
export function verticesPerTick(exec: ParallelExec, batch: number): number {
  return exec === 'seq' ? 1 : batch
}

export function parallelTicks(cubes: number, exec: ParallelExec, batch: number): number {
  return Math.ceil(vertexTransforms(cubes) / verticesPerTick(exec, batch))
}

export interface ParallelProgress {
  ticks: number
  total: number
  /** Vertices finished after `step` ticks. */
  processed: number
  /** Global vertex indices `[activeStart, activeEnd)` transformed during tick `step`. */
  activeStart: number
  activeEnd: number
  complete: boolean
}

/** Progress after `step` ticks; global vertex index is `cube · 8 + vertex`. */
export function parallelProgress(cubes: number, exec: ParallelExec, batch: number, step: number): ParallelProgress {
  const total = vertexTransforms(cubes)
  const width = verticesPerTick(exec, batch)
  const ticks = Math.ceil(total / width)
  const clamped = Math.max(0, Math.min(ticks, Math.floor(step)))
  const processed = Math.min(total, clamped * width)
  const activeStart = clamped === 0 ? 0 : (clamped - 1) * width
  return { ticks, total, processed, activeStart, activeEnd: clamped === 0 ? 0 : processed, complete: clamped === ticks }
}

/** Visual span of the cube grid in world units (fits the default `PIPELINE_CAMERA`). */
export const PARALLEL_SPAN = 4.4
export const PARALLEL_POSE = { rx: 22, ry: -32, rz: 8 } as const

export function parallelGridSide(cubes: number): number {
  return Math.max(1, Math.round(Math.sqrt(cubes)))
}

/** Cube `index` model: a `√N × √N` grid in the `XY` plane, each cube posed like the assignment cube. */
export function parallelCubeModel(index: number, cubes: number, out?: Mat4): Mat4 {
  const side = parallelGridSide(cubes)
  const pitch = PARALLEL_SPAN / side
  const half = side === 1 ? 1.1 : pitch * 0.3
  const col = index % side
  const row = Math.floor(index / side)
  return composeSRT({
    ...PARALLEL_POSE,
    sx: half,
    sy: half,
    sz: half,
    tx: (col - (side - 1) / 2) * pitch,
    ty: ((side - 1) / 2 - row) * pitch,
    tz: 0,
  }, out)
}

/**
 * Writes the identical final scene for both execution modes: the frame depends only on `N`, never on whether vertices
 * were highlighted sequentially or in batches.
 */
export function buildParallelScene(cubes: number, batch: CubeBatch): number {
  batch.clear()
  batch.reserve(cubes)
  for (let index = 0; index < cubes; index++) batch.add(parallelCubeModel(index, cubes), DEFAULT_FACE_RGB, THREE_D_RGB.edge)
  return batch.count
}

export function formatCount(value: number): string {
  return value.toLocaleString('en-US')
}
