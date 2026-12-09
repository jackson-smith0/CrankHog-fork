// A 5-pixel-high font, 3 wide (M and W 5): the distance boards ("3 km",
// "12 mi") and the roadside billboards' capitals. Drawn at a whole-number
// scale for a headline.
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
  A: '010101111101101',
  B: '110101110101110',
  C: '011100100100011',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  G: '011100101101011',
  H: '101101111101101',
  I: '111010010010111',
  J: '001001001101010',
  K: '101101110101101',
  L: '100100100100111',
  M: '1000111011101011000110001',
  N: '110101101101101',
  O: '010101101101010',
  P: '110101110100100',
  Q: '010101101110011',
  R: '110101110101101',
  S: '011100010001110',
  T: '111010010010010',
  U: '101101101101111',
  V: '101101101101010',
  W: '1000110001101011101110001',
  X: '101101010101101',
  Y: '101101010010010',
  Z: '111001010100111',
  "'": '010010000000000',
  '.': '000000000000010',
  ',': '000000000010100',
  '?': '110001010000010',
  '-': '000000111000000',
}

export const GLYPH_W = 3
export const GLYPH_H = 5

export function hasGlyph(ch: string): boolean {
  return ch in GLYPHS
}

const widthOf = (ch: string): number => (GLYPHS[ch]?.length ?? GLYPH_W * GLYPH_H) / GLYPH_H

/** Width of a label in pixels, one pixel (times the scale) between letters. */
export function textWidth(s: string, scale = 1): number {
  let w = 0
  for (const ch of s) w += widthOf(ch) + 1
  return Math.max(0, w - 1) * scale
}

export function drawText(r: Raster, s: string, x: number, y: number, c: Pixel, scale = 1): void {
  let cx = Math.round(x)
  const Y = Math.round(y)
  for (const ch of s) {
    const g = GLYPHS[ch]
    const w = widthOf(ch)
    if (g) for (let i = 0; i < g.length; i++) if (g[i] === '1') r.rect(cx + (i % w) * scale, Y + Math.floor(i / w) * scale, scale, scale, c)
    cx += (w + 1) * scale
  }
}
