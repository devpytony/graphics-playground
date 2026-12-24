import { runPasses } from './progressive'
import type { WorkerRequest, WorkerResponse } from './workerClient'

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void
}

let currentJob = 0

// Unlike `setTimeout`, a channel message is not clamped to 4 ms, yet still lets queued cancel messages run first.
const channel = new MessageChannel()
const waiting: (() => void)[] = []
channel.port1.onmessage = () => waiting.shift()?.()
const pause = () => new Promise<void>(resolve => {
  waiting.push(resolve)
  channel.port2.postMessage(null)
})

scope.onmessage = event => {
  const request = event.data
  if (request.type === 'cancel') {
    if (request.jobId === currentJob) currentJob = 0
    return
  }
  const { jobId, scene, size, passes } = request
  currentJob = jobId
  runPasses(scene, size, passes, {
    isCancelled: () => currentJob !== jobId,
    pause,
    onPass: pass => scope.postMessage({ type: 'pass', jobId, pass }, [pass.values.buffer]),
    onProgress: fraction => scope.postMessage({ type: 'progress', jobId, fraction }),
  }).catch((error: unknown) => {
    scope.postMessage({ type: 'error', jobId, message: error instanceof Error ? error.message : 'The render failed.' })
  })
}
