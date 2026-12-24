import { expect, it } from 'vitest'
import type { EscapeScene } from '../types'
import { passSize, type RenderPass } from './progressive'
import { FractalRenderClient, renderFrame, type WorkerLike, type WorkerRequest, type WorkerResponse } from './workerClient'

const scene: EscapeScene = {
  set: 'mandelbrot', camera: { cx: -0.5, cy: 0, zoom: 1 }, c: { re: 0, im: 0 }, maxIter: 32, precision: 'f64', smooth: true,
}
const size = { width: 40, height: 24 }

function finalPass(client: FractalRenderClient, request: { scene: EscapeScene; onPass?: (pass: RenderPass) => void }) {
  return new Promise<RenderPass>(resolve => client.render({
    scene: request.scene,
    size,
    onPass: pass => {
      request.onPass?.(pass)
      if (pass.final) resolve(pass)
    },
  }))
}

it('renders three progressive passes without Worker support', async () => {
  expect(typeof Worker).toBe('undefined')
  const client = new FractalRenderClient()
  const passes: RenderPass[] = []
  const final = await finalPass(client, { scene, onPass: pass => passes.push(pass) })
  expect(passes.map(pass => [pass.scale, pass.size.width, pass.size.height])).toEqual([[0.25, 10, 6], [0.5, 20, 12], [1, 40, 24]])
  expect(final.stats.pixelCount).toBe(960)
  expect(final.stats.worstCaseIterations).toBe(960 * 32)
  expect(final.stats.totalIterations).toBeGreaterThan(0)
  expect(final.values).toHaveLength(960)
  expect(client.busy).toBe(false)
  expect(passSize({ width: 3, height: 1 }, 0.25)).toEqual({ width: 1, height: 1 })
})

it('never delivers passes from a superseded job', async () => {
  const client = new FractalRenderClient()
  const stale: RenderPass[] = []
  client.render({ scene, size, onPass: pass => stale.push(pass) })
  const final = await finalPass(client, { scene: { ...scene, maxIter: 16 } })
  expect(stale).toEqual([])
  expect(final.stats.worstCaseIterations).toBe(960 * 16)
})

class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  sent: WorkerRequest[] = []
  terminated = false
  postMessage(message: WorkerRequest) {
    this.sent.push(message)
  }
  terminate() {
    this.terminated = true
  }
  reply(response: WorkerResponse) {
    this.onmessage?.({ data: response } as MessageEvent<WorkerResponse>)
  }
}

function fakePass(final: boolean): RenderPass {
  return {
    scale: 1, size, values: new Float32Array(0), final,
    stats: { totalIterations: 0, interiorPixels: 0, pixelCount: 0, worstCaseIterations: 0, elapsedMs: 0 },
  }
}

it('cancels superseded worker jobs, ignores their late messages, and coalesces animation frames', () => {
  const worker = new FakeWorker()
  const client = new FractalRenderClient(() => worker)
  const delivered: string[] = []
  const request = (name: string) => ({ scene, size, onPass: () => delivered.push(name) })

  client.render(request('first'))
  client.render(request('second'))
  expect(worker.sent.map(message => [message.type, message.jobId])).toEqual([['render', 1], ['cancel', 1], ['render', 2]])
  worker.reply({ type: 'pass', jobId: 1, pass: fakePass(true) })
  expect(delivered).toEqual([])

  client.render(request('third'), { coalesce: true })
  client.render(request('fourth'), { coalesce: true })
  expect(worker.sent).toHaveLength(3)
  worker.reply({ type: 'pass', jobId: 2, pass: fakePass(true) })
  expect(worker.sent.at(-1)).toMatchObject({ type: 'render', jobId: 3 })
  worker.reply({ type: 'pass', jobId: 3, pass: fakePass(true) })
  expect(delivered).toEqual(['second', 'fourth'])

  client.dispose()
  expect(worker.terminated).toBe(true)
})

it('falls back to the main thread when the worker fails', async () => {
  const worker = new FakeWorker()
  const client = new FractalRenderClient(() => worker)
  const final = new Promise<RenderPass>(resolve => client.render({ scene, size, onPass: pass => pass.final && resolve(pass) }))
  worker.onerror?.(new Event('error'))
  expect((await final).values).toHaveLength(960)
  expect(worker.terminated).toBe(true)
})

it('renders one frame for export and rejects when aborted', async () => {
  await expect(renderFrame(scene, size)).resolves.toMatchObject({ final: true, scale: 1 })
  const controller = new AbortController()
  const pending = renderFrame({ ...scene, maxIter: 5000 }, { width: 400, height: 400 }, { signal: controller.signal })
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})
