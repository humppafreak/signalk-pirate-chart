// Place names and water names, placed once per zoom for the whole chart set
// (greedy by priority, no overlaps), then drawn in every tile they touch.
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas'
import type { MvtLayer } from '../mvt'
import { TILE_PX } from './constants'
import { FONT, FONT_ITALIC, FONT_SC } from './fonts'
import { INK } from './sprites'

export interface Label {
  text: string
  font: string
  fill: string
  spacing: number
  dot: boolean
  /** Text centre and anchor point, world px. */
  x: number
  y: number
  ax: number
  ay: number
  box: [number, number, number, number]
}

interface Style {
  pri: number
  minZoom: number
  font: string
  size: number
  fill: string
  spacing: number
  dot: boolean
  dy: number
}

const SEPIA_LIGHT = 'rgba(60,36,16,0.78)'
const WATER_INK = 'rgba(38,58,64,0.88)'
const DEDUPE_PX = 400
const BOX_PAD = 3

function styleFor(layer: string, cls: string, minzoom: number): Style | undefined {
  const s = (pri: number, minZoom: number, font: string, size: number, fill: string, dot: boolean, spacing = 0): Style =>
    ({ pri, minZoom, font, size, fill, dot, spacing, dy: dot ? -12 : 0 })
  if (layer === 'water_name') {
    if (cls === 'ocean' || cls === 'sea') return s(0, minzoom, FONT_SC, 28, SEPIA_LIGHT, false, 5)
    if (cls === 'bay' || cls === 'strait') return s(4, 11, FONT_ITALIC, 14, WATER_INK, false, 1)
    return undefined
  }
  switch (cls) {
    case 'city': return s(1, minzoom, FONT, 18, INK, true)
    case 'town': return s(2, 9, FONT, 15, INK, true)
    case 'village':
    case 'hamlet': return s(5, 11, FONT, 13, INK, true)
    case 'island': return s(6, 11, FONT_ITALIC, 13, INK, false)
    case 'islet': return s(7, 13, FONT_ITALIC, 12, INK, false)
    default: return undefined
  }
}

interface Candidate {
  style: Style
  rank: number
  text: string
  x: number
  y: number
}

/** Collect candidates from the label layers of one source tile. */
export function collectLabels(layers: Map<string, MvtLayer>, tx: number, ty: number, z: number, minzoom: number, out: Candidate[]): void {
  for (const name of ['place', 'water_name']) {
    const layer = layers.get(name)
    if (!layer) continue
    const scale = TILE_PX / layer.extent
    for (const f of layer.features) {
      if (f.type !== 1) continue
      const text = f.properties.name
      const style = styleFor(name, String(f.properties.class ?? ''), minzoom)
      if (typeof text !== 'string' || !text || !style || z < style.minZoom) continue
      const [gx, gy] = f.geometry[0]
      // A point in the buffer belongs to the neighbouring tile, which has it too.
      if (gx < 0 || gy < 0 || gx >= layer.extent || gy >= layer.extent) continue
      out.push({ style, rank: Number(f.properties.rank ?? 99), text, x: tx * TILE_PX + gx * scale, y: ty * TILE_PX + gy * scale })
    }
  }
}

let measureCtx: SKRSContext2D | undefined
const measure = (): SKRSContext2D => (measureCtx ??= createCanvas(8, 8).getContext('2d'))

export function placeLabels(cands: Candidate[]): Label[] {
  cands.sort((a, b) => a.style.pri - b.style.pri || a.rank - b.rank || a.text.localeCompare(b.text) || a.x - b.x || a.y - b.y)
  const placed: Label[] = []
  const ctx = measure()
  for (const c of cands) {
    const font = `${c.style.size}px ${c.style.font}`
    ctx.font = font
    ctx.letterSpacing = `${c.style.spacing}px`
    const w = ctx.measureText(c.text).width
    const h = c.style.size
    const x = c.x
    const y = c.y + c.style.dy
    const box: [number, number, number, number] = [x - w / 2 - BOX_PAD, y - h / 2 - BOX_PAD, x + w / 2 + BOX_PAD, y + h / 2 + BOX_PAD]
    if (placed.some((p) => p.text === c.text && Math.hypot(p.x - x, p.y - y) < DEDUPE_PX)) continue
    if (placed.some((p) => box[0] < p.box[2] && box[2] > p.box[0] && box[1] < p.box[3] && box[3] > p.box[1])) continue
    placed.push({ text: c.text, font, fill: c.style.fill, spacing: c.style.spacing, dot: c.style.dot, x, y, ax: c.x, ay: c.y, box })
  }
  return placed
}

export function drawLabel(ctx: SKRSContext2D, l: Label, ox: number, oy: number): void {
  ctx.save()
  if (l.dot) {
    ctx.fillStyle = INK
    ctx.beginPath()
    ctx.arc(l.ax - ox, l.ay - oy, 2.6, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.font = l.font
  ctx.letterSpacing = `${l.spacing}px`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(238,224,186,0.8)'
  ctx.lineWidth = 3.2
  ctx.strokeText(l.text, l.x - ox, l.y - oy)
  ctx.fillStyle = l.fill
  ctx.fillText(l.text, l.x - ox, l.y - oy)
  ctx.restore()
}

export type { Candidate }
