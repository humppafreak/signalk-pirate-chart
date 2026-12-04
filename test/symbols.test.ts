import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadImage } from '@napi-rs/canvas'
import { aliasesOf, SYMBOLS, type SymbolDef } from '../src/symbols/catalog'
import { activeSymbols, AmbiguousSymbolError, findSymbol, listSymbols, symbolForFile, symbolsDir } from '../src/symbols/provider'

// The built-in ids Freeboard-SK lets a provider override that this plugin
// replaces (docs/fantasy-symbols-catalog.md §11).
const FSK_OVERRIDE_IDS = new Set([
  'route-start', 'route-waypoint', 'route-end', 'vessel-self', 'waypoint', 'anchorage',
  'ais_active', 'ais_passenger', 'ais_cargo', 'ais_tanker', 'ais_fishing', 'ais_special',
  'ais_highspeed', 'ais_other', 'ais_inactive', 'ais_buddy', 'ais_self'
])
const ALL = { fantasy: true, ais: true }

test('the catalog has the agreed 17 overrides and 14 picker symbols', () => {
  assert.equal(SYMBOLS.filter((d) => d.override).length, 17)
  assert.equal(SYMBOLS.filter((d) => d.picker).length, 14)
  assert.equal(SYMBOLS.filter((d) => d.switch === 'ais').length, 11)
  assert.ok(SYMBOLS.every((d) => d.override !== d.picker))
})

test('ids and UUIDs are unique; UUIDs are well formed', () => {
  assert.equal(new Set(SYMBOLS.map((d) => d.uuid)).size, SYMBOLS.length)
  assert.equal(new Set(SYMBOLS.map((d) => d.id)).size, SYMBOLS.length)
  for (const d of SYMBOLS) assert.match(d.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('every fsk: alias names a Freeboard override id; picker aliases use custom:pirate-', () => {
  for (const d of SYMBOLS) {
    const aliases = aliasesOf(d)
    assert.equal(aliases[0], `pirate:${d.id}`)
    for (const a of aliases.filter((x) => x.startsWith('fsk:'))) assert.ok(FSK_OVERRIDE_IDS.has(a.slice(4)), a)
    if (d.picker) assert.ok(aliases.includes(`custom:pirate-${d.id}`))
    else assert.ok(!aliases.some((a) => a.startsWith('custom:')))
  }
})

test('each switch serves only its own symbols', () => {
  assert.equal(activeSymbols({ fantasy: false, ais: false }).length, 0)
  assert.equal(activeSymbols({ fantasy: true, ais: false }).length, 20)
  assert.ok(activeSymbols({ fantasy: false, ais: true }).every((d) => d.id.startsWith('ais_')))
  assert.equal(activeSymbols(ALL).length, 31)
})

test('resources are keyed by uuid with a server-relative SVG url', () => {
  const list = listSymbols(ALL, '1.2.3', '2026-12-04T00:00:00.000Z')
  for (const [key, r] of Object.entries(list)) {
    assert.equal(r.uuid, key)
    assert.equal(r.mediaType, 'image/svg+xml')
    assert.match(String(r.url), /^\/signalk\/pirate-chart\/symbols\/[a-z0-9_-]+\.svg\?v=1\.2\.3$/)
    assert.ok(Array.isArray(r.anchor))
  }
  assert.equal(list['ff4d46e7-438e-45bf-82a3-bf9db69b344f'].gpxSym, 'Skull and Crossbones')
})

test('lookup by uuid, qualified alias and unique bare id', () => {
  const end = SYMBOLS.find((d) => d.id === 'route-end')!
  assert.equal(findSymbol(SYMBOLS, end.uuid), end)
  assert.equal(findSymbol(SYMBOLS, 'fsk:route-end'), end)
  assert.equal(findSymbol(SYMBOLS, 'pirate:route-end'), end)
  assert.equal(findSymbol(SYMBOLS, 'route-end'), end)
  assert.equal(findSymbol(SYMBOLS, 'custom:pirate-kraken')?.id, 'kraken')
  assert.equal(findSymbol(SYMBOLS, 'kraken')?.id, 'kraken')
  assert.equal(findSymbol(SYMBOLS, 'fsk:kraken'), undefined)
  assert.equal(findSymbol(SYMBOLS, 'nope'), undefined)
  const twin: SymbolDef = { ...end, uuid: '00000000-0000-4000-8000-000000000000' }
  assert.throws(() => findSymbol([end, twin], 'route-end'), AmbiguousSymbolError)
})

test('the SVG route serves only active symbols, by exact file name', () => {
  assert.equal(symbolForFile(ALL, 'route-end.svg')?.id, 'route-end')
  assert.equal(symbolForFile({ fantasy: false, ais: true }, 'route-end.svg'), undefined)
  assert.equal(symbolForFile(ALL, 'ais_other.svg')?.id, 'ais_other')
  for (const bad of ['ROUTE-END.svg', 'route-end.png', '../package.json', 'route-end.svg/x', '.svg']) assert.equal(symbolForFile(ALL, bad), undefined, bad)
})

test('every SVG exists, decodes at its declared size, and holds its anchor', async () => {
  const files = new Set(readdirSync(symbolsDir()))
  for (const d of SYMBOLS) {
    const file = `${d.id}.svg`
    assert.ok(files.delete(file), `missing ${file}`)
    const text = readFileSync(join(symbolsDir(), file), 'utf8')
    assert.match(text, new RegExp(`width="${d.size[0]}" height="${d.size[1]}" viewBox="0 0 \\d+ \\d+"`), file)
    const img = await loadImage(Buffer.from(text))
    assert.deepEqual([img.width, img.height], d.size, file)
    assert.ok(d.anchor[0] >= 0 && d.anchor[0] <= d.size[0] && d.anchor[1] >= 0 && d.anchor[1] <= d.size[1], `${file} anchor`)
  }
  assert.deepEqual([...files], [], 'SVGs with no catalog entry')
})
