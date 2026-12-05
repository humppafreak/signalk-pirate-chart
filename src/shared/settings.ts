// Plugin settings: one definition shared by the server's config schema, its
// settings API and the web app's Settings page, so both places agree.

export interface PluginSettings {
  fantasySymbols: boolean
  aisPirateShips: boolean
  renderWorkers: number
}

export const DEFAULT_SETTINGS: PluginSettings = { fantasySymbols: false, aisPirateShips: false, renderWorkers: 0 }

export const MAX_RENDER_WORKERS = 16

export const SETTING_TEXT = {
  fantasySymbols: {
    title: 'Fantasy route, waypoint and vessel symbols',
    description:
      'Freeboard-SK draws route markers (a Jolly Roger at the start, an X at the end), your own boat, plain waypoints and anchorages in pirate style, and offers pirate symbols in its waypoint and note icon pickers. This applies on every chart, for every user of this server. Reload Freeboard-SK after changing it.'
  },
  aisPirateShips: {
    title: 'Show AIS targets as pirate ships',
    description:
      'Freeboard-SK draws every AIS target as a pirate ship chosen by vessel type (sloops, galleons, a kraken for "other"…). This applies on every chart, for every user of this server. Moored targets stay dots. Reload Freeboard-SK after changing it.'
  },
  renderWorkers: {
    title: 'Render threads',
    description: 'Worker threads used to draw charts. 0 = automatic (one less than the number of CPU cores, at most 4).'
  }
} as const

/** Saved plugin options, with defaults for anything missing or malformed. */
export function settingsFrom(options: unknown): PluginSettings {
  const o = (options ?? {}) as Partial<Record<keyof PluginSettings, unknown>>
  const w = o.renderWorkers
  return {
    fantasySymbols: o.fantasySymbols === true,
    aisPirateShips: o.aisPirateShips === true,
    renderWorkers: Number.isInteger(w) && (w as number) >= 0 && (w as number) <= MAX_RENDER_WORKERS ? (w as number) : 0
  }
}

/**
 * Apply a partial update from the settings API. Unknown keys are ignored;
 * a known key with a wrong type or range is an error (returned as a string).
 */
export function mergeSettings(current: PluginSettings, body: unknown): PluginSettings | string {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'expected a JSON object'
  const b = body as Record<string, unknown>
  const next = { ...current }
  for (const key of ['fantasySymbols', 'aisPirateShips'] as const) {
    if (!(key in b)) continue
    if (typeof b[key] !== 'boolean') return `${key} must be true or false`
    next[key] = b[key] as boolean
  }
  if ('renderWorkers' in b) {
    const w = b.renderWorkers
    if (!Number.isInteger(w) || (w as number) < 0 || (w as number) > MAX_RENDER_WORKERS) {
      return `renderWorkers must be a whole number from 0 to ${MAX_RENDER_WORKERS}`
    }
    next.renderWorkers = w as number
  }
  return next
}
