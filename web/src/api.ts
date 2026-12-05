import type { TileRange } from '../../src/shared/grid'
import type { ChartSet } from '../../src/shared/types'
import type { PluginSettings, SymbolGroupInfo } from '../../src/shared/settings'

const BASE = '/plugins/signalk-pirate-chart/api'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  })
  if (!res.ok) {
    let msg = res.statusText
    try {
      msg = ((await res.json()) as { error?: string }).error ?? msg
    } catch {
      // Not JSON: keep the status text.
    }
    throw new ApiError(msg, res.status)
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

export const listChartSets = () => call<ChartSet[]>('GET', '/chartsets')
export const createChartSet = (name: string, minzoom: number, maxzoom: number, tiles: TileRange) =>
  call<ChartSet>('POST', '/chartsets', { name, minzoom, maxzoom, tiles })
export const updateChartSet = (id: string, name: string, minzoom: number, maxzoom: number, tiles: TileRange) =>
  call<ChartSet>('PUT', `/chartsets/${encodeURIComponent(id)}`, { name, minzoom, maxzoom, tiles })
export const chartSetAction = (id: string, action: 'reroll' | 'retry' | 'cancel') => call<ChartSet>('POST', `/chartsets/${encodeURIComponent(id)}/${action}`)
export const deleteChartSet = (id: string) => call<void>('DELETE', `/chartsets/${encodeURIComponent(id)}`)
export const getSettings = () => call<PluginSettings>('GET', '/settings')
export const saveSettings = (s: Partial<PluginSettings>) => call<PluginSettings>('PUT', '/settings', s)
export const getSymbolGroups = () => call<SymbolGroupInfo[]>('GET', '/symbols')

export interface LoginStatus {
  status: 'loggedIn' | 'notLoggedIn'
  userLevel?: string
  authenticationRequired?: boolean
}

export async function loginStatus(): Promise<LoginStatus | undefined> {
  try {
    const res = await fetch('/skServer/loginStatus', { credentials: 'same-origin' })
    return res.ok ? ((await res.json()) as LoginStatus) : undefined
  } catch {
    return undefined
  }
}
