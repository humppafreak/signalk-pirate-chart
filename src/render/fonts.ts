import { join } from 'node:path'
import { GlobalFonts } from '@napi-rs/canvas'

// Bundled IM Fell fonts (SIL OFL 1.1, see assets/fonts/OFL.txt). Never system fonts.
export const FONT = 'PirateFell'
export const FONT_ITALIC = 'PirateFellItalic'
export const FONT_SC = 'PirateFellSC'

let registered = false

export function registerFonts(): void {
  if (registered) return
  // Compiled to plugin/render/ (or .test-build/src/render/); assets/ sits at the package root.
  const dir = [join(__dirname, '..', '..', 'assets', 'fonts'), join(__dirname, '..', '..', '..', 'assets', 'fonts')]
  const load = (file: string, family: string): void => {
    for (const d of dir) if (GlobalFonts.registerFromPath(join(d, file), family)) return
    throw new Error(`font ${file} not found`)
  }
  load('IMFeENrm28P.ttf', FONT)
  load('IMFeENit28P.ttf', FONT_ITALIC)
  load('IMFeENsc28P.ttf', FONT_SC)
  registered = true
}
