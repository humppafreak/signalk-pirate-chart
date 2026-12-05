import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_SOURCE_TILES,
  planFromRect,
  planFromTiles,
  rangeAtZoom,
  rectInside,
  snapRect,
  snapZoomFor,
  tmsRow,
  isValidZoomRange,
  lonToTileX,
  latToTileY,
  tileXToLon,
  tileYToLat
} from '../src/shared/grid'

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
  const snapped = { x0: 555, y0: 874, x1: 568, y1: 881 }
  assert.deepEqual(rangeAtZoom(snapped, 11, 13), { x0: 2220, y0: 3496, x1: 2275, y1: 3527 })
  assert.deepEqual(rangeAtZoom(snapped, 11, 9), { x0: 138, y0: 218, x1: 142, y1: 220 })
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
  assert.deepEqual(p.zooms[0].source, { x0: 0, y0: 0, x1: 1, y1: 1 })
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

test('an edited chart reopens on the same tiles: snapping rectInside(bounds) is stable', () => {
  for (const [min, max] of [[9, 13], [5, 5], [12, 14], [10, 11]]) {
    const plan = planFromRect(KEYS, min, max)
    assert.deepEqual(planFromRect(rectInside(plan.bounds), min, max).tiles, plan.tiles, `${min}-${max}`)
  }
})
