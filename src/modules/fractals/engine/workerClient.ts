/*
 * Client for the escape-time renderer. Each job gets a monotonic id: a new job cancels the previous one and late
 * messages from it are ignored. Without `Worker` support the same pass loop runs on the main thread in timer slices.
 */
import type { EscapeScene, FrameSize } from '../types'
import { PROGRESSIVE_PASSES, runPasses, type RenderPass } from './progressive'

export type WorkerRequest =
  | { type: 'render'; jobId: number; scene: EscapeScene; size: FrameSize; passes: readonly number[] }
  | { type: 'cancel'; jobId: number }

export type WorkerResponse =
  | { type: 'pass'; jobId: number; pass: RenderPass }
  | { type: 'progress'; jobId: number; fraction: number }
  | { type: 'error'; jobId: number; message: string }

export interface WorkerLike {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null
  onerror: ((event: Event) => void) | null
  postMessage(message: WorkerRequest): void
  terminate(): void
}

export interface RenderRequest {
  scene: EscapeScene
  size: FrameSize
  /** Framebuffer scales, coarsest first. */
  passes?: readonly number[]
  onPass(pass: RenderPass): void
  onProgress?(fraction: number): void
  onError?(error: Error): void
}

export function createFractalWorker(): WorkerLike | null {
  if (typeof Worker === 'undefined') return null
  try {
    // The DOM types give the handlers narrower event types than the subset the client relies on.
    return new Worker(new URL('./fractalWorker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike
  } catch {
    return null
  }
}

export class FractalRenderClient {
  private worker: WorkerLike | null | undefined
  private jobId = 0
  private active: { id: number; request: RenderRequest } | null = null
  private queued: RenderRequest | null = null
  private disposed = false

  constructor(private readonly createWorker: () => WorkerLike | null = createFractalWorker) {}

  get busy(): boolean {
    return this.active !== null
  }

  /**
   * Starts a job, superseding the running one. With `coalesce`, a running job finishes first and only the latest
   * queued request runs after it, so continuous animation still shows complete frames.
   */
  render(request: RenderRequest, { coalesce = false } = {}): void {
    if (this.disposed) return
    if (coalesce && this.active) {
      this.queued = request
      return
    }
    this.cancel()
    this.start(request)
  }

  cancel(): void {
    this.queued = null
    if (!this.active) return
    this.worker?.postMessage({ type: 'cancel', jobId: this.active.id })
    this.active = null
  }

  dispose(): void {
    this.cancel()
    this.disposed = true
    this.worker?.terminate()
    this.worker = null
  }

  private start(request: RenderRequest): void {
    const id = ++this.jobId
    this.active = { id, request }
    const passes = request.passes ?? PROGRESSIVE_PASSES
    const worker = this.ensureWorker()
    if (worker) {
      worker.postMessage({ type: 'render', jobId: id, scene: request.scene, size: request.size, passes })
    } else {
      void this.renderHere(id, request, passes)
    }
  }

  private ensureWorker(): WorkerLike | null {
    if (this.worker !== undefined) return this.worker
    const worker = this.createWorker()
    this.worker = worker
    if (worker) {
      worker.onmessage = event => this.receive(event.data)
      worker.onerror = () => this.fallBack()
    }
    return worker
  }

  private receive(response: WorkerResponse): void {
    const active = this.active
    if (!active || response.jobId !== active.id) return
    if (response.type === 'progress') {
      active.request.onProgress?.(response.fraction)
    } else if (response.type === 'error') {
      this.active = null
      active.request.onError?.(new Error(response.message))
      this.startQueued()
    } else {
      this.deliver(response.pass)
    }
  }

  private deliver(pass: RenderPass): void {
    const active = this.active
    if (!active) return
    if (pass.final) this.active = null
    active.request.onPass(pass)
    if (pass.final && !this.active) this.startQueued()
  }

  private startQueued(): void {
    const next = this.queued
    this.queued = null
    if (next && !this.disposed) this.start(next)
  }

  /** A worker that fails to load (for example, blocked by policy) is replaced by the main-thread fallback. */
  private fallBack(): void {
    this.worker?.terminate()
    this.worker = null
    const active = this.active
    if (active) void this.renderHere(active.id, active.request, active.request.passes ?? PROGRESSIVE_PASSES)
  }

  private async renderHere(id: number, request: RenderRequest, passes: readonly number[]): Promise<void> {
    const isCurrent = () => this.active?.id === id
    // Start in a later task, like a worker job, so a job superseded synchronously never computes.
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0))
    await pause()
    try {
      await runPasses(request.scene, request.size, passes, {
        isCancelled: () => !isCurrent(),
        pause,
        onPass: pass => {
          if (isCurrent()) this.deliver(pass)
        },
        onProgress: fraction => {
          if (isCurrent()) request.onProgress?.(fraction)
        },
      })
    } catch (error) {
      if (!isCurrent()) return
      this.active = null
      request.onError?.(error instanceof Error ? error : new Error('The render failed.'))
      this.startQueued()
    }
  }
}

/** One full-resolution frame, e.g. for an export; aborting rejects with an `AbortError`. */
export function renderFrame(
  scene: EscapeScene,
  size: FrameSize,
  { signal, onProgress, createWorker }: {
    signal?: AbortSignal
    onProgress?: (fraction: number) => void
    createWorker?: () => WorkerLike | null
  } = {},
): Promise<RenderPass> {
  return new Promise((resolve, reject) => {
    const aborted = () => new DOMException('Export canceled.', 'AbortError')
    if (signal?.aborted) {
      reject(aborted())
      return
    }
    const client = new FractalRenderClient(createWorker)
    const stop = () => {
      client.dispose()
      reject(aborted())
    }
    signal?.addEventListener('abort', stop, { once: true })
    const settle = () => {
      signal?.removeEventListener('abort', stop)
      client.dispose()
    }
    client.render({
      scene,
      size,
      passes: [1],
      onProgress,
      onPass: pass => {
        settle()
        resolve(pass)
      },
      onError: error => {
        settle()
        reject(error)
      },
    })
  })
}
