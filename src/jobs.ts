// One chart set at a time: download its source tiles, render them on worker
// threads into a temp MBTiles, then swap it in. Others wait in the queue.
import { existsSync, renameSync, rmSync } from 'node:fs'
import { MBTiles } from './mbtiles'
import { STYLE_VERSION } from './render/constants'
import { renderTiles, type TileKey } from './render/pool'
import { planFromTiles } from './shared/grid'
import { ATTRIBUTION, type ChartSet } from './shared/types'
import { downloadSource, resolveTileUrl, sourceTileList, type Fetch } from './source/openfreemap'
import type { Store } from './store'

const PROGRESS_SAVE_MS = 2000
const RENDER_COMMIT_EVERY = 200

export interface JobOptions {
  userAgent: string
  workers: number
  fetchImpl?: Fetch
  log: (msg: string) => void
  /** Called after any state or progress change. */
  onChange: () => void
  /** Called before chart.mbtiles is replaced, so open handles can be closed. */
  releaseChart: (id: string) => void
}

export class JobRunner {
  private readonly queue: string[] = []
  private current?: { id: string; ac: AbortController }
  private stopped = false

  constructor(private readonly store: Store, private readonly opts: JobOptions) {}

  get running(): string | undefined {
    return this.current?.id
  }

  /** Worker threads for the next render (a render already running keeps its own). */
  setWorkers(n: number): void {
    this.opts.workers = n
  }

  /** Queue a chart set to download (resuming) and render. */
  enqueue(id: string): void {
    if (this.current?.id === id || this.queue.includes(id)) return
    const cs = this.store.get(id)
    if (!cs) return
    this.update(cs, { state: 'queued', error: null, progress: { done: 0, total: 0 } })
    this.queue.push(id)
    void this.pump()
  }

  cancel(id: string): void {
    const i = this.queue.indexOf(id)
    if (i >= 0) {
      this.queue.splice(i, 1)
      const cs = this.store.get(id)
      if (cs) this.update(cs, { state: 'cancelled' })
    }
    if (this.current?.id === id) this.current.ac.abort(new Error('cancelled'))
  }

  stop(): void {
    this.stopped = true
    this.queue.length = 0
    this.current?.ac.abort(new Error('stopped'))
  }

  private update(cs: ChartSet, patch: Partial<ChartSet>): ChartSet {
    Object.assign(cs, patch)
    this.store.save(cs)
    this.opts.onChange()
    return cs
  }

  private async pump(): Promise<void> {
    if (this.current || this.stopped) return
    const id = this.queue.shift()
    if (!id) return
    const cs = this.store.get(id)
    if (!cs) return void this.pump()
    const ac = new AbortController()
    this.current = { id, ac }
    try {
      await this.download(cs, ac.signal)
      await this.render(cs, ac.signal)
      this.update(cs, { state: 'ready', styleVersion: STYLE_VERSION, hasChart: true })
      this.opts.log(`${cs.id}: ready`)
    } catch (e) {
      // A stopped plugin leaves the state as it was, so the next start resumes it.
      if (!this.stopped && this.store.has(id)) {
        const cancelled = ac.signal.aborted
        this.update(cs, { state: cancelled ? 'cancelled' : 'error', error: cancelled ? null : (e as Error).message })
        if (!cancelled) this.opts.log(`${cs.id}: ${(e as Error).message}`)
      }
    } finally {
      this.current = undefined
      void this.pump()
    }
  }

  private async download(cs: ChartSet, signal: AbortSignal): Promise<void> {
    const plan = planFromTiles(cs.tiles, cs.minzoom, cs.maxzoom)
    const p = this.store.paths(cs.id)
    this.update(cs, { state: 'downloading', progress: { done: 0, total: plan.sourceTotal } })
    if (!cs.source.tileUrl) {
      const tileUrl = await resolveTileUrl(this.opts.userAgent, this.opts.fetchImpl, signal)
      this.update(cs, { source: { ...cs.source, tileUrl } })
    }
    const cache = new MBTiles(p.source)
    let lastSave = 0
    try {
      cache.setMetadata({ format: 'pbf', attribution: ATTRIBUTION, tileUrl: cs.source.tileUrl! })
      // After an edit, tiles outside the new area are dropped, so the size cap
      // counts only this chart's own tiles. Tiles still inside are reused.
      cache.retainOnly(sourceTileList(plan))
      await downloadSource(plan, cs.source.tileUrl!, cache, {
        userAgent: this.opts.userAgent,
        signal,
        fetchImpl: this.opts.fetchImpl,
        onProgress: (done, total) => {
          cs.progress = { done, total }
          const now = Date.now()
          if (now - lastSave > PROGRESS_SAVE_MS || done === total) {
            lastSave = now
            this.update(cs, {})
          }
        }
      })
    } finally {
      cache.close()
    }
  }

  private async render(cs: ChartSet, signal: AbortSignal): Promise<void> {
    const plan = planFromTiles(cs.tiles, cs.minzoom, cs.maxzoom)
    const p = this.store.paths(cs.id)
    const tiles: TileKey[] = []
    for (const zp of plan.zooms)
      for (let y = zp.render.y0; y <= zp.render.y1; y++) for (let x = zp.render.x0; x <= zp.render.x1; x++) tiles.push([zp.z, x, y])
    this.update(cs, { state: 'rendering', progress: { done: 0, total: tiles.length } })

    rmSync(p.chartTmp, { force: true })
    const out = new MBTiles(p.chartTmp)
    let done = 0
    let lastSave = 0
    let ok = false
    try {
      const [w, s, e, n] = plan.bounds
      out.setMetadata({
        name: cs.name,
        type: 'baselayer',
        version: String(STYLE_VERSION),
        format: 'webp',
        description: 'Decorative pirate-style chart. NOT FOR NAVIGATION.',
        bounds: [w, s, e, n].join(','),
        minzoom: String(cs.minzoom),
        maxzoom: String(cs.maxzoom),
        attribution: ATTRIBUTION
      })
      out.begin()
      await renderTiles({ sourceFile: p.source, plan, seed: cs.seed }, tiles, this.opts.workers, (z, x, y, data) => {
        out.put(z, x, y, data)
        done++
        if (done % RENDER_COMMIT_EVERY === 0) {
          out.commit()
          out.begin()
        }
        cs.progress = { done, total: tiles.length }
        const now = Date.now()
        if (now - lastSave > PROGRESS_SAVE_MS) {
          lastSave = now
          this.update(cs, {})
        }
      }, signal)
      out.commit()
      ok = true
    } finally {
      out.close()
      if (!ok) rmSync(p.chartTmp, { force: true })
    }
    this.opts.releaseChart(cs.id)
    try {
      renameSync(p.chartTmp, p.chart) // atomic replace on POSIX
    } catch (e) {
      // Windows refuses to rename over an existing file.
      if (!existsSync(p.chart)) throw e
      rmSync(p.chart)
      renameSync(p.chartTmp, p.chart)
    }
  }
}
