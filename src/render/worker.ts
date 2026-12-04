// Worker-thread entry: renders tiles on request so the server's event loop never does.
import { parentPort, workerData } from 'node:worker_threads'
import { TileRenderer, type RenderSpec } from './renderer'

export interface RenderRequest {
  id: number
  z: number
  x: number
  y: number
}

export type RenderReply = { id: number; data: Uint8Array } | { id: number; error: string }

const renderer = new TileRenderer(workerData as RenderSpec)

parentPort!.on('message', (m: RenderRequest) => {
  try {
    const data = new Uint8Array(renderer.renderTile(m.z, m.x, m.y))
    parentPort!.postMessage({ id: m.id, data } satisfies RenderReply, [data.buffer])
  } catch (e) {
    parentPort!.postMessage({ id: m.id, error: e instanceof Error ? (e.stack ?? e.message) : String(e) } satisfies RenderReply)
  }
})
