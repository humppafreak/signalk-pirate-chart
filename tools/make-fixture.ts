// One-off: fetch the small real-data fixture the renderer tests use.
// Run: npx tsc -p tsconfig.test.json && node .test-build/tools/make-fixture.js
import { rmSync, existsSync } from 'node:fs'
import { MBTiles } from '../src/mbtiles'
import { planFromTiles, snapRect } from '../src/shared/grid'
import { downloadSource, resolveTileUrl } from '../src/source/openfreemap'

const FILE = 'test/fixtures/big-pine-z12.mbtiles'
const UA = 'signalk-pirate-chart/fixture (+https://github.com/joelkoz/signalk-pirate-chart)'

async function main(): Promise<void> {
  // Big Pine Key and Pine Channel: a 2 × 2 tile chart at z12, plus the ring.
  const tiles = snapRect({ west: -81.42, south: 24.62, east: -81.36, north: 24.70 }, 12)
  const plan = planFromTiles(tiles, 12, 12)
  if (existsSync(FILE)) rmSync(FILE)
  const cache = new MBTiles(FILE)
  const url = await resolveTileUrl(UA)
  await downloadSource(plan, url, cache, { userAgent: UA, signal: new AbortController().signal })
  cache.setMetadata({ format: 'pbf', attribution: '© OpenMapTiles © OpenStreetMap contributors (ODbL) via OpenFreeMap', plan: JSON.stringify({ tiles, minzoom: 12, maxzoom: 12 }) })
  cache.close()
  console.log('render range', plan.zooms[0].render.bbox, 'source tiles', plan.sourceTotal, '→', FILE)
}
void main()
