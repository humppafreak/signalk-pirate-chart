import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadImage } from '@napi-rs/canvas'
import { aliasesOf, SETTING_IDS, SYMBOL_GROUPS, SYMBOLS, type SymbolDef } from '../src/symbols/catalog'
import { activeSymbols, AmbiguousSymbolError, findSymbol, listSymbols, scaledSvg, servedAliases, symbolForFile, symbolGroups, symbolsDir, type SymbolSettings } from '../src/symbols/provider'

// The built-in ids Freeboard-SK lets a provider override that this plugin
// replaces (docs/fantasy-symbols-catalog.md §11).
const FSK_OVERRIDE_IDS = new Set([
  'tidalCurrentIndicator-arrow', 'oceanCurrentIndicator-arrow',
  'route-start', 'route-waypoint', 'route-end', 'vessel-self', 'vessel-self-right', 'waypoint', 'anchorage',
  'ais_active', 'ais_passenger', 'ais_cargo', 'ais_tanker', 'ais_fishing', 'ais_special',
  'ais_highspeed', 'ais_other', 'ais_inactive', 'ais_buddy', 'ais_self'
])
const only = (pred: (d: SymbolDef) => boolean, scale = 50): SymbolSettings =>
  Object.fromEntries(SYMBOLS.map((d) => [d.id, { enabled: pred(d), scale, aliases: [] as string[] }]))
const ALL = only(() => true)

test('the catalog has the agreed 20 overrides (one a variant) and 17 picker symbols', () => {
  assert.equal(SYMBOLS.filter((d) => d.override).length, 20)
  assert.deepEqual(SYMBOLS.filter((d) => d.variantOf).map((d) => [d.id, d.variantOf]), [['vessel-self-right', 'vessel-self']])
  assert.equal(SYMBOLS.filter((d) => d.picker).length, 17)
  assert.equal(SYMBOLS.filter((d) => d.group === 'ais').length, 11)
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

test('only enabled symbols are served, one by one', () => {
  assert.equal(activeSymbols({}).length, 0)
  assert.equal(activeSymbols(only(() => false)).length, 0)
  assert.deepEqual(activeSymbols(only((d) => d.id === 'kraken' || d.id === 'ais_cargo')).map((d) => d.id), ['ais_cargo', 'kraken'])
  assert.equal(activeSymbols(ALL).length, 37)
})

test('a variant follows its symbol\'s switch and scale', () => {
  const self = (enabled: boolean, scale: number): SymbolSettings => ({ 'vessel-self': { enabled, scale, aliases: [] } })
  assert.deepEqual(activeSymbols(self(true, 50)).map((d) => d.id), ['vessel-self', 'vessel-self-right'])
  assert.deepEqual(activeSymbols(self(false, 50)), [])
  const list = Object.values(listSymbols(self(true, 100), '1.2.3', 't'))
  const right = list.find((r) => String(r.url).includes('vessel-self-right'))!
  assert.match(String(right.url), /&s=100$/, 'drawn at vessel-self\'s scale')
  assert.deepEqual(right.anchor, [91.12, 83.06], 'its anchor grows with it')
  assert.ok(!SETTING_IDS.includes('vessel-self-right'))
})

test('every symbol belongs to a group, and the page lists each once in catalog order', () => {
  const ids = new Set<string>(SYMBOL_GROUPS.map((g) => g.id))
  assert.ok(SYMBOLS.every((d) => ids.has(d.group)))
  const groups = symbolGroups((id) => `/art/${id}.svg`)
  assert.deepEqual(groups.flatMap((g) => g.symbols.map((s) => s.id)).sort(), [...SETTING_IDS].sort(), 'variants have no entry of their own')
  const end = groups[0].symbols.find((s) => s.id === 'route-end')!
  assert.deepEqual([end.replaces, end.url, end.width, end.height], ['route-end', '/art/route-end.svg', 60.236, 60.236])
  assert.equal(groups[0].symbols.find((s) => s.id === 'kraken')!.replaces, null)
})

test('the scale setting resizes the SVG and its anchor together, and changes the url', () => {
  const end = SYMBOLS.find((d) => d.id === 'route-end')!
  const at = (scale: number) => listSymbols(only((d) => d === end, scale), '1', 't')[end.uuid]
  assert.deepEqual(at(50).anchor, end.anchor)
  assert.equal(at(50).scale, end.scale)
  assert.deepEqual(at(100).anchor, [37, 37])
  assert.deepEqual(at(0).anchor, [9.25, 9.25])
  assert.equal(at(100).scale, end.scale, 'scale is applied to the art, not the resource')
  assert.match(String(at(100).url), /&s=100$/)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="69" viewBox="0 0 20 46" stroke-width="2"><rect width="5" height="5"/></svg>'
  assert.equal(scaledSvg(svg, 50), svg)
  assert.equal(scaledSvg(svg, 100), '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="138" viewBox="0 0 20 46" stroke-width="2"><rect width="5" height="5"/></svg>')
  assert.match(scaledSvg(svg, 0), /^<svg [^>]*width="15" height="34.5" viewBox="0 0 20 46"/)
})

test('resources are keyed by uuid with a server-relative SVG url', () => {
  const list = listSymbols(ALL, '1.2.3', '2026-12-04T00:00:00.000Z')
  for (const [key, r] of Object.entries(list)) {
    assert.equal(r.uuid, key)
    assert.equal(r.mediaType, 'image/svg+xml')
    assert.match(String(r.url), /^\/signalk\/pirate-chart\/symbols\/[a-zA-Z0-9_-]+\.svg\?v=1\.2\.3$/)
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

test('the SVG route serves only the given symbols, by exact file name', () => {
  const active = activeSymbols(ALL)
  assert.equal(symbolForFile(active, 'route-end.svg')?.id, 'route-end')
  assert.equal(symbolForFile(activeSymbols(only((d) => d.group === 'ais')), 'route-end.svg'), undefined)
  assert.equal(symbolForFile(active, 'ais_other.svg')?.id, 'ais_other')
  for (const bad of ['ROUTE-END.svg', 'route-end.png', '../package.json', 'route-end.svg/x', '.svg']) assert.equal(symbolForFile(active, bad), undefined, bad)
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

test('user aliases are published on their symbol and win over a catalog alias', () => {
  const s = only((d) => ['message-bottle', 'anchorage', 'vessel-self', 'kraken'].includes(d.id))
  s['message-bottle'].aliases = ['fsk:real-port', 'fsk:anchorage']
  s['vessel-self'].aliases = ['fsk:ais_buddy']
  const list = listSymbols(s, '1.2.3', 't')
  const alias = (id: string): string[] => list[SYMBOLS.find((d) => d.id === id)!.uuid].alias as string[]
  assert.deepEqual(alias('message-bottle'), ['pirate:message-bottle', 'custom:pirate-message-bottle', 'fsk:real-port', 'fsk:anchorage'])
  assert.deepEqual(alias('anchorage'), ['pirate:anchorage'], 'the anchor gives fsk:anchorage up to the bottle')
  assert.deepEqual(alias('vessel-self'), ['pirate:vessel-self', 'fsk:vessel-self', 'fsk:ais_buddy'], 'vessel-self may have aliases too')
  assert.deepEqual(alias('vessel-self-right'), ['pirate:vessel-self-right', 'fsk:vessel-self-right'], 'not its variant')
  const served = activeSymbols(s)
  assert.equal(findSymbol(served, 'fsk:real-port', servedAliases(s, served))?.id, 'message-bottle')
  assert.equal(findSymbol(served, 'fsk:anchorage', servedAliases(s, served))?.id, 'message-bottle')
  s['message-bottle'].enabled = false
  const off = listSymbols(s, '1.2.3', 't')
  assert.ok(!Object.values(off).some((r) => (r.alias as string[]).includes('fsk:real-port')), 'a switched-off symbol serves no alias')
  assert.deepEqual(off[SYMBOLS.find((d) => d.id === 'anchorage')!.uuid].alias, ['pirate:anchorage', 'fsk:anchorage'], 'and takes none away')
})
