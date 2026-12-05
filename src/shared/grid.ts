// Tile-grid math shared by the web app and the server. A chart's area is a set
// of blocks: tiles at snapZoom, any shape. From them come the tiles each zoom
// renders and downloads, and the source-tile budget. No Node or DOM APIs.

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

/** A tile [x, y] at snapZoom: the unit of a chart's area. */
export type Block = [number, number]

/** A set of tiles at one zoom. */
export class TileSet {
  private readonly keys = new Set<number>()
  private x0 = Infinity
  private y0 = Infinity
  private x1 = -Infinity
  private y1 = -Infinity

  constructor(readonly z: number) {}

  add(x: number, y: number): void {
    this.keys.add(y * tilesAt(this.z) + x)
    this.x0 = Math.min(this.x0, x)
    this.y0 = Math.min(this.y0, y)
    this.x1 = Math.max(this.x1, x)
    this.y1 = Math.max(this.y1, y)
  }

  has(x: number, y: number): boolean {
    return this.keys.has(y * tilesAt(this.z) + x)
  }

  get size(): number {
    return this.keys.size
  }

  /** The smallest range holding every tile. */
  get bbox(): TileRange {
    return { x0: this.x0, y0: this.y0, x1: this.x1, y1: this.y1 }
  }

  *[Symbol.iterator](): IterableIterator<[number, number]> {
    const n = tilesAt(this.z)
    for (const k of this.keys) yield [k % n, Math.floor(k / n)]
  }
}

export interface ZoomPlan {
  z: number
  /** Tiles rendered into the chart at this zoom. */
  render: TileSet
  /** Tiles downloaded at this zoom: every rendered tile plus its one-tile ring, clamped to the world. */
  source: TileSet
  renderCount: number
  sourceCount: number
}

export interface ChartPlan {
  minzoom: number
  maxzoom: number
  snapZoom: number
  /** The chart's blocks at snapZoom, sorted and unique: the stored truth of a chart set. */
  blocks: Block[]
  /** [west, south, east, north] around every block. */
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

export function rangeBounds(r: TileRange, z: number): [number, number, number, number] {
  return [tileXToLon(r.x0, z), tileYToLat(r.y1 + 1, z), tileXToLon(r.x1 + 1, z), tileYToLat(r.y0, z)]
}

export const rangeCount = (r: TileRange): number => (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)

/** The blocks at zoom z that a drawn rectangle touches. */
export const blocksInRect = (rect: LonLatRect, z: number): Block[] => blocksFromRange(snapRect(rect, z))

/** Every block of a range. */
export function blocksFromRange(r: TileRange): Block[] {
  const out: Block[] = []
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) out.push([x, y])
  return out
}

/** Sorted (row, then column) and without duplicates. */
export function normalizeBlocks(blocks: Iterable<Block>): Block[] {
  const seen = new Map<string, Block>()
  for (const [x, y] of blocks) seen.set(`${x},${y}`, [x, y])
  return [...seen.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0])
}

/**
 * Blocks moved to another snapZoom (when the zoom range changes): each splits
 * into its children at a finer zoom, or becomes its parent at a coarser one.
 */
export function blocksAtZoom(blocks: Block[], from: number, to: number): Block[] {
  if (to === from) return normalizeBlocks(blocks)
  if (to < from) {
    const f = 2 ** (from - to)
    return normalizeBlocks(blocks.map(([x, y]) => [Math.floor(x / f), Math.floor(y / f)] as Block))
  }
  const f = 2 ** (to - from)
  const out: Block[] = []
  for (const [x, y] of blocks) for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) out.push([x * f + dx, y * f + dy])
  return normalizeBlocks(out)
}

/** The tiles at zoom z a chart renders: block children for detail levels, covering parents for overview levels. */
export function renderSet(blocks: Block[], snapZoom: number, z: number): TileSet {
  const set = new TileSet(z)
  for (const [x, y] of blocksAtZoom(blocks, snapZoom, z)) set.add(x, y)
  return set
}

/** Every rendered tile plus its one-tile ring, clamped to the world. */
export function ringSet(render: TileSet): TileSet {
  const z = render.z
  const set = new TileSet(z)
  for (const [x, y] of render)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) set.add(clampTile(x + dx, z), clampTile(y + dy, z))
  return set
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

export const isValidBlock = (b: unknown, z: number): b is Block =>
  Array.isArray(b) && b.length === 2 && b.every((v) => Number.isInteger(v) && v >= 0 && v < tilesAt(z))

/** Everything about a chart set's tiles, from its blocks at snapZoom. */
export function planFromBlocks(blocks: Block[], minzoom: number, maxzoom: number): ChartPlan {
  const snapZoom = snapZoomFor(minzoom, maxzoom)
  const sorted = normalizeBlocks(blocks)
  const zooms: ZoomPlan[] = []
  for (let z = minzoom; z <= maxzoom; z++) {
    const render = renderSet(sorted, snapZoom, z)
    const source = ringSet(render)
    zooms.push({ z, render, source, renderCount: render.size, sourceCount: source.size })
  }
  const renderTotal = zooms.reduce((s, p) => s + p.renderCount, 0)
  const sourceTotal = zooms.reduce((s, p) => s + p.sourceCount, 0)
  const box = renderSet(sorted, snapZoom, snapZoom).bbox
  return {
    minzoom,
    maxzoom,
    snapZoom,
    blocks: sorted,
    bounds: sorted.length ? rangeBounds(box, snapZoom) : [0, 0, 0, 0],
    zooms,
    renderTotal,
    sourceTotal,
    withinBudget: sorted.length > 0 && sourceTotal <= MAX_SOURCE_TILES
  }
}

/** Plan for a rectangular area at snapZoom (tests, tools, charts stored before blocks). */
export const planFromTiles = (tiles: TileRange, minzoom: number, maxzoom: number): ChartPlan =>
  planFromBlocks(blocksFromRange(tiles), minzoom, maxzoom)

/** MBTiles stores rows bottom-up (TMS). */
export const tmsRow = (z: number, y: number): number => tilesAt(z) - 1 - y
