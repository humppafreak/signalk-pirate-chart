import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_SOURCE_TILES,
  blocksAtZoom,
  blocksFromRange,
  blocksInRect,
  planFromBlocks,
  planFromTiles,
  renderSet,
  snapRect,
  snapZoomFor,
  tmsRow,
  isValidZoomRange,
  lonToTileX,
  latToTileY,
  tileXToLon,
  tileYToLat,
  type Block,
  type LonLatRect
} from '../src/shared/grid'

const planFromRect = (rect: LonLatRect, min: number, max: number) => planFromTiles(snapRect(rect, snapZoomFor(min, max)), min, max)

const KEYS = { west: -82.4, south: 24.3, east: -80.05, north: 25.45 }

test('lon/lat and tile coordinates round-trip', () => {
  for (const z of [5, 9, 14]) {
    assert.ok(Math.abs(tileXToLon(lonToTileX(-81.4, z), z) + 81.4) < 1e-9)
    assert.ok(Math.abs(tileYToLat(latToTileY(24.6, z), z) - 24.6) < 1e-9)
  }
})

test('snapZoom is two levels below max, never below min', () => {
  assert.equal(snapZoomFor(9, 13), 11)
  assert.equal(snapZoomFor(9, 10), 9)
  assert.equal(snapZoomFor(12, 12), 12)
})

test('snapping goes outward and covers the rectangle', () => {
  const r = snapRect(KEYS, 11)
  assert.deepEqual(r, { x0: 555, y0: 874, x1: 568, y1: 881 })
  const p = planFromTiles(r, 9, 13)
  const [w, s, e, n] = p.bounds
  assert.ok(w <= KEYS.west && s <= KEYS.south && e >= KEYS.east && n >= KEYS.north)
})

test('an edge exactly on a grid line does not add a tile', () => {
  const r = snapRect({ west: tileXToLon(10, 6), east: tileXToLon(12, 6), north: tileYToLat(20, 6), south: tileYToLat(22, 6) }, 6)
  assert.deepEqual(r, { x0: 10, y0: 20, x1: 11, y1: 21 })
})

test('detail levels nest exactly; overview levels cover', () => {
  const blocks = blocksFromRange({ x0: 555, y0: 874, x1: 568, y1: 881 })
  const fine = renderSet(blocks, 11, 13)
  assert.deepEqual(fine.bbox, { x0: 2220, y0: 3496, x1: 2275, y1: 3527 })
  assert.equal(fine.size, 56 * 32)
  const coarse = renderSet(blocks, 11, 9)
  assert.deepEqual(coarse.bbox, { x0: 138, y0: 218, x1: 142, y1: 220 })
  assert.equal(coarse.size, 15)
})

// The table in REQUIREMENTS §4.3.
for (const [min, max, src, ren] of [
  [9, 12, 887, 687],
  [9, 13, 2767, 2399],
  [7, 13, 2803, 2409],
  [9, 14, 9689, 8979]
]) {
  test(`Florida Keys ${min}–${max}: ${src} source, ${ren} rendered`, () => {
    const p = planFromRect(KEYS, min, max)
    assert.equal(p.sourceTotal, src)
    assert.equal(p.renderTotal, ren)
    assert.equal(p.withinBudget, src <= MAX_SOURCE_TILES)
  })
}

test('budget boundary: 3,000 fits, 3,001 does not', () => {
  // One zoom, a cols × rows range whose ring makes (cols+2)(rows+2) tiles.
  const at = (cols: number, rows: number) => planFromTiles({ x0: 100, y0: 100, x1: 100 + cols - 1, y1: 100 + rows - 1 }, 12, 12)
  assert.equal(at(48, 58).sourceTotal, 3000)
  assert.equal(at(48, 58).withinBudget, true)
  const over = planFromTiles({ x0: 100, y0: 100, x1: 100 + 2999 - 1, y1: 100 }, 12, 12)
  assert.equal(over.sourceTotal, 3001 * 3)
  assert.equal(over.withinBudget, false)
})

test('ring is clamped at the world edge', () => {
  const p = planFromTiles({ x0: 0, y0: 0, x1: 0, y1: 0 }, 5, 5)
  assert.deepEqual(p.zooms[0].source.bbox, { x0: 0, y0: 0, x1: 1, y1: 1 })
  assert.equal(p.zooms[0].sourceCount, 4)
})

test('TMS row flip', () => {
  assert.equal(tmsRow(0, 0), 0)
  assert.equal(tmsRow(10, 0), 1023)
  assert.equal(tmsRow(10, 1023), 0)
})

test('zoom range validation', () => {
  assert.equal(isValidZoomRange(9, 13), true)
  assert.equal(isValidZoomRange(4, 13), false)
  assert.equal(isValidZoomRange(9, 15), false)
  assert.equal(isValidZoomRange(12, 9), false)
  assert.equal(isValidZoomRange(9.5, 12), false)
})

test('an L-shaped area renders and downloads only around its own blocks', () => {
  // Three blocks of a 2x2 square at one zoom: the missing corner is not drawn.
  const l: Block[] = [[100, 100], [101, 100], [100, 101]]
  const plan = planFromBlocks(l, 12, 12)
  const zp = plan.zooms[0]
  assert.equal(zp.renderCount, 3)
  assert.ok(!zp.render.has(101, 101))
  // The ring of the 2x2 square is 16 tiles; the L's ring lacks only its far corner.
  assert.equal(zp.sourceCount, 15)
  assert.ok(!zp.source.has(102, 102))
  assert.deepEqual(plan.bounds, planFromTiles({ x0: 100, y0: 100, x1: 101, y1: 101 }, 12, 12).bounds)
})

test('a chain of blocks costs far less than its bounding rectangle', () => {
  const diagonal: Block[] = Array.from({ length: 10 }, (_, i) => [1000 + i, 1000 + i] as Block)
  const chain = planFromBlocks(diagonal, 9, 13)
  const box = planFromTiles({ x0: 1000, y0: 1000, x1: 1009, y1: 1009 }, 9, 13)
  assert.ok(chain.sourceTotal < box.sourceTotal / 4, `${chain.sourceTotal} vs ${box.sourceTotal}`)
})

test('blocks are sorted and unique; no blocks is never within budget', () => {
  assert.deepEqual(planFromBlocks([[3, 2], [1, 2], [3, 2], [0, 5]], 12, 12).blocks, [[1, 2], [3, 2], [0, 5]])
  assert.equal(planFromBlocks([], 12, 12).withinBudget, false)
})

test('blocks move between snap zooms: split to children, merge to parents', () => {
  assert.deepEqual(blocksAtZoom([[5, 7]], 10, 11), [[10, 14], [11, 14], [10, 15], [11, 15]])
  assert.deepEqual(blocksAtZoom([[10, 14], [11, 15], [12, 14]], 11, 10), [[5, 7], [6, 7]])
  assert.deepEqual(blocksAtZoom(blocksAtZoom([[5, 7], [9, 2]], 10, 12), 12, 10), [[9, 2], [5, 7]])
})

test('Select area adds every block a rectangle touches', () => {
  const r = { west: tileXToLon(10.5, 6), east: tileXToLon(12.2, 6), north: tileYToLat(20.1, 6), south: tileYToLat(20.9, 6) }
  assert.deepEqual(blocksInRect(r, 6), [[10, 20], [11, 20], [12, 20]])
})
