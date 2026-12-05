import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeSettings, scaleFactor, settingsFrom, type PluginSettings } from '../src/shared/settings'

const IDS = ['route-end', 'kraken']
const OFF = { enabled: false, scale: 50 }

test('saved options fall back to defaults, one entry per catalog id', () => {
  const defaults = { renderWorkers: 0, symbols: { 'route-end': OFF, kraken: OFF } }
  assert.deepEqual(settingsFrom(undefined, IDS), defaults)
  assert.deepEqual(settingsFrom({ renderWorkers: -2, symbols: [] }, IDS), defaults)
  assert.deepEqual(settingsFrom({ renderWorkers: 2.5, symbols: { kraken: { enabled: 'yes', scale: 101 } } }, IDS), defaults)
  assert.deepEqual(
    settingsFrom({ renderWorkers: 3, symbols: { kraken: { enabled: true, scale: 80 }, gone: { enabled: true, scale: 50 } } }, IDS),
    { renderWorkers: 3, symbols: { 'route-end': OFF, kraken: { enabled: true, scale: 80 } } }
  )
})

test('a partial update changes only what it names', () => {
  const cur: PluginSettings = { renderWorkers: 2, symbols: { 'route-end': OFF, kraken: { enabled: true, scale: 70 } } }
  assert.deepEqual(mergeSettings(cur, { symbols: { 'route-end': { enabled: true } } }), {
    renderWorkers: 2,
    symbols: { 'route-end': { enabled: true, scale: 50 }, kraken: { enabled: true, scale: 70 } }
  })
  assert.deepEqual(mergeSettings(cur, { symbols: { kraken: { scale: 0 } }, renderWorkers: 0, extra: 'ignored' }), {
    renderWorkers: 0,
    symbols: { 'route-end': OFF, kraken: { enabled: true, scale: 0 } }
  })
  assert.deepEqual(mergeSettings(cur, {}), cur)
  assert.equal(cur.symbols.kraken.scale, 70, 'the current settings are not mutated')
})

test('wrong types, unknown symbols and out-of-range values are rejected', () => {
  const cur = settingsFrom({}, IDS)
  for (const body of [null, [], 'x', 3]) assert.equal(typeof mergeSettings(cur, body), 'string', JSON.stringify(body))
  for (const body of [
    { renderWorkers: -1 }, { renderWorkers: 17 }, { renderWorkers: 1.5 }, { renderWorkers: '2' },
    { symbols: [] }, { symbols: { nope: { enabled: true } } }, { symbols: { kraken: true } },
    { symbols: { kraken: { enabled: 1 } } }, { symbols: { kraken: { scale: -1 } } }, { symbols: { kraken: { scale: 101 } } },
    { symbols: { kraken: { scale: 2.5 } } }, { symbols: { kraken: { scale: '50' } } }
  ]) {
    assert.equal(typeof mergeSettings(cur, body), 'string', JSON.stringify(body))
  }
})

test('scale 0, 50 and 100 mean half, the same and double', () => {
  assert.equal(scaleFactor(0), 0.5)
  assert.equal(scaleFactor(50), 1)
  assert.equal(scaleFactor(100), 2)
  assert.ok(scaleFactor(25) > 0.5 && scaleFactor(25) < 1)
})
