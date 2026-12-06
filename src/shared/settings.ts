// Plugin settings: the model, defaults and validation shared by the server's
// settings API and the web app's configuration page.

export interface SymbolSetting {
  /** Served to Freeboard-SK. */
  enabled: boolean
  /** Extra size, 0–100: 50 keeps the catalog size, 100 doubles it, 0 halves it. */
  scale: number
}

export interface PluginSettings {
  /** Master switch: when false no symbol is served, whatever its own switch says. */
  useFantasySymbols: boolean
  renderWorkers: number
  /** One entry per catalog symbol id. */
  symbols: Record<string, SymbolSetting>
}

export const MAX_RENDER_WORKERS = 16
export const SCALE_MIN = 0
export const SCALE_MAX = 100
export const SCALE_DEFAULT = 50
export const DEFAULT_SYMBOL: SymbolSetting = { enabled: true, scale: SCALE_DEFAULT }

export const RENDER_WORKERS_TEXT = {
  title: 'Render threads',
  description: 'Worker threads used to draw charts. 0 = automatic (one less than the number of CPU cores, at most 4).'
} as const

export const USE_FANTASY_SYMBOLS_TEXT = {
  title: 'Use Fantasy Symbols',
  description: 'Turn off to stop serving every fantasy symbol at once, keeping each symbol’s own setting for when you turn it back on.'
} as const

/**
 * The size multiplier for a scale setting. Exponential, so each step looks the
 * same size change: 0 → ½, 50 → 1, 100 → 2.
 */
export const scaleFactor = (scale: number): number => 2 ** ((scale - SCALE_DEFAULT) / (SCALE_MAX - SCALE_DEFAULT))

/** The symbol settings Freeboard-SK is served: none while Use Fantasy Symbols is off. */
export const servedSymbols = (s: PluginSettings): Record<string, SymbolSetting> => (s.useFantasySymbols ? s.symbols : {})

const isWorkers = (w: unknown): w is number => Number.isInteger(w) && (w as number) >= 0 && (w as number) <= MAX_RENDER_WORKERS
const isScale = (s: unknown): s is number => Number.isInteger(s) && (s as number) >= SCALE_MIN && (s as number) <= SCALE_MAX
const isObject = (o: unknown): o is Record<string, unknown> => typeof o === 'object' && o !== null && !Array.isArray(o)

/**
 * Saved plugin options, with an entry for every symbol id and defaults for
 * anything missing or malformed. Entries for ids no longer in the catalog are dropped.
 * Defaults: every symbol switched on, with Use Fantasy Symbols off, so a new
 * install serves nothing until the master switch (or Pirate Mode) turns it on.
 */
export function settingsFrom(options: unknown, symbolIds: readonly string[]): PluginSettings {
  const o = isObject(options) ? options : {}
  const saved = isObject(o.symbols) ? o.symbols : {}
  const symbols: Record<string, SymbolSetting> = {}
  for (const id of symbolIds) {
    const s = isObject(saved[id]) ? saved[id] : {}
    symbols[id] = {
      enabled: typeof s.enabled === 'boolean' ? s.enabled : DEFAULT_SYMBOL.enabled,
      scale: isScale(s.scale) ? s.scale : DEFAULT_SYMBOL.scale
    }
  }
  return {
    // Off unless saved on. Settings saved by 0.9.0 (symbols, but no master
    // switch) read as on, so those installs keep serving what they chose.
    useFantasySymbols: typeof o.useFantasySymbols === 'boolean' ? o.useFantasySymbols : isObject(o.symbols),
    renderWorkers: isWorkers(o.renderWorkers) ? o.renderWorkers : 0,
    symbols
  }
}

/**
 * Apply a partial update from the settings API: `{useFantasySymbols?, renderWorkers?, symbols?:
 * {<id>: {enabled?, scale?}}}`. Unknown top-level keys are ignored; an unknown
 * symbol id, a wrong type or an out-of-range value is an error (returned as a string).
 */
export function mergeSettings(current: PluginSettings, body: unknown): PluginSettings | string {
  if (!isObject(body)) return 'expected a JSON object'
  const next: PluginSettings = { ...current, symbols: { ...current.symbols } }
  if ('useFantasySymbols' in body) {
    if (typeof body.useFantasySymbols !== 'boolean') return 'useFantasySymbols must be true or false'
    next.useFantasySymbols = body.useFantasySymbols
  }
  if ('renderWorkers' in body) {
    if (!isWorkers(body.renderWorkers)) return `renderWorkers must be a whole number from 0 to ${MAX_RENDER_WORKERS}`
    next.renderWorkers = body.renderWorkers
  }
  if ('symbols' in body) {
    if (!isObject(body.symbols)) return 'symbols must be an object keyed by symbol id'
    for (const [id, patch] of Object.entries(body.symbols)) {
      if (!(id in current.symbols)) return `unknown symbol "${id}"`
      if (!isObject(patch)) return `symbols.${id} must be an object`
      const s = { ...next.symbols[id] }
      if ('enabled' in patch) {
        if (typeof patch.enabled !== 'boolean') return `symbols.${id}.enabled must be true or false`
        s.enabled = patch.enabled
      }
      if ('scale' in patch) {
        if (!isScale(patch.scale)) return `symbols.${id}.scale must be a whole number from ${SCALE_MIN} to ${SCALE_MAX}`
        s.scale = patch.scale
      }
      next.symbols[id] = s
    }
  }
  return next
}

/** A symbol as the configuration page shows it (GET /api/symbols). */
export interface SymbolInfo {
  id: string
  name: string
  description: string
  /** The Freeboard-SK built-in it replaces, or null for a new picker symbol. */
  replaces: string | null
  /** The symbol's art, served whether or not the symbol is enabled. */
  url: string
  /** Size Freeboard-SK draws it at with scale 50, in CSS px. */
  width: number
  height: number
}

export interface SymbolGroupInfo {
  id: string
  title: string
  description: string
  symbols: SymbolInfo[]
}
