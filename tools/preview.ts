// Dev tool: render a source MBTiles' plan at one zoom into a single PNG mosaic.
// node .test-build/tools/preview.js <source.mbtiles> <z> <out.png> [seed]
import { writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { planFromTiles } from '../src/shared/grid'
import { TileRenderer } from '../src/render/renderer'

async function main(): Promise<void> {
  const [file, zArg, out, seedArg] = process.argv.slice(2)
  const db = new DatabaseSync(file, { readOnly: true })
  const meta = JSON.parse((db.prepare("SELECT value FROM metadata WHERE name = 'plan'").get() as { value: string }).value)
  db.close()
  const plan = planFromTiles(meta.tiles, meta.minzoom, meta.maxzoom)
  const z = Number(zArg)
  const r = new TileRenderer({ sourceFile: file, blocks: plan.blocks, minzoom: plan.minzoom, maxzoom: plan.maxzoom, seed: Number(seedArg ?? 1) })
  const set = plan.zooms.find((p) => p.z === z)!.render
  const range = set.bbox
  const cols = range.x1 - range.x0 + 1, rows = range.y1 - range.y0 + 1
  const m = createCanvas(cols * 256, rows * 256)
  const t0 = Date.now()
  for (const [x, y] of set) m.getContext('2d').drawImage(await loadImage(r.renderTile(z, x, y)), (x - range.x0) * 256, (y - range.y0) * 256)
  writeFileSync(out, m.toBuffer('image/png'))
  console.log(`${set.size} tiles at z${z} in ${Date.now() - t0} ms → ${out}`)
}
void main()
