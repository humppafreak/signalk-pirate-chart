import { DatabaseSync, StatementSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { tmsRow } from './shared/grid'

/** A small MBTiles file wrapper. Callers pass XYZ rows; storage is TMS. */
export class MBTiles {
  private readonly db: DatabaseSync
  private readonly qGet: StatementSync
  private qPut?: StatementSync

  constructor(readonly file: string, opts: { readonly?: boolean } = {}) {
    this.db = new DatabaseSync(file, { readOnly: !!opts.readonly })
    if (!opts.readonly) {
      this.db.exec(`CREATE TABLE IF NOT EXISTS metadata (name TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE IF NOT EXISTS tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB);
        CREATE UNIQUE INDEX IF NOT EXISTS tile_index ON tiles (zoom_level, tile_column, tile_row);`)
      this.qPut = this.db.prepare('INSERT OR REPLACE INTO tiles VALUES (?, ?, ?, ?)')
    }
    this.qGet = this.db.prepare('SELECT tile_data AS d FROM tiles WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?')
  }

  get(z: number, x: number, y: number): Uint8Array | undefined {
    const row = this.qGet.get(z, x, tmsRow(z, y)) as { d: Uint8Array } | undefined
    return row?.d
  }

  /** Vector tile bytes, un-gzipped when stored compressed. */
  getVector(z: number, x: number, y: number): Uint8Array | undefined {
    const d = this.get(z, x, y)
    if (d && d.length > 2 && d[0] === 0x1f && d[1] === 0x8b) return gunzipSync(d)
    return d
  }

  has(z: number, x: number, y: number): boolean {
    return this.get(z, x, y) !== undefined
  }

  put(z: number, x: number, y: number, data: Uint8Array): void {
    if (!this.qPut) throw new Error('MBTiles opened read-only')
    this.qPut.run(z, x, tmsRow(z, y), data)
  }

  totalBytes(): number {
    const row = this.db.prepare('SELECT COALESCE(SUM(LENGTH(tile_data)), 0) AS n FROM tiles').get() as { n: number }
    return Number(row.n)
  }

  setMetadata(meta: Record<string, string>): void {
    const q = this.db.prepare('INSERT OR REPLACE INTO metadata VALUES (?, ?)')
    for (const [k, v] of Object.entries(meta)) q.run(k, v)
  }

  begin(): void {
    this.db.exec('BEGIN')
  }

  commit(): void {
    this.db.exec('COMMIT')
  }

  close(): void {
    this.db.close()
  }
}
