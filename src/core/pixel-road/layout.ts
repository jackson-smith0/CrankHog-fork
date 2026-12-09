// Where things sit on the Pixel Road's screen. The art is always 216 pixels
// tall and as wide as the panel needs, scaled by a whole number of device
// pixels so every art pixel is the same size. The metric boxes float in a band
// across the top of the sky; the riders live in the lower part of the frame,
// and the tests prove the two never meet.
import { MAX_GAP_M } from '../coach/ride-along'
import { clamp } from './noise'
import { ROAD_HEIGHT_MAX } from './road'
import type { CastKind, Sprite } from './sprites'

export const ART_H = 216
export const ART_W_MIN = 288
export const ART_W_MAX = 960

/** Vertical bands of the scene, art px. */
export const HORIZON = 116
export const MID_BASE = 146
export const OBJ_BASE = 152
export const ROAD_BASE = 174
export const BAND = 12
/**
 * Lanes: how far down the road band each rider's wheels touch. The coach and Sir Loin take the far one; a friend's
 * ghost rides between, just behind your shoulder when you're level, drawn before you.
 */
export const LANE: Readonly<Record<CastKind, number>> = { rider: 10, coach: 5, hog: 5, ghost: 7 }

/** The floating metric boxes, in CSS px. */
export const HUD_CSS = {
  wide: { inset: 10, boxH: 46, gap: 8 },
  narrow: { inset: 6, boxH: 34, gap: 4 },
  narrowBelowCssW: 560,
} as const

/** Sir Loin is drawn while he is within this many metres (as in the ride-along). */
export const HOG_IN_SHOT_M = 70
/** A friend's ghost is drawn while it is within this many metres; level with you it rides where you do. */
export const GHOST_IN_SHOT_M = 80

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface PixelLayout {
  artW: number
  /** The panel's width, CSS px. */
  cssW: number
  cssH: number
  /** CSS pixels per art pixel: a whole number of device pixels, except on panels past the art's width limits. */
  cssPerArt: number
  /** The canvas's width, CSS px: the panel's, or up to one art pixel wider and centred, so every art pixel is the same size. */
  canvasCssW: number
  /** Where the canvas's left edge sits in the panel, CSS px (zero or a little negative). */
  offsetX: number
  /** The band the metric boxes float in, art px. */
  hud: Rect
  hudCss: { inset: number; boxH: number; gap: number }
  /** Where the rider rides, art px from the left. */
  riderX: number
}

/** Lays the scene out for a panel `cssW` wide on a screen with `dpr` device pixels per CSS pixel. */
export function pixelLayout(cssW: number, dpr: number): PixelLayout {
  const w = Math.max(1, cssW)
  const d = dpr > 0 ? dpr : 1
  const targetH = clamp(w * 0.4, 200, 340)
  // a whole number of device pixels per art pixel, never much under one CSS pixel, and big enough that the art
  // never needs to be wider than its widest
  const k = Math.max(Math.ceil(d * 0.95), Math.round((d * targetH) / ART_H), Math.ceil((d * w) / ART_W_MAX), 1)
  const exact = k / d
  const fit = Math.ceil(w / exact)
  const artW = clamp(fit, ART_W_MIN, ART_W_MAX)
  // at the exact scale the canvas overhangs the panel by under one art pixel, split between the two sides; only a
  // panel too narrow for the narrowest art stretches instead
  const cssPerArt = artW === fit ? exact : w / artW
  const canvasCssW = artW * cssPerArt
  const hudCss = w < HUD_CSS.narrowBelowCssW ? HUD_CSS.narrow : HUD_CSS.wide
  return {
    artW,
    cssW: w,
    cssH: ART_H * cssPerArt,
    cssPerArt,
    canvasCssW,
    offsetX: (w - canvasCssW) / 2,
    hud: { x: 0, y: 0, w: artW, h: (hudCss.inset + hudCss.boxH) / cssPerArt },
    hudCss,
    riderX: Math.round(clamp(artW * 0.32, 96, 260)),
  }
}

/** Where a rider sits across the screen, art px, from their gap to you in metres (positive is ahead). */
export function castScreenX(l: PixelLayout, kind: CastKind, gapM: number): number {
  if (kind === 'rider') return l.riderX
  // level with you, the coach rides a wheel ahead in the far lane and Sir Loin a little further, so nobody is drawn on top of anyone
  if (kind === 'coach') return l.riderX + 26 + clamp(gapM / MAX_GAP_M, -1, 1) * l.artW * 0.28
  if (kind === 'ghost') return l.riderX + clamp(gapM / GHOST_IN_SHOT_M, -1, 1) * l.artW * 0.5
  return l.riderX + 56 + clamp(gapM / HOG_IN_SHOT_M, -1.2, 1.2) * l.artW * 0.46
}

/** The screen rectangle a rider's pixels cover, art px. `roadHeight` is the drawn road's height there; `bob` lifts a standing rider. */
export function castBox(kind: CastKind, screenX: number, roadHeight: number, sprite: Pick<Sprite, 'box'>, bob = 0): Rect {
  const x = Math.round(screenX)
  const y = Math.round(ROAD_BASE - roadHeight + LANE[kind]) - bob
  return { x: x + sprite.box.x0, y: y + sprite.box.y0, w: sprite.box.x1 - sprite.box.x0 + 1, h: sprite.box.y1 - sprite.box.y0 + 1 }
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** The highest the road can put a rider's wheels, art px from the top (for reasoning about the HUD band). */
export const HIGHEST_CONTACT = ROAD_BASE - ROAD_HEIGHT_MAX
