// Minimal Mapbox Vector Tile (v2) decoder: enough to read polygon and point
// features with their properties from named layers. Dependency-free so the
// plugin stays CommonJS (the common MVT decoders are ESM-only).

export type PropValue = string | number | boolean

export interface MvtFeature {
  /** 1 = point, 2 = line, 3 = polygon */
  type: number
  properties: Record<string, PropValue>
  /** Rings/lines/points as flat [x0, y0, x1, y1, …] arrays in tile units. */
  geometry: number[][]
}

export interface MvtLayer {
  name: string
  extent: number
  features: MvtFeature[]
}

class Reader {
  pos = 0
  constructor(readonly buf: Uint8Array) {}

  get done(): boolean {
    return this.pos >= this.buf.length
  }

  varint(): number {
    let result = 0
    let mul = 1
    for (;;) {
      if (this.pos >= this.buf.length) throw new Error('mvt: truncated varint')
      const b = this.buf[this.pos++]
      result += (b & 0x7f) * mul
      if (b < 0x80) return result
      mul *= 128
    }
  }

  bytes(): Uint8Array {
    const len = this.varint()
    const end = this.pos + len
    if (end > this.buf.length) throw new Error('mvt: truncated field')
    const out = this.buf.subarray(this.pos, end)
    this.pos = end
    return out
  }

  skip(wireType: number): void {
    if (wireType === 0) this.varint()
    else if (wireType === 1) this.pos += 8
    else if (wireType === 2) this.pos += this.varint()
    else if (wireType === 5) this.pos += 4
    else throw new Error(`mvt: unsupported wire type ${wireType}`)
  }
}

const decoder = new TextDecoder()
const zigzag = (n: number): number => (n % 2 === 1 ? -(n + 1) / 2 : n / 2)

function packed(bytes: Uint8Array): number[] {
  const r = new Reader(bytes)
  const out: number[] = []
  while (!r.done) out.push(r.varint())
  return out
}

function readValue(bytes: Uint8Array): PropValue {
  const r = new Reader(bytes)
  let v: PropValue = ''
  while (!r.done) {
    const tag = r.varint()
    const field = Math.floor(tag / 8)
    const wire = tag & 7
    if (field === 1) v = decoder.decode(r.bytes())
    else if (field === 2) {
      v = new DataView(r.buf.buffer, r.buf.byteOffset + r.pos, 4).getFloat32(0, true)
      r.pos += 4
    } else if (field === 3) {
      v = new DataView(r.buf.buffer, r.buf.byteOffset + r.pos, 8).getFloat64(0, true)
      r.pos += 8
    } else if (field === 4 || field === 5) v = r.varint()
    else if (field === 6) v = zigzag(r.varint())
    else if (field === 7) v = r.varint() !== 0
    else r.skip(wire)
  }
  return v
}

function decodeGeometry(cmds: number[]): number[][] {
  const parts: number[][] = []
  let cur: number[] | null = null
  let x = 0
  let y = 0
  let i = 0
  while (i < cmds.length) {
    const c = cmds[i++]
    const id = c & 7
    const count = c >> 3
    if (id === 1 || id === 2) {
      for (let k = 0; k < count; k++) {
        x += zigzag(cmds[i++])
        y += zigzag(cmds[i++])
        if (id === 1) {
          cur = [x, y]
          parts.push(cur)
        } else cur?.push(x, y)
      }
    } else if (id === 7) {
      if (cur && cur.length >= 2) cur.push(cur[0], cur[1])
    } else throw new Error(`mvt: unknown command ${id}`)
  }
  return parts
}

/** Decode the named layers of a tile (all layers when `only` is omitted). */
export function decodeTile(buf: Uint8Array, only?: ReadonlySet<string>): Map<string, MvtLayer> {
  const layers = new Map<string, MvtLayer>()
  const tile = new Reader(buf)
  while (!tile.done) {
    const tag = tile.varint()
    if (tag >>> 3 !== 3 || (tag & 7) !== 2) {
      tile.skip(tag & 7)
      continue
    }
    const layer = readLayer(tile.bytes(), only)
    if (layer) layers.set(layer.name, layer)
  }
  return layers
}

function readLayer(bytes: Uint8Array, only?: ReadonlySet<string>): MvtLayer | null {
  const r = new Reader(bytes)
  let name = ''
  let extent = 4096
  const keys: string[] = []
  const values: PropValue[] = []
  const raw: Uint8Array[] = []
  while (!r.done) {
    const tag = r.varint()
    const field = Math.floor(tag / 8)
    const wire = tag & 7
    if (field === 1) name = decoder.decode(r.bytes())
    else if (field === 2) raw.push(r.bytes())
    else if (field === 3) keys.push(decoder.decode(r.bytes()))
    else if (field === 4) values.push(readValue(r.bytes()))
    else if (field === 5) extent = r.varint()
    else r.skip(wire)
  }
  if (only && !only.has(name)) return null
  const features: MvtFeature[] = raw.map((fb) => {
    const f = new Reader(fb)
    let type = 0
    let tags: number[] = []
    let geom: number[] = []
    while (!f.done) {
      const tag = f.varint()
      const field = Math.floor(tag / 8)
      if (field === 2) tags = packed(f.bytes())
      else if (field === 3) type = f.varint()
      else if (field === 4) geom = packed(f.bytes())
      else f.skip(tag & 7)
    }
    const properties: Record<string, PropValue> = {}
    for (let i = 0; i + 1 < tags.length; i += 2) properties[keys[tags[i]]] = values[tags[i + 1]]
    return { type, properties, geometry: decodeGeometry(geom) }
  })
  return { name, extent, features }
}
