// Hand-coded vector sprites, so the plugin ships no artwork with licence questions.
import type { SKRSContext2D } from '@napi-rs/canvas'
import { hash } from './noise'
import { FONT_SC } from './fonts'

type Ctx = SKRSContext2D

export const INK = 'rgba(52,32,16,0.95)'
export const INK_SOFT = 'rgba(52,32,16,0.55)'
export const RED = 'rgba(158,28,18,0.92)'
export const BONE = 'rgb(238,228,202)'
export const SERPENT = 'rgb(62,108,88)'
export const PAPER = 'rgba(236,222,184,0.9)'

function waves(ctx: Ctx, w: number, y: number, n: number): void {
  ctx.strokeStyle = INK_SOFT
  ctx.lineWidth = 1
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i * w) / (n - 1)
    ctx.beginPath()
    ctx.moveTo(x - 5, y + 2)
    ctx.quadraticCurveTo(x, y - 1.5, x + 5, y + 2)
    ctx.stroke()
  }
}

function tube(ctx: Ctx, build: () => void, w: number): void {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  build()
  ctx.strokeStyle = INK
  ctx.lineWidth = w + 2.4
  ctx.stroke()
  build()
  ctx.strokeStyle = SERPENT
  ctx.lineWidth = w
  ctx.stroke()
  // belly highlight
  build()
  ctx.strokeStyle = 'rgba(160,190,140,0.55)'
  ctx.lineWidth = w * 0.3
  ctx.stroke()
}

export function serpent(ctx: Ctx, x: number, y: number, s = 1, flip = false): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(flip ? -s : s, s)
  waves(ctx, 96, 4, 9)
  // tail curl
  tube(ctx, () => {
    ctx.beginPath()
    ctx.moveTo(-40, 3)
    ctx.bezierCurveTo(-44, -10, -54, -10, -52, -3)
  }, 3.5)
  for (const [cx, r] of [[-26, 9], [-5, 10.5]]) {
    tube(ctx, () => {
      ctx.beginPath()
      ctx.arc(cx, 3, r, Math.PI, 0)
    }, 6)
    // dorsal spines
    ctx.fillStyle = 'rgb(150,40,30)'
    ctx.strokeStyle = INK
    ctx.lineWidth = 0.8
    for (const a of [-2.4, -1.9, -1.4, -0.9]) {
      const bx = cx + Math.cos(a) * (r + 3), by = 3 + Math.sin(a) * (r + 3)
      ctx.beginPath()
      ctx.moveTo(bx - 2, by + 1)
      ctx.lineTo(cx + Math.cos(a) * (r + 8), 3 + Math.sin(a) * (r + 8))
      ctx.lineTo(bx + 2, by + 1)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
  // neck
  tube(ctx, () => {
    ctx.beginPath()
    ctx.moveTo(14, 4)
    ctx.bezierCurveTo(16, -14, 24, -24, 33, -27)
  }, 6.5)
  // head
  ctx.save()
  ctx.translate(37, -28)
  ctx.rotate(-0.15)
  ctx.beginPath()
  ctx.moveTo(-6, -4)
  ctx.quadraticCurveTo(4, -8, 13, -2)
  ctx.lineTo(4, 0)
  ctx.lineTo(13, 3)
  ctx.quadraticCurveTo(2, 7, -6, 4)
  ctx.closePath()
  ctx.fillStyle = SERPENT
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.fillStyle = 'rgb(220,180,40)'
  ctx.beginPath()
  ctx.arc(1, -3, 1.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = INK
  ctx.beginPath()
  ctx.arc(1.3, -3, 0.7, 0, Math.PI * 2)
  ctx.fill()
  // forked tongue
  ctx.strokeStyle = RED
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(8, 1)
  ctx.lineTo(17, 2)
  ctx.lineTo(20, 0)
  ctx.moveTo(17, 2)
  ctx.lineTo(20, 4)
  ctx.stroke()
  // horn
  ctx.fillStyle = BONE
  ctx.strokeStyle = INK
  ctx.beginPath()
  ctx.moveTo(-4, -4)
  ctx.quadraticCurveTo(-10, -12, -12, -10)
  ctx.quadraticCurveTo(-8, -8, -1, -5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
  ctx.restore()
}

export function ship(ctx: Ctx, x: number, y: number, s = 1, flip = false): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(flip ? -s : s, s)
  waves(ctx, 56, 10, 6)
  ctx.lineJoin = 'round'
  // hull
  ctx.beginPath()
  ctx.moveTo(-22, -2)
  ctx.lineTo(20, 0)
  ctx.quadraticCurveTo(17, 8, 10, 9)
  ctx.lineTo(-13, 9)
  ctx.quadraticCurveTo(-20, 6, -22, -2)
  ctx.closePath()
  ctx.fillStyle = 'rgb(112,70,36)'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-20, 3)
  ctx.lineTo(18, 4)
  ctx.strokeStyle = 'rgba(230,200,140,0.7)'
  ctx.stroke()
  // bowsprit
  ctx.strokeStyle = INK
  ctx.beginPath()
  ctx.moveTo(18, 0)
  ctx.lineTo(28, -6)
  ctx.stroke()
  // masts + sails
  for (const [mx, top] of [[-11, -24], [1, -32], [12, -22]]) {
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.moveTo(mx, 0)
    ctx.lineTo(mx, top)
    ctx.stroke()
    const h = -top
    for (const [y0, y1, w] of [[top + 3, top + h * 0.45, 6], [top + h * 0.5, -4, 8]]) {
      ctx.beginPath()
      ctx.moveTo(mx - w, y0)
      ctx.lineTo(mx + w, y0)
      ctx.quadraticCurveTo(mx + w + 4, (y0 + y1) / 2, mx + w, y1)
      ctx.lineTo(mx - w, y1)
      ctx.quadraticCurveTo(mx - w + 3, (y0 + y1) / 2, mx - w, y0)
      ctx.closePath()
      ctx.fillStyle = 'rgb(242,232,204)'
      ctx.fill()
      ctx.lineWidth = 0.8
      ctx.stroke()
    }
  }
  // jolly roger
  ctx.fillStyle = 'rgb(20,16,12)'
  ctx.fillRect(1, -38, 9, 6)
  ctx.fillStyle = BONE
  ctx.beginPath()
  ctx.arc(5.5, -35.4, 1.4, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

export function compass(ctx: Ctx, x: number, y: number, R = 46): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = INK
  for (const [r, w] of [[R * 0.98, 1.2], [R * 0.9, 0.6], [R * 0.36, 0.8]]) {
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  // tick marks
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI) / 32
    ctx.lineWidth = 0.6
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9)
    ctx.lineTo(Math.cos(a) * R * (i % 4 ? 0.94 : 0.98), Math.sin(a) * R * (i % 4 ? 0.94 : 0.98))
    ctx.stroke()
  }
  const point = (a: number, len: number, w: number, dark: boolean): void => {
    const tip = [Math.sin(a) * len, -Math.cos(a) * len]
    const l = [Math.sin(a - Math.PI / 2) * w, -Math.cos(a - Math.PI / 2) * w]
    const r = [-l[0], -l[1]]
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(l[0], l[1])
    ctx.lineTo(tip[0], tip[1])
    ctx.closePath()
    ctx.fillStyle = dark ? 'rgb(70,44,22)' : 'rgb(236,222,186)'
    ctx.fill()
    ctx.lineWidth = 0.7
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(r[0], r[1])
    ctx.lineTo(tip[0], tip[1])
    ctx.closePath()
    ctx.fillStyle = dark ? 'rgb(236,222,186)' : 'rgb(150,40,28)'
    ctx.fill()
    ctx.stroke()
  }
  for (let i = 1; i < 16; i += 2) point((i * Math.PI) / 8, R * 0.5, R * 0.06, false)
  for (let i = 2; i < 16; i += 4) point((i * Math.PI) / 8, R * 0.68, R * 0.09, true)
  for (let i = 0; i < 16; i += 4) point((i * Math.PI) / 8, R * 0.95, R * 0.12, true)
  ctx.fillStyle = 'rgb(150,40,28)'
  ctx.beginPath()
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.font = `${Math.round(R * 0.34)}px ${FONT_SC}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillStyle = 'rgb(130,30,20)'
  ctx.fillText('N', 0, -R * 1.0)
  ctx.restore()
}

export function palm(ctx: Ctx, x: number, y: number, s = 1, seed = 0): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(s, s)
  const lean = (hash(seed, 7, 7) - 0.5) * 6
  ctx.lineCap = 'round'
  ctx.strokeStyle = 'rgb(96,64,34)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(lean * 0.2, -6, lean, -11)
  ctx.stroke()
  ctx.strokeStyle = 'rgb(70,104,52)'
  ctx.lineWidth = 1.4
  for (const a of [-2.8, -2.2, -1.57, -0.9, -0.3]) {
    ctx.beginPath()
    ctx.moveTo(lean, -11)
    ctx.quadraticCurveTo(lean + Math.cos(a) * 5, -11 + Math.sin(a) * 5 - 2, lean + Math.cos(a) * 8, -11 + Math.sin(a) * 4 + 3)
    ctx.stroke()
  }
  ctx.restore()
}
