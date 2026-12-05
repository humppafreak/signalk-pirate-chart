import type { Block } from './grid'

export type ChartSetState = 'queued' | 'downloading' | 'rendering' | 'ready' | 'error' | 'cancelled'

export interface ChartSet {
  id: string
  name: string
  minzoom: number
  maxzoom: number
  snapZoom: number
  /** The chart's area: blocks (tiles at snapZoom), any shape. */
  blocks: Block[]
  bounds: [number, number, number, number]
  seed: number
  source: { provider: 'openfreemap'; tileUrl?: string }
  state: ChartSetState
  progress: { done: number; total: number }
  error: string | null
  /** Renderer version of the chart currently served, when there is one. */
  styleVersion: number | null
  /** True once a rendered chart exists (it stays served while a re-roll renders). */
  hasChart: boolean
  created: string
}

export interface CreateChartSetRequest {
  name: string
  minzoom: number
  maxzoom: number
  blocks: Block[]
}

export const NOT_FOR_NAVIGATION = 'Decorative chart. Not for navigation.'
export const ATTRIBUTION = '© OpenMapTiles © OpenStreetMap contributors · OpenFreeMap · Not for navigation'
