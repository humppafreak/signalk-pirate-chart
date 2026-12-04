import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MBTiles } from '../src/mbtiles'
import { planFromTiles } from '../src/shared/grid'
import { downloadSource, resolveTileUrl, sourceTileList, MAX_PARALLEL, SourceLimitError, type Fetch } from '../src/source/openfreemap'

const UA = 'signalk-pirate-chart/test'
const URL_T = 'https://tiles.example/planet/v1/{z}/{x}/{y}.pbf'

function tmp(): { dir: string; cache: MBTiles } {
  const dir = mkdtempSync(join(tmpdir(), 'pirate-test-'))
  return { dir, cache: new MBTiles(join(dir, 'source.mbtiles')) }
}

/** A fake fetch that records concurrency, headers and requested URLs. */
function fakeFetch(opts: { bytes?: number; failFirst?: Set<string>; status?: number } = {}) {
  const calls: string[] = []
  const agents = new Set<string>()
  let inFlight = 0
  let maxInFlight = 0
  const failed = new Set<string>()
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push(url)
    agents.add(new Headers(init?.headers).get('User-Agent') ?? '')
    inFlight++
    maxInFlight = Math.max(maxInFlight, inFlight)
    await new Promise((r) => setTimeout(r, 2))
    inFlight--
    if (opts.failFirst?.has(url) && !failed.has(url)) {
      failed.add(url)
      return new Response('busy', { status: 503 })
    }
    if (opts.status) return new Response('nope', { status: opts.status })
    return new Response(new Uint8Array(opts.bytes ?? 10))
  }) as Fetch
  return { impl, calls, agents, get maxInFlight() { return maxInFlight } }
}

const smallPlan = planFromTiles({ x0: 100, y0: 100, x1: 102, y1: 101 }, 10, 10) // 5 × 4 source tiles

test('downloads every source tile, at most 4 at a time, with the User-Agent', async () => {
  const { dir, cache } = tmp()
  const f = fakeFetch()
  await downloadSource(smallPlan, URL_T, cache, { userAgent: UA, signal: new AbortController().signal, fetchImpl: f.impl })
  assert.equal(f.calls.length, 20)
  assert.ok(f.maxInFlight <= MAX_PARALLEL)
  assert.deepEqual([...f.agents], [UA])
  for (const [z, x, y] of sourceTileList(smallPlan)) assert.ok(cache.has(z, x, y))
  cache.close()
  rmSync(dir, { recursive: true })
})

test('resume skips tiles already stored', async () => {
  const { dir, cache } = tmp()
  cache.put(10, 99, 99, new Uint8Array(5))
  cache.put(10, 100, 99, new Uint8Array(5))
  const f = fakeFetch()
  await downloadSource(smallPlan, URL_T, cache, { userAgent: UA, signal: new AbortController().signal, fetchImpl: f.impl })
  assert.equal(f.calls.length, 18)
  assert.ok(!f.calls.some((u) => u.endsWith('/10/99/99.pbf')))
  cache.close()
  rmSync(dir, { recursive: true })
})

test('retries a 503 once, then succeeds', async () => {
  const { dir, cache } = tmp()
  const f = fakeFetch({ failFirst: new Set(['https://tiles.example/planet/v1/10/100/100.pbf']) })
  await downloadSource(smallPlan, URL_T, cache, { userAgent: UA, signal: new AbortController().signal, fetchImpl: f.impl, retryDelayMs: 1 })
  assert.equal(f.calls.length, 21)
  cache.close()
  rmSync(dir, { recursive: true })
})

test('a 404 fails the download without retrying', async () => {
  const { dir, cache } = tmp()
  const f = fakeFetch({ status: 404 })
  await assert.rejects(
    downloadSource(smallPlan, URL_T, cache, { userAgent: UA, signal: new AbortController().signal, fetchImpl: f.impl, retryDelayMs: 1 }),
    /HTTP 404/
  )
  assert.ok(f.calls.length <= MAX_PARALLEL)
  cache.close()
  rmSync(dir, { recursive: true })
})

test('stops when the byte limit is passed', async () => {
  const { dir, cache } = tmp()
  const f = fakeFetch({ bytes: 1000 })
  await assert.rejects(
    downloadSource(smallPlan, URL_T, cache, { userAgent: UA, signal: new AbortController().signal, fetchImpl: f.impl, maxBytes: 5000 }),
    SourceLimitError
  )
  cache.close()
  rmSync(dir, { recursive: true })
})

test('refuses a plan over the tile limit before fetching anything', async () => {
  const { dir, cache } = tmp()
  const f = fakeFetch()
  const big = planFromTiles({ x0: 0, y0: 0, x1: 99, y1: 99 }, 12, 12)
  await assert.rejects(downloadSource(big, URL_T, cache, { userAgent: UA, signal: new AbortController().signal, fetchImpl: f.impl }), SourceLimitError)
  assert.equal(f.calls.length, 0)
  cache.close()
  rmSync(dir, { recursive: true })
})

test('cancelling stops the download', async () => {
  const { dir, cache } = tmp()
  const f = fakeFetch()
  const ac = new AbortController()
  const p = downloadSource(smallPlan, URL_T, cache, { userAgent: UA, signal: ac.signal, fetchImpl: f.impl })
  ac.abort()
  await assert.rejects(p)
  assert.ok(f.calls.length < 20)
  cache.close()
  rmSync(dir, { recursive: true })
})

test('resolveTileUrl reads the versioned template from the TileJSON', async () => {
  const impl = (async () => new Response(JSON.stringify({ tiles: [URL_T] }))) as Fetch
  assert.equal(await resolveTileUrl(UA, impl), URL_T)
  const bad = (async () => new Response(JSON.stringify({}))) as Fetch
  await assert.rejects(resolveTileUrl(UA, bad))
})
