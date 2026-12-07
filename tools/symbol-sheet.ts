// Dev tool: render the "symbol sheet", a wide parchment showcase of every
// fantasy symbol in the catalog (for release posts, Discord and the like).
// npm run symbol-sheet [-- <out.png>]      (default: symbol-sheet.png)
// Built from the catalog, so a new symbol appears with no change here.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { SYMBOLS, type SymbolDef } from '../src/symbols/catalog'
import { symbolsDir } from '../src/symbols/provider'

const ROOT = join(__dirname, '..', '..')
const fonts = join(ROOT, 'assets', 'fonts')
GlobalFonts.registerFromPath(join(fonts, 'IMFeENrm28P.ttf'), 'Fell')
GlobalFonts.registerFromPath(join(fonts, 'IMFeENit28P.ttf'), 'FellItalic')
GlobalFonts.registerFromPath(join(fonts, 'IMFeENsc28P.ttf'), 'FellSC')

// Short captions: drop the "(waypoint)"-style suffixes the config page needs.
function caption(d: SymbolDef): string {
  if (d.variantOf) return `${SYMBOLS.find((p) => p.id === d.variantOf)?.name ?? d.variantOf} (right)`.replace(/'/g, '’')
  return d.name
    .replace(/\s*\((route start|route point|route end|waypoint|anchorage)\)$/, '')
    .replace(/^Fisherman's anchor$/, 'Anchor')
    .replace(/ arrow$/, '')
    .replace(/'/g, '’')
}

const panels = [
  { title: 'Waypoint & note symbols', cols: 6, list: SYMBOLS.filter((d) => d.picker) },
  { title: 'Route, own vessel & currents', cols: 3, list: SYMBOLS.filter((d) => d.override && d.group === 'fantasy') },
  { title: 'AIS targets', cols: 4, list: SYMBOLS.filter((d) => d.group === 'ais') }
]
const CW = 186, CH = 200, BOX = 118, GAP = 56, M = 48, TOP = 150, HEAD = 58

async function main(): Promise<void> {
  const out = process.argv[2] ?? 'symbol-sheet.png'
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }
  const shown = new Set(panels.flatMap((p) => p.list))
  const missing = SYMBOLS.filter((d) => !shown.has(d)).map((d) => d.id)
  if (missing.length) throw new Error(`symbols in no panel: ${missing.join(', ')}`)

  const width = M * 2 + panels.reduce((w, p) => w + p.cols * CW, 0) + GAP * (panels.length - 1)
  const rows = Math.max(...panels.map((p) => Math.ceil(p.list.length / p.cols)))
  const height = TOP + HEAD + rows * CH + 70
  const c = createCanvas(width, height)
  const g = c.getContext('2d')

  // Parchment with a darker edge and a double rule border.
  g.fillStyle = '#ecdfbd'
  g.fillRect(0, 0, width, height)
  const v = g.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, width * 0.62)
  v.addColorStop(0, 'rgba(120,80,30,0)')
  v.addColorStop(1, 'rgba(120,80,30,0.32)')
  g.fillStyle = v
  g.fillRect(0, 0, width, height)
  g.strokeStyle = '#5a3a1e'
  g.lineWidth = 3
  g.strokeRect(16, 16, width - 32, height - 32)
  g.lineWidth = 1
  g.strokeRect(24, 24, width - 48, height - 48)

  g.textAlign = 'center'
  g.fillStyle = '#3a2412'
  g.font = '64px FellSC'
  g.fillText('Pirate Charts', width / 2, 96)
  g.fillStyle = '#6a4626'
  g.font = '28px FellItalic'
  g.fillText(`Fantasy symbols for Freeboard-SK  ·  signalk-pirate-chart ${version}`, width / 2, 134)

  let x0 = M
  for (const p of panels) {
    const pw = p.cols * CW
    g.textAlign = 'left'
    g.fillStyle = '#3a2412'
    g.font = '32px Fell'
    g.fillText(p.title, x0 + 8, TOP + 38)
    g.strokeStyle = '#8a6a44'
    g.beginPath()
    g.moveTo(x0 + 8, TOP + 50)
    g.lineTo(x0 + pw - 8, TOP + 50)
    g.stroke()
    for (const [i, d] of p.list.entries()) {
      const cx = x0 + (i % p.cols) * CW + CW / 2
      const top = TOP + HEAD + Math.floor(i / p.cols) * CH
      const img = await loadImage(readFileSync(join(symbolsDir(), `${d.id}.svg`)))
      // Every symbol fills the same box, so the sheet shows detail, not map size.
      const k = BOX / Math.max(d.size[0], d.size[1])
      const w = d.size[0] * k, h = d.size[1] * k
      g.drawImage(img, cx - w / 2, top + 12 + (BOX - h) / 2, w, h)
      g.textAlign = 'center'
      g.fillStyle = '#3a2412'
      g.font = '21px Fell'
      g.fillText(caption(d), cx, top + BOX + 46)
    }
    x0 += pw + GAP
  }

  g.textAlign = 'center'
  g.fillStyle = '#7a5a3a'
  g.font = '20px FellItalic'
  g.fillText('Decorative only — not for navigation', width / 2, height - 38)
  writeFileSync(out, c.toBuffer('image/png'))
  console.log(`${out}: ${width} x ${height}, ${SYMBOLS.length} symbols`)
}

main().catch((e: unknown) => {
  console.error(e)
  process.exit(1)
})
