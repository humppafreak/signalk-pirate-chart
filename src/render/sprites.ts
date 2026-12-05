// Hand-coded vector sprites, so the plugin ships no artwork with licence questions.
import type { SKRSContext2D } from '@napi-rs/canvas'
import { hash } from './noise'
import { FONT_SC } from './fonts'

type Ctx = SKRSContext2D

export const INK = 'rgba(52,32,16,0.95)'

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
