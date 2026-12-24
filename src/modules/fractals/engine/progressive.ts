/*
 * The progressive pass loop shared by the Web Worker and the main-thread fallback. Work is sliced into row bands of
 * about `SLICE_MS`, and cancellation is checked between rows and after every pause.
 */
import type { EscapeScene, FrameSize, RenderStats } from '../types'
import { renderRows, type Tally } from './escapeTime'

export const PROGRESSIVE_PASSES = [0.25, 0.5, 1] as const

const SLICE_MS = 12

export interface RenderPass {
  scale: number
  size: FrameSize
  /** Escape values in row order; `-1` marks points that never escaped. */
  values: Float32Array
  stats: RenderStats
  final: boolean
}

export interface PassHooks {
  isCancelled(): boolean
  /** Resolves in a later task so queued messages and input can be handled. */
  pause(): Promise<void>
  onPass(pass: RenderPass): void
  /** Completed row fraction of the current pass. */
  onProgress?(fraction: number): void
}

export function passSize(size: FrameSize, scale: number): FrameSize {
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) }
}

export async function runPasses(scene: EscapeScene, size: FrameSize, passes: readonly number[], hooks: PassHooks): Promise<void> {
  for (const [index, scale] of passes.entries()) {
    const target = passSize(size, scale)
    const pixelCount = target.width * target.height
    const values = new Float32Array(pixelCount)
    const tally: Tally = { totalIterations: 0, interiorPixels: 0 }
    let computeMs = 0
    let sliceStarted = performance.now()
    for (let row = 0; row < target.height; row++) {
      if (hooks.isCancelled()) return
      renderRows(scene, target, row, row + 1, values, tally)
      const elapsed = performance.now() - sliceStarted
      if (elapsed >= SLICE_MS && row + 1 < target.height) {
        computeMs += elapsed
        hooks.onProgress?.((row + 1) / target.height)
        await hooks.pause()
        sliceStarted = performance.now()
      }
    }
    if (hooks.isCancelled()) return
    computeMs += performance.now() - sliceStarted
    const final = index === passes.length - 1
    hooks.onPass({
      scale,
      size: target,
      values,
      stats: { ...tally, pixelCount, worstCaseIterations: pixelCount * scene.maxIter, elapsedMs: computeMs },
      final,
    })
    if (!final) await hooks.pause()
  }
}
