// Renders one output tile. Seamlessness rule: every decision depends only on
// world-pixel position, zoom and the chart set's seed, and each tile is drawn
// on a padded canvas, then cropped, so anything crossing a tile edge matches
// its neighbour exactly.
import { createCanvas, Path2D, type Canvas, type SKRSContext2D } from '@napi-rs/canvas'
import { MBTiles } from '../mbtiles'
import { decodeTile } from '../mvt'
import type { ChartPlan, TileRange } from '../shared/grid'
import { PAD_PX, TILE_PX, WEBP_QUALITY } from './constants'
import { registerFonts } from './fonts'
import { coastInBox, fullOceanRing, inOcean, oceanRings, type Ring } from './geometry'
import { collectLabels, drawLabel, placeLabels, type Candidate, type Label } from './labels'
import { fbm, hash } from './noise'
import * as S from './sprites'

export interface RenderSpec {
  sourceFile: string
  plan: ChartPlan
  seed: number
}

const RIPPLES: Record<0 | 1 | 2, number[]> = { 2: [4, 9, 15, 22, 30], 1: [4, 9, 15], 0: [4] }
const RIPPLE_DISTANCES = [30, 22, 15, 9, 4]
const GEOMETRY_CACHE_LIMIT = 400
const DECORATION_CELL_PX = 420
const DECORATION_REACH_PX = 90
const DECORATION_EMPTY = 0.3
const PALM_CELL_PX = 30
const PALM_CHANCE = 0.4
const PALM_MIN_ZOOM = 11
const COMPASS_MAX_ZOOM = 10
const LABEL_LAYERS = new Set(['place', 'water_name'])
const WATER_LAYER = new Set(['water'])

type Kind = 'compass' | 'serpent' | 'ship'
const CLEARANCE: Record<Kind, number> = { compass: 62, serpent: 58, ship: 42 }

export class TileRenderer {
  private readonly src: MBTiles
  private readonly geom = new Map<string, Ring[]>()
  private readonly labelCache = new Map<number, Label[]>()
  private readonly zoomRange = new Map<number, { render: TileRange; source: TileRange }>()

  constructor(private readonly spec: RenderSpec) {
    registerFonts()
    this.src = new MBTiles(spec.sourceFile, { readonly: true })
    for (const zp of spec.plan.zooms) this.zoomRange.set(zp.z, { render: zp.render, source: zp.source })
  }

  close(): void {
    this.src.close()
  }

  /** Ocean rings of one source tile (cached). */
  rings(z: number, tx: number, ty: number): Ring[] {
    const key = `${z}/${tx}/${ty}`
    let r = this.geom.get(key)
    if (!r) {
      const data = this.src.getVector(z, tx, ty)
      r = data ? oceanRings(decodeTile(data, WATER_LAYER).get('water'), tx, ty) : [fullOceanRing(tx, ty)]
      if (this.geom.size >= GEOMETRY_CACHE_LIMIT) this.geom.delete(this.geom.keys().next().value as string)
      this.geom.set(key, r)
    }
    return r
  }

  labels(z: number): Label[] {
    let placed = this.labelCache.get(z)
    if (!placed) {
      const range = this.zoomRange.get(z)!.source
      const cands: Candidate[] = []
      for (let ty = range.y0; ty <= range.y1; ty++) {
        for (let tx = range.x0; tx <= range.x1; tx++) {
          const data = this.src.getVector(z, tx, ty)
          if (data) collectLabels(decodeTile(data, LABEL_LAYERS), tx, ty, z, this.spec.plan.minzoom, cands)
        }
      }
      placed = placeLabels(cands)
      this.labelCache.set(z, placed)
    }
    return placed
  }

  renderTile(z: number, x: number, y: number): Buffer {
    const tile = createCanvas(TILE_PX, TILE_PX)
    tile.getContext('2d').drawImage(this.renderPadded(z, x, y), PAD_PX, PAD_PX, TILE_PX, TILE_PX, 0, 0, TILE_PX, TILE_PX)
    return tile.encodeSync('webp', WEBP_QUALITY)
  }

  /** The tile drawn with PAD_PX of its surroundings on every side (exposed for the seam test). */
  renderPadded(z: number, x: number, y: number): Canvas {
    const W = TILE_PX + 2 * PAD_PX
    const ox = x * TILE_PX - PAD_PX
    const oy = y * TILE_PX - PAD_PX
    const rings: Ring[] = []
    for (let ty = y - 1; ty <= y + 1; ty++) for (let tx = x - 1; tx <= x + 1; tx++) rings.push(...this.rings(z, tx, ty))
    const paths = buildPaths(rings, ox, oy)

    const canvas = createCanvas(W, W)
    const ctx = canvas.getContext('2d')
    const [sea, landTex] = textures(ox, oy, W)
    ctx.drawImage(sea, 0, 0)

    // Shallow-water wash along the coast (land is drawn over it).
    ctx.save()
    ctx.filter = 'blur(7px)'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(70,130,130,0.28)'
    ctx.lineWidth = 26
    ctx.stroke(paths.coast[2])
    ctx.stroke(paths.coast[1])
    ctx.lineWidth = 12
    ctx.stroke(paths.coast[0])
    ctx.restore()

    ctx.drawImage(ripples(paths, W), 0, 0)

    // Land: texture with inner edge shading, cut to the land area.
    const land = createCanvas(W, W)
    const l = land.getContext('2d')
    l.drawImage(landTex, 0, 0)
    l.filter = 'blur(3px)'
    l.strokeStyle = 'rgba(120,76,28,0.5)'
    l.lineWidth = 9
    for (const p of paths.coast) l.stroke(p)
    l.filter = 'none'
    l.globalCompositeOperation = 'destination-out'
    l.fill(paths.ocean, 'nonzero')
    ctx.drawImage(land, 0, 0)

    ctx.lineJoin = 'round'
    ctx.strokeStyle = S.INK
    ctx.lineWidth = z >= 12 ? 1.5 : 1.15
    for (const p of paths.coast) ctx.stroke(p)

    const labels = this.labels(z)
    if (z >= PALM_MIN_ZOOM) this.drawPalms(ctx, z, ox, oy, W)
    this.drawDecorations(ctx, z, ox, oy, W, labels)
    for (const lb of labels) {
      if (lb.box[2] < ox || lb.box[0] > ox + W || lb.box[3] < oy || lb.box[1] > oy + W) continue
      drawLabel(ctx, lb, ox, oy)
    }

    return canvas
  }

  /** Rings of every source tile the world-px box touches; undefined if it leaves the source area. */
  private ringsInBox(z: number, x0: number, y0: number, x1: number, y1: number): Ring[] | undefined {
    const src = this.zoomRange.get(z)!.source
    const tx0 = Math.floor(x0 / TILE_PX), tx1 = Math.floor(x1 / TILE_PX)
    const ty0 = Math.floor(y0 / TILE_PX), ty1 = Math.floor(y1 / TILE_PX)
    if (tx0 < src.x0 || tx1 > src.x1 || ty0 < src.y0 || ty1 > src.y1) return undefined
    const out: Ring[] = []
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) out.push(...this.rings(z, tx, ty))
    return out
  }

  private isOcean(z: number, wx: number, wy: number): boolean {
    return inOcean(this.rings(z, Math.floor(wx / TILE_PX), Math.floor(wy / TILE_PX)), wx, wy)
  }

  private drawDecorations(ctx: SKRSContext2D, z: number, ox: number, oy: number, W: number, labels: Label[]): void {
    const seed = this.spec.seed
    const render = this.zoomRange.get(z)!.render
    const rx0 = render.x0 * TILE_PX, rx1 = (render.x1 + 1) * TILE_PX
    const ry0 = render.y0 * TILE_PX, ry1 = (render.y1 + 1) * TILE_PX
    const C = DECORATION_CELL_PX
    for (let cy = Math.floor((oy - DECORATION_REACH_PX) / C); cy <= Math.floor((oy + W + DECORATION_REACH_PX) / C); cy++) {
      for (let cx = Math.floor((ox - DECORATION_REACH_PX) / C); cx <= Math.floor((ox + W + DECORATION_REACH_PX) / C); cx++) {
        if (hash(cx, cy, 1000 + z, seed) < DECORATION_EMPTY) continue
        const wx = (cx + 0.15 + 0.7 * hash(cx, cy, 2000 + z, seed)) * C
        const wy = (cy + 0.15 + 0.7 * hash(cx, cy, 3000 + z, seed)) * C
        const pick = hash(cx, cy, 4000 + z, seed)
        const kind: Kind = z <= COMPASS_MAX_ZOOM && pick < 0.18 ? 'compass' : pick < 0.58 ? 'serpent' : 'ship'
        const c = CLEARANCE[kind]
        if (wx - c < rx0 || wx + c > rx1 || wy - c < ry0 || wy + c > ry1) continue
        if (labels.some((lb) => wx + c > lb.box[0] && wx - c < lb.box[2] && wy + c > lb.box[1] && wy - c < lb.box[3])) continue
        const near = this.ringsInBox(z, wx - c, wy - c, wx + c, wy + c)
        if (!near || coastInBox(near, wx - c, wy - c, wx + c, wy + c) || !this.isOcean(z, wx, wy)) continue
        const flip = hash(cx, cy, 5000 + z, seed) < 0.5
        if (kind === 'compass') S.compass(ctx, wx - ox, wy - oy, 46)
        else if (kind === 'serpent') S.serpent(ctx, wx - ox, wy - oy, 0.9, flip)
        else S.ship(ctx, wx - ox, wy - oy, 0.95, flip)
      }
    }
  }

  private drawPalms(ctx: SKRSContext2D, z: number, ox: number, oy: number, W: number): void {
    const C = PALM_CELL_PX
    for (let cy = Math.floor((oy - 16) / C); cy <= Math.floor((oy + W + 16) / C); cy++) {
      for (let cx = Math.floor((ox - 16) / C); cx <= Math.floor((ox + W + 16) / C); cx++) {
        if (hash(cx, cy, 6000 + z, this.spec.seed) > PALM_CHANCE) continue
        const wx = (cx + 0.2 + 0.6 * hash(cx, cy, 6100 + z, this.spec.seed)) * C
        const wy = (cy + 0.2 + 0.6 * hash(cx, cy, 6200 + z, this.spec.seed)) * C
        const near = this.ringsInBox(z, wx - 9, wy - 15, wx + 9, wy + 6)
        if (!near || coastInBox(near, wx - 9, wy - 15, wx + 9, wy + 6) || this.isOcean(z, wx, wy)) continue
        S.palm(ctx, wx - ox, wy - oy, 1, cx * 31 + cy)
      }
    }
  }
}

interface Paths {
  ocean: Path2D
  /** Coastline strokes by ripple tier. */
  coast: [Path2D, Path2D, Path2D]
}

function buildPaths(rings: Ring[], ox: number, oy: number): Paths {
  const ocean = new Path2D()
  const coast: [Path2D, Path2D, Path2D] = [new Path2D(), new Path2D(), new Path2D()]
  for (const r of rings) {
    const n = r.x.length
    ocean.moveTo(r.x[0] - ox, r.y[0] - oy)
    for (let i = 1; i < n; i++) ocean.lineTo(r.x[i] - ox, r.y[i] - oy)
    ocean.closePath()
    const path = coast[r.tier]
    let drawing = false
    for (let i = 0; i < n; i++) {
      if (!r.coast[i]) {
        drawing = false
        continue
      }
      const j = (i + 1) % n
      if (!drawing) {
        path.moveTo(r.x[i] - ox, r.y[i] - oy)
        drawing = true
      }
      path.lineTo(r.x[j] - ox, r.y[j] - oy)
    }
  }
  return { ocean, coast }
}

/** Concentric offsets of the coastline, fading with distance, kept to the water. */
function ripples(paths: Paths, W: number): Canvas {
  const c = createCanvas(W, W)
  const r = c.getContext('2d')
  r.lineJoin = 'round'
  r.lineCap = 'round'
  for (const d of RIPPLE_DISTANCES) {
    const alpha = 0.62 - d * 0.014
    for (const tier of [2, 1, 0] as const) {
      if (!RIPPLES[tier].includes(d)) continue
      r.globalCompositeOperation = 'source-over'
      r.strokeStyle = `rgba(52,62,58,${alpha})`
      r.lineWidth = 2 * d + 0.9
      r.stroke(paths.coast[tier])
      r.globalCompositeOperation = 'destination-out'
      r.strokeStyle = '#000'
      r.lineWidth = 2 * d - 0.5
      r.stroke(paths.coast[tier])
    }
  }
  r.globalCompositeOperation = 'destination-in'
  r.fill(paths.ocean, 'nonzero')
  return c
}

/** Parchment for the sea, ochre and olive for land: per-pixel noise in world px. */
function textures(ox: number, oy: number, W: number): [Canvas, Canvas] {
  const sea = createCanvas(W, W)
  const land = createCanvas(W, W)
  const sctx = sea.getContext('2d')
  const lctx = land.getContext('2d')
  const si = sctx.createImageData(W, W)
  const li = lctx.createImageData(W, W)
  for (let py = 0; py < W; py++) {
    for (let px = 0; px < W; px++) {
      const wx = ox + px
      const wy = oy + py
      const grain = fbm(wx / 2.2, wy / 2.2, 5, 2) * 7
      const mottle = fbm(wx / 34, wy / 34, 3, 3) * 11
      const stainN = fbm(wx / 110, wy / 110, 9, 4)
      const stain = stainN > 0.15 ? (stainN - 0.15) * 60 : 0
      const tint = 0.2 + 0.12 * fbm(wx / 70, wy / 70, 21, 2)
      const i = (py * W + px) * 4
      const sr = 232 + grain + mottle - stain
      const sg = 215 + grain + mottle - stain * 1.15
      const sb = 170 + grain + mottle * 0.8 - stain * 1.6
      si.data[i] = sr * (1 - tint) + 150 * tint
      si.data[i + 1] = sg * (1 - tint) + 184 * tint
      si.data[i + 2] = sb * (1 - tint) + 172 * tint
      si.data[i + 3] = 255
      const veg = Math.max(0, Math.min(1, fbm(wx / 26, wy / 26, 13, 3) * 1.6 + 0.35)) * 0.45
      li.data[i] = 218 * (1 - veg) + 150 * veg + grain + mottle * 0.7 - stain
      li.data[i + 1] = 180 * (1 - veg) + 150 * veg + grain + mottle * 0.7 - stain * 1.15
      li.data[i + 2] = 106 * (1 - veg) + 80 * veg + grain + mottle * 0.5 - stain * 1.5
      li.data[i + 3] = 255
    }
  }
  sctx.putImageData(si, 0, 0)
  lctx.putImageData(li, 0, 0)
  return [sea, land]
}
