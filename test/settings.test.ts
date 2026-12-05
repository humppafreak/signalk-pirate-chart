import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, mergeSettings, settingsFrom } from '../src/shared/settings'

test('saved options fall back to defaults when missing or malformed', () => {
  assert.deepEqual(settingsFrom(undefined), DEFAULT_SETTINGS)
  assert.deepEqual(settingsFrom({}), DEFAULT_SETTINGS)
  assert.deepEqual(settingsFrom({ fantasySymbols: 'yes', aisPirateShips: 1, renderWorkers: -2 }), DEFAULT_SETTINGS)
  assert.deepEqual(settingsFrom({ renderWorkers: 2.5 }), DEFAULT_SETTINGS)
  assert.deepEqual(settingsFrom({ fantasySymbols: true, aisPirateShips: true, renderWorkers: 3 }), { fantasySymbols: true, aisPirateShips: true, renderWorkers: 3 })
})

test('a partial update changes only the keys it names', () => {
  const cur = { fantasySymbols: false, aisPirateShips: true, renderWorkers: 2 }
  assert.deepEqual(mergeSettings(cur, { fantasySymbols: true }), { fantasySymbols: true, aisPirateShips: true, renderWorkers: 2 })
  assert.deepEqual(mergeSettings(cur, { renderWorkers: 0, extra: 'ignored' }), { fantasySymbols: false, aisPirateShips: true, renderWorkers: 0 })
  assert.deepEqual(mergeSettings(cur, {}), cur)
  assert.equal(cur.fantasySymbols, false, 'the current settings are not mutated')
})

test('wrong types and out-of-range values are rejected', () => {
  const cur = DEFAULT_SETTINGS
  for (const body of [null, [], 'x', 3]) assert.equal(typeof mergeSettings(cur, body), 'string', JSON.stringify(body))
  for (const body of [{ fantasySymbols: 'true' }, { aisPirateShips: 1 }, { renderWorkers: -1 }, { renderWorkers: 17 }, { renderWorkers: 1.5 }, { renderWorkers: '2' }]) {
    assert.equal(typeof mergeSettings(cur, body), 'string', JSON.stringify(body))
  }
})
