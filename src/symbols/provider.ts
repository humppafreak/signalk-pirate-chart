// Symbols API resources and lookup for the fantasy symbols.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { aliasesOf, SYMBOLS, type SymbolDef, type SymbolSwitch } from './catalog'

/** Public (non-/plugins) path: FSK must load these for every user, admin or not. */
export const SYMBOL_ROUTE = '/signalk/pirate-chart/symbols'

export type Switches = Record<SymbolSwitch, boolean>

export const activeSymbols = (sw: Switches): SymbolDef[] => SYMBOLS.filter((d) => sw[d.switch])

export function symbolResource(def: SymbolDef, version: string, timestamp: string): Record<string, unknown> {
  return {
    uuid: def.uuid,
    alias: aliasesOf(def),
    name: def.name,
    description: def.description,
    mediaType: 'image/svg+xml',
    // The version query lets a plugin upgrade with new art bypass cached copies.
    url: `${SYMBOL_ROUTE}/${def.id}.svg?v=${encodeURIComponent(version)}`,
    roles: def.roles,
    tags: ['pirate', 'fantasy'],
    scale: def.scale,
    anchor: def.anchor,
    timestamp,
    ...(def.gpxSym ? { gpxSym: def.gpxSym } : {})
  }
}

export function listSymbols(sw: Switches, version: string, timestamp: string): Record<string, Record<string, unknown>> {
  return Object.fromEntries(activeSymbols(sw).map((d) => [d.uuid, symbolResource(d, version, timestamp)]))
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

/** The active symbol a request for "<id>.svg" names, if any. */
export function symbolForFile(sw: Switches, file: string): SymbolDef | undefined {
  const m = /^([a-z0-9_-]+)\.svg$/.exec(file)
  return m ? activeSymbols(sw).find((d) => d.id === m[1]) : undefined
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
