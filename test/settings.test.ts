import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeSettings, scaleFactor, servedSymbols, settingsFrom, type PluginSettings } from '../src/shared/settings'

const IDS = ['route-end', 'kraken']
const OFF = { enabled: false, scale: 50 }
const ON = { enabled: true, scale: 50 }

test('saved options fall back to defaults, one entry per catalog id', () => {
  const defaults = { useFantasySymbols: false, renderWorkers: 0, symbols: { 'route-end': ON, kraken: ON } }
  assert.deepEqual(settingsFrom(undefined, IDS), defaults, 'every symbol on, the master switch off')
  assert.deepEqual(settingsFrom({ renderWorkers: -2, symbols: [] }, IDS), defaults)
  assert.deepEqual(settingsFrom({ useFantasySymbols: false, renderWorkers: 2.5, symbols: { kraken: { enabled: 'yes', scale: 101 } } }, IDS), defaults)
  assert.deepEqual(
    settingsFrom({ useFantasySymbols: true, renderWorkers: 3, symbols: { kraken: { enabled: false, scale: 80 }, gone: { enabled: true, scale: 50 } } }, IDS),
    { useFantasySymbols: true, renderWorkers: 3, symbols: { 'route-end': ON, kraken: { enabled: false, scale: 80 } } },
    'a symbol the saved settings do not name yet (a new one) starts on'
  )
})

test('a partial update changes only what it names', () => {
  const cur: PluginSettings = { useFantasySymbols: true, renderWorkers: 2, symbols: { 'route-end': OFF, kraken: { enabled: true, scale: 70 } } }
  assert.deepEqual(mergeSettings(cur, { symbols: { 'route-end': { enabled: true } } }), {
    useFantasySymbols: true,
    renderWorkers: 2,
    symbols: { 'route-end': { enabled: true, scale: 50 }, kraken: { enabled: true, scale: 70 } }
  })
  assert.deepEqual(mergeSettings(cur, { symbols: { kraken: { scale: 0 } }, renderWorkers: 0, extra: 'ignored' }), {
    useFantasySymbols: true,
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
    { symbols: { kraken: { scale: 2.5 } } }, { symbols: { kraken: { scale: '50' } } },
    { useFantasySymbols: 'false' }, { useFantasySymbols: 0 }, { useFantasySymbols: null }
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

test('Use Fantasy Symbols is off unless saved on, and off serves no symbol at all', () => {
  assert.equal(settingsFrom({}, IDS).useFantasySymbols, false, 'a new install serves nothing')
  assert.equal(settingsFrom({ useFantasySymbols: 'no' }, IDS).useFantasySymbols, false)
  const v090 = settingsFrom({ renderWorkers: 0, symbols: { 'route-end': OFF, kraken: { enabled: true, scale: 80 } } }, IDS)
  assert.equal(v090.useFantasySymbols, true, 'settings saved before the switch existed keep their symbols')
  assert.deepEqual(servedSymbols(v090), { 'route-end': OFF, kraken: { enabled: true, scale: 80 } })
  assert.deepEqual(servedSymbols(settingsFrom({}, IDS)), {})
  const on = settingsFrom({ useFantasySymbols: true, symbols: { 'route-end': OFF, kraken: { enabled: true, scale: 80 } } }, IDS)
  assert.deepEqual(servedSymbols(on), on.symbols)
  const off = mergeSettings(on, { useFantasySymbols: false }) as PluginSettings
  assert.equal(off.useFantasySymbols, false)
  assert.deepEqual(servedSymbols(off), {}, 'nothing is served, even the switched-on kraken')
  assert.deepEqual(off.symbols, on.symbols, 'each symbol keeps its own setting')
  assert.equal(settingsFrom(off, IDS).useFantasySymbols, false, 'off survives a save and reload')
  assert.deepEqual(servedSymbols(mergeSettings(off, { useFantasySymbols: true }) as PluginSettings), on.symbols)
})
