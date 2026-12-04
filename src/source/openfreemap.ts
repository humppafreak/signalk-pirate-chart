// Source data from OpenFreeMap (OpenMapTiles schema). Their terms allow a
// user-started offline download of at most 3,000 tiles and 50 MB, made with at
// most 4 parallel requests and a unique User-Agent. This module enforces all of
// it; the caller only starts a download in response to a user action.
import { MAX_SOURCE_BYTES, MAX_SOURCE_TILES, type ChartPlan } from '../shared/grid'
import type { MBTiles } from '../mbtiles'

export const TILEJSON_URL = 'https://tiles.openfreemap.org/planet'
export const MAX_PARALLEL = 4
const RETRIES = 2
const RETRY_DELAY_MS = 2000

export type Fetch = typeof fetch

export interface DownloadOptions {
  userAgent: string
  signal: AbortSignal
  fetchImpl?: Fetch
  onProgress?: (done: number, total: number, bytes: number) => void
  maxBytes?: number
  retryDelayMs?: number
}

export class SourceLimitError extends Error {}

/** The versioned tile URL template. Resolved once per chart set. */
export async function resolveTileUrl(userAgent: string, fetchImpl: Fetch = fetch, signal?: AbortSignal): Promise<string> {
  const res = await fetchImpl(TILEJSON_URL, { headers: { 'User-Agent': userAgent }, signal })
  if (!res.ok) throw new Error(`OpenFreeMap TileJSON: HTTP ${res.status}`)
  const json = (await res.json()) as { tiles?: unknown }
  const url = Array.isArray(json.tiles) ? json.tiles[0] : undefined
  if (typeof url !== 'string' || !url.includes('{z}')) throw new Error('OpenFreeMap TileJSON has no tile URL')
  return url
}

export function sourceTileList(plan: ChartPlan): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = []
  for (const zp of plan.zooms) {
    for (let y = zp.source.y0; y <= zp.source.y1; y++)
      for (let x = zp.source.x0; x <= zp.source.x1; x++) out.push([zp.z, x, y])
  }
  return out
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
  })

/**
 * Download every source tile of the plan into the cache, skipping tiles it
 * already holds (so an interrupted download resumes).
 */
export async function downloadSource(plan: ChartPlan, tileUrl: string, cache: MBTiles, opts: DownloadOptions): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const maxBytes = opts.maxBytes ?? MAX_SOURCE_BYTES
  const tiles = sourceTileList(plan)
  if (tiles.length > MAX_SOURCE_TILES) throw new SourceLimitError(`${tiles.length} source tiles is over the ${MAX_SOURCE_TILES} limit`)
  const todo = tiles.filter(([z, x, y]) => !cache.has(z, x, y))
  let done = tiles.length - todo.length
  let bytes = cache.totalBytes()
  opts.onProgress?.(done, tiles.length, bytes)

  const fetchTile = async (z: number, x: number, y: number): Promise<Uint8Array> => {
    const url = tileUrl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
    for (let attempt = 0; ; attempt++) {
      let res: Response
      try {
        res = await fetchImpl(url, { headers: { 'User-Agent': opts.userAgent }, signal: opts.signal })
      } catch (e) {
        // Network failure: retryable, unless we were cancelled.
        if (opts.signal.aborted || attempt >= RETRIES) throw e
        await sleep((opts.retryDelayMs ?? RETRY_DELAY_MS) * (attempt + 1), opts.signal)
        continue
      }
      if (res.ok) return new Uint8Array(await res.arrayBuffer())
      const retryable = res.status === 429 || res.status >= 500
      if (!retryable || attempt >= RETRIES) throw new Error(`tile ${z}/${x}/${y}: HTTP ${res.status}`)
      await sleep((opts.retryDelayMs ?? RETRY_DELAY_MS) * (attempt + 1), opts.signal)
    }
  }

  let next = 0
  const worker = async (): Promise<void> => {
    while (next < todo.length) {
      opts.signal.throwIfAborted()
      const [z, x, y] = todo[next++]
      const data = await fetchTile(z, x, y)
      bytes += data.length
      if (bytes > maxBytes) throw new SourceLimitError(`download passed the ${Math.round(maxBytes / 1e6)} MB limit`)
      cache.put(z, x, y, data)
      done++
      opts.onProgress?.(done, tiles.length, bytes)
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, todo.length) }, worker))
}
