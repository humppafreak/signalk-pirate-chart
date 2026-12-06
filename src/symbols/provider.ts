// Symbols API resources and lookup for the fantasy symbols.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { scaleFactor, SCALE_DEFAULT, type SymbolGroupInfo, type SymbolSetting } from '../shared/settings'
import { aliasesOf, settingIdOf, SYMBOL_GROUPS, SYMBOLS, type SymbolDef } from './catalog'

/** Public (non-/plugins) path: FSK must load these for every user, admin or not. */
export const SYMBOL_ROUTE = '/signalk/pirate-chart/symbols'

/** Per-symbol settings, keyed by symbol id. */
export type SymbolSettings = Record<string, SymbolSetting>

const scaleOf = (s: SymbolSettings, def: SymbolDef): number => s[settingIdOf(def)]?.scale ?? SCALE_DEFAULT
const round = (n: number): number => Math.round(n * 1000) / 1000

export const activeSymbols = (s: SymbolSettings): SymbolDef[] => SYMBOLS.filter((d) => s[settingIdOf(d)]?.enabled === true)

/**
 * The aliases each served symbol is published under: its catalog aliases plus the
 * ones the user added. A user's alias wins: another served symbol that has the
 * same alias in the catalog is published without it, so Freeboard-SK, which keeps
 * the first symbol it sees for an alias, draws the user's choice. A variant has
 * no aliases of its own (it shares its symbol's setting).
 */
export function servedAliases(s: SymbolSettings, defs: readonly SymbolDef[] = activeSymbols(s)): (def: SymbolDef) => string[] {
  const own = (d: SymbolDef): string[] => (d.variantOf ? [] : (s[d.id]?.aliases ?? []))
  const claimed = new Set(defs.flatMap(own))
  return (d) => [...new Set([...aliasesOf(d).filter((a) => !claimed.has(a) || own(d).includes(a)), ...own(d)])]
}

export function symbolResource(def: SymbolDef, version: string, timestamp: string, scale = SCALE_DEFAULT, aliases = aliasesOf(def)): Record<string, unknown> {
  // The extra scale is applied to the SVG's own size, not to `scale`: Freeboard-SK
  // ignores a provider's scale for some symbols (vessel-self). Anchors are in the
  // SVG's pixels, so they grow with it.
  const f = scaleFactor(scale)
  return {
    uuid: def.uuid,
    alias: aliases,
    name: def.name,
    description: def.description,
    mediaType: 'image/svg+xml',
    // The version query lets a plugin upgrade with new art bypass cached copies.
    // The scale query changes the URL when the size does, so no stale copy is drawn.
    url: `${SYMBOL_ROUTE}/${def.id}.svg?v=${encodeURIComponent(version)}${scale === SCALE_DEFAULT ? '' : `&s=${scale}`}`,
    roles: def.roles,
    tags: ['pirate', 'fantasy'],
    scale: def.scale,
    anchor: def.anchor.map((a) => round(a * f)),
    timestamp,
    ...(def.gpxSym ? { gpxSym: def.gpxSym } : {})
  }
}

export function listSymbols(s: SymbolSettings, version: string, timestamp: string): Record<string, Record<string, unknown>> {
  const active = activeSymbols(s)
  const aliases = servedAliases(s, active)
  return Object.fromEntries(active.map((d) => [d.uuid, symbolResource(d, version, timestamp, scaleOf(s, d), aliases(d))]))
}

/** Resize an SVG by rewriting its root element's width and height (the viewBox keeps the drawing). */
export function scaledSvg(svg: string, scale: number): string {
  if (scale === SCALE_DEFAULT) return svg
  const f = scaleFactor(scale)
  return svg.replace(/<svg\b[^>]*>/, (tag) =>
    tag.replace(/(\s)(width|height)="([\d.]+)"/g, (_m, sp: string, attr: string, v: string) => `${sp}${attr}="${round(Number(v) * f)}"`)
  )
}

/** The catalog grouped for the configuration page; `artUrl` maps an id to its unscaled art. */
export function symbolGroups(artUrl: (id: string) => string): SymbolGroupInfo[] {
  return SYMBOL_GROUPS.map((g) => ({
    id: g.id,
    title: g.title,
    description: g.description,
    symbols: SYMBOLS.filter((d) => d.group === g.id && !d.variantOf).map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      replaces: d.override ? d.id : null,
      url: artUrl(d.id),
      width: round(d.size[0] * d.scale),
      height: round(d.size[1] * d.scale)
    }))
  }))
}

export class AmbiguousSymbolError extends Error {}

/**
 * Resolve a uuid, a qualified alias (namespace:id) or a bare id among the
 * given symbols. A bare id must match exactly one symbol.
 */
export function findSymbol(defs: readonly SymbolDef[], ref: string, aliasesFor: (def: SymbolDef) => string[] = aliasesOf): SymbolDef | undefined {
  const byUuid = defs.find((d) => d.uuid === ref)
  if (byUuid) return byUuid
  if (ref.includes(':')) return defs.find((d) => aliasesFor(d).includes(ref))
  const matches = defs.filter((d) => aliasesFor(d).some((a) => a.slice(a.indexOf(':') + 1) === ref))
  if (matches.length > 1) throw new AmbiguousSymbolError(`"${ref}" matches more than one symbol`)
  return matches[0]
}

/** The symbol among `defs` that a request for "<id>.svg" names, if any. */
export function symbolForFile(defs: readonly SymbolDef[], file: string): SymbolDef | undefined {
  return defs.find((d) => file === d.id + '.svg')
}

let dirCache: string | undefined
/** assets/symbols at the package root (compiled code lives one or two levels deeper). */
export function symbolsDir(): string {
  if (!dirCache) {
    const candidates = [join(__dirname, '..', '..', 'assets', 'symbols'), join(__dirname, '..', '..', '..', 'assets', 'symbols')]
    dirCache = candidates.find((d) => existsSync(d)) ?? candidates[0]
  }
  return dirCache
}
