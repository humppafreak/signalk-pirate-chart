// Tile-grid math shared by the web app and the server: snapping a rectangle to
// the tile grid, the tiles each zoom renders, and the source-tile budget.
// Pure functions, no Node or DOM APIs.

export const MIN_ZOOM = 5
export const MAX_ZOOM = 14
/** Terms of the source: at most this many tiles in one user-started download. */
export const MAX_SOURCE_TILES = 3000
export const MAX_SOURCE_BYTES = 50 * 1000 * 1000
/** Detail levels start this many zooms below the maximum (see REQUIREMENTS §4.2). */
export const SNAP_LEVELS_BELOW_MAX = 2

export interface LonLatRect {
  west: number
  south: number
  east: number
  north: number
}

/** Inclusive tile range at one zoom. */
export interface TileRange {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface ZoomPlan {
  z: number
  /** Tiles rendered into the chart at this zoom. */
  render: TileRange
  /** Tiles downloaded at this zoom: the rendered tiles plus a one-tile ring, clamped to the world. */
  source: TileRange
  renderCount: number
  sourceCount: number
}

export interface ChartPlan {
  minzoom: number
  maxzoom: number
  snapZoom: number
  /** The snapped area at snapZoom, the stored truth of a chart set. */
  tiles: TileRange
  /** [west, south, east, north] of the snapped area. */
  bounds: [number, number, number, number]
  zooms: ZoomPlan[]
  renderTotal: number
  sourceTotal: number
  withinBudget: boolean
}

const MAX_LAT = 85.0511287798066

export const tilesAt = (z: number): number => 2 ** z

export function lonToTileX(lon: number, z: number): number {
  return ((lon + 180) / 360) * tilesAt(z)
}

export function latToTileY(lat: number, z: number): number {
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat))
  const r = (clamped * Math.PI) / 180
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * tilesAt(z)
}

export function tileXToLon(x: number, z: number): number {
  return (x / tilesAt(z)) * 360 - 180
}

export function tileYToLat(y: number, z: number): number {
  const n = Math.PI - (2 * Math.PI * y) / tilesAt(z)
  return (180 / Math.PI) * Math.atan(Math.sinh(n))
}

export function snapZoomFor(minzoom: number, maxzoom: number): number {
  return Math.max(minzoom, maxzoom - SNAP_LEVELS_BELOW_MAX)
}

const clampTile = (v: number, z: number): number => Math.max(0, Math.min(tilesAt(z) - 1, v))

/** The tiles at zoom z that cover the rectangle, snapped outward. */
export function snapRect(rect: LonLatRect, z: number): TileRange {
  const x0 = clampTile(Math.floor(lonToTileX(rect.west, z)), z)
  const x1 = clampTile(Math.ceil(lonToTileX(rect.east, z)) - 1, z)
  const y0 = clampTile(Math.floor(latToTileY(rect.north, z)), z)
  const y1 = clampTile(Math.ceil(latToTileY(rect.south, z)) - 1, z)
  return { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) }
}

/**
 * A rectangle just inside snapped bounds, so snapping it again at the same
 * zoom gives the same tiles (exact tile edges can round onto the next tile).
 */
export function rectInside([west, south, east, north]: [number, number, number, number]): LonLatRect {
  const inset = 1e-9
  return { west: west + inset, south: south + inset, east: east - inset, north: north - inset }
}

export function rangeBounds(r: TileRange, z: number): [number, number, number, number] {
  return [tileXToLon(r.x0, z), tileYToLat(r.y1 + 1, z), tileXToLon(r.x1 + 1, z), tileYToLat(r.y0, z)]
}

/** A snapZoom range expressed at zoom z: scaled up for detail levels, covering tiles for overview levels. */
export function rangeAtZoom(snapped: TileRange, snapZoom: number, z: number): TileRange {
  if (z >= snapZoom) {
    const f = 2 ** (z - snapZoom)
    return { x0: snapped.x0 * f, y0: snapped.y0 * f, x1: (snapped.x1 + 1) * f - 1, y1: (snapped.y1 + 1) * f - 1 }
  }
  const f = 2 ** (snapZoom - z)
  return {
    x0: Math.floor(snapped.x0 / f),
    y0: Math.floor(snapped.y0 / f),
    x1: Math.floor(snapped.x1 / f),
    y1: Math.floor(snapped.y1 / f)
  }
}

export const rangeCount = (r: TileRange): number => (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)

export function ringRange(r: TileRange, z: number): TileRange {
  return { x0: clampTile(r.x0 - 1, z), y0: clampTile(r.y0 - 1, z), x1: clampTile(r.x1 + 1, z), y1: clampTile(r.y1 + 1, z) }
}

export function isValidZoomRange(minzoom: number, maxzoom: number): boolean {
  return (
    Number.isInteger(minzoom) &&
    Number.isInteger(maxzoom) &&
    minzoom >= MIN_ZOOM &&
    maxzoom <= MAX_ZOOM &&
    minzoom <= maxzoom
  )
}

export function isValidRange(r: TileRange, z: number): boolean {
  const n = tilesAt(z)
  return [r.x0, r.y0, r.x1, r.y1].every((v) => Number.isInteger(v) && v >= 0 && v < n) && r.x0 <= r.x1 && r.y0 <= r.y1
}

/** Everything about a chart set's tiles, from its snapped range at snapZoom. */
export function planFromTiles(tiles: TileRange, minzoom: number, maxzoom: number): ChartPlan {
  const snapZoom = snapZoomFor(minzoom, maxzoom)
  const zooms: ZoomPlan[] = []
  for (let z = minzoom; z <= maxzoom; z++) {
    const render = rangeAtZoom(tiles, snapZoom, z)
    const source = ringRange(render, z)
    zooms.push({ z, render, source, renderCount: rangeCount(render), sourceCount: rangeCount(source) })
  }
  const renderTotal = zooms.reduce((s, p) => s + p.renderCount, 0)
  const sourceTotal = zooms.reduce((s, p) => s + p.sourceCount, 0)
  return {
    minzoom,
    maxzoom,
    snapZoom,
    tiles,
    bounds: rangeBounds(tiles, snapZoom),
    zooms,
    renderTotal,
    sourceTotal,
    withinBudget: sourceTotal <= MAX_SOURCE_TILES
  }
}

/** Plan for a rectangle the user drew. */
export function planFromRect(rect: LonLatRect, minzoom: number, maxzoom: number): ChartPlan {
  return planFromTiles(snapRect(rect, snapZoomFor(minzoom, maxzoom)), minzoom, maxzoom)
}

/** MBTiles stores rows bottom-up (TMS). */
export const tmsRow = (z: number, y: number): number => tilesAt(z) - 1 - y
