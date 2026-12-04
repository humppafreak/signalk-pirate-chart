import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { RenderSpec } from './renderer'
import type { RenderReply, RenderRequest } from './worker'

export type TileKey = [z: number, x: number, y: number]

const MAX_AUTO_WORKERS = 4

/** 0 = auto: leave one core for the server, at most four. */
export function workerCount(configured: number): number {
  if (configured > 0) return Math.floor(configured)
  return Math.max(1, Math.min(MAX_AUTO_WORKERS, availableParallelism() - 1))
}

/** Render every tile on worker threads, handing each result to onTile in completion order. */
export function renderTiles(
  spec: RenderSpec,
  tiles: TileKey[],
  workers: number,
  onTile: (z: number, x: number, y: number, data: Uint8Array) => void,
  signal: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (tiles.length === 0) return resolve()
    const pool: Worker[] = []
    let next = 0
    let finished = 0
    let settled = false
    const stop = (err?: unknown): void => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      for (const w of pool) void w.terminate()
      if (err === undefined) resolve()
      else reject(err)
    }
    const onAbort = (): void => stop(signal.reason ?? new Error('cancelled'))
    signal.addEventListener('abort', onAbort, { once: true })
    if (signal.aborted) return onAbort()

    const feed = (w: Worker): void => {
      if (next >= tiles.length) return
      const id = next++
      const [z, x, y] = tiles[id]
      w.postMessage({ id, z, x, y } satisfies RenderRequest)
    }
    for (let i = 0; i < Math.min(workers, tiles.length); i++) {
      const w = new Worker(join(__dirname, 'worker.js'), { workerData: spec })
      w.on('message', (m: RenderReply) => {
        if (settled) return
        if ('error' in m) return stop(new Error(m.error))
        const [z, x, y] = tiles[m.id]
        try {
          onTile(z, x, y, m.data)
        } catch (e) {
          return stop(e)
        }
        if (++finished === tiles.length) return stop()
        feed(w)
      })
      w.on('error', (e) => stop(e))
      w.on('exit', (code) => {
        if (!settled && code !== 0) stop(new Error(`render worker exited with code ${code}`))
      })
      pool.push(w)
      feed(w)
    }
  })
}
