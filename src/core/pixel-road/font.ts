// A 3×5 pixel font, just enough for the distance boards ("3 km", "12 mi").
import type { Pixel } from './color'
import type { Raster } from './raster'

const GLYPHS: Readonly<Record<string, string>> = {
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '111001111100111',
  '3': '111001111001111',
  '4': '101101111001001',
  '5': '111100111001111',
  '6': '111100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001111',
  k: '100101110101101',
  m: '000111111101101',
  i: '010000010010010',
  ' ': '000000000000000',
}

export const GLYPH_W = 3
export const GLYPH_H = 5

export function hasGlyph(ch: string): boolean {
  return ch in GLYPHS
}

/** Width of a label in pixels, one pixel between letters. */
export function textWidth(s: string): number {
  return s.length === 0 ? 0 : s.length * (GLYPH_W + 1) - 1
}

export function drawText(r: Raster, s: string, x: number, y: number, c: Pixel): void {
  let cx = Math.round(x)
  for (const ch of s) {
    const g = GLYPHS[ch]
    if (g) for (let i = 0; i < 15; i++) if (g[i] === '1') r.set(cx + (i % 3), y + Math.floor(i / 3), c)
    cx += GLYPH_W + 1
  }
}
