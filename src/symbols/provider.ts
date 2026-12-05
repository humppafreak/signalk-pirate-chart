// Symbols API resources and lookup for the fantasy symbols.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { scaleFactor, SCALE_DEFAULT, type SymbolGroupInfo, type SymbolSetting } from '../shared/settings'
import { aliasesOf, SYMBOL_GROUPS, SYMBOLS, type SymbolDef } from './catalog'

/** Public (non-/plugins) path: FSK must load these for every user, admin or not. */
export const SYMBOL_ROUTE = '/signalk/pirate-chart/symbols'

/** Per-symbol settings, keyed by symbol id. */
export type SymbolSettings = Record<string, SymbolSetting>

const scaleOf = (s: SymbolSettings, def: SymbolDef): number => s[def.id]?.scale ?? SCALE_DEFAULT
const round = (n: number): number => Math.round(n * 1000) / 1000

export const activeSymbols = (s: SymbolSettings): SymbolDef[] => SYMBOLS.filter((d) => s[d.id]?.enabled === true)

export function symbolResource(def: SymbolDef, version: string, timestamp: string, scale = SCALE_DEFAULT): Record<string, unknown> {
  // The extra scale is applied to the SVG's own size, not to `scale`: Freeboard-SK
  // ignores a provider's scale for some symbols (vessel-self). Anchors are in the
  // SVG's pixels, so they grow with it.
  const f = scaleFactor(scale)
  return {
    uuid: def.uuid,
    alias: aliasesOf(def),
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
  return Object.fromEntries(activeSymbols(s).map((d) => [d.uuid, symbolResource(d, version, timestamp, scaleOf(s, d))]))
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
    symbols: SYMBOLS.filter((d) => d.group === g.id).map((d) => ({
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
export function findSymbol(defs: readonly SymbolDef[], ref: string): SymbolDef | undefined {
  const byUuid = defs.find((d) => d.uuid === ref)
  if (byUuid) return byUuid
  if (ref.includes(':')) return defs.find((d) => aliasesOf(d).includes(ref))
  const matches = defs.filter((d) => aliasesOf(d).some((a) => a.slice(a.indexOf(':') + 1) === ref))
  if (matches.length > 1) throw new AmbiguousSymbolError(`"${ref}" matches more than one symbol`)
  return matches[0]
}

/** The symbol among `defs` that a request for "<id>.svg" names, if any. */
export function symbolForFile(defs: readonly SymbolDef[], file: string): SymbolDef | undefined {
  const m = /^([a-z0-9_-]+)\.svg$/.exec(file)
  return m ? defs.find((d) => d.id === m[1]) : undefined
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
