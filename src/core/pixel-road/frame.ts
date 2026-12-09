// One frame of the Pixel Road, drawn into a Raster from back to front: sky,
// sun or moon, clouds, far range, mid range, tree line (and now and then a
// billboard), the road and the ground under it, the roadside, the riders, the
// foreground, then weather.
// Pure: the same input always draws the same pixels.
import { BOARD_H, BOARD_W, boardPicture, pipeExit, type BoardId } from './billboard-art'
import { BOARD_LEGS, boardsInView, type BillboardContext, type BoardInView } from './billboards'
import { BIOMES, biomeAt, weightOf, type BiomeId, type BiomeMix, type World } from './biomes'
import { hex, mix, type Pixel } from './color'
import { drawText, textWidth } from './font'
import { BAND, castBox, HORIZON, LANE, MID_BASE, OBJ_BASE, ROAD_BASE, type Rect } from './layout'
import { bayer, clamp, fbm, hash, lerp, mod, smooth, vnoise } from './noise'
import { BRAND, paletteFor, type Palette } from './palettes'
import type { Raster } from './raster'
import { hillsRoad, PX_PER_M, shapeSlope, type RoadShape } from './road'
import { pedalFrame, spokeFrame, tiltStep, type CastKind, type SpriteCache } from './sprites'
import type { WeatherNow } from './weather'
import type { Look } from '../wardrobe'

export interface CastInput {
  kind: CastKind
  /** Across the screen, art px. */
  x: number
  crankRad: number
  /** How far the wheels have rolled, m (turns the spokes). */
  wheelM: number
  standing: boolean
  /** Art px a standing rider rises on the down stroke (0 under Reduce Motion). */
  bob?: number
  jerseyHue?: number
  /** The rider's wardrobe; the rider wears it, nobody else. */
  look?: Look
}

export interface SceneInput {
  world: World
  artW: number
  /** Where the rider rides, art px from the left. */
  riderX: number
  /** The rider's distance along the world, m. */
  cameraM: number
  /** Seconds of animation: clouds, water, rain. Frozen under Reduce Motion. */
  animS: number
  weather: WeatherNow
  /** 0 by day, 1 by night. */
  night: number
  /** Drawn in order, so the far lane goes first. */
  cast: readonly CastInput[]
  /** A board at every whole unit of real distance, or none. */
  boards: { unitM: number; label: 'km' | 'mi' } | null
  /** The road's shape: the seed's hills when left out, the real road's on a ride with a real grade. */
  road?: RoadShape
  /** Billboards back in the tree line, and which ones; none when left out. */
  billboards?: BillboardContext | null
  /** A board being smoked (`smoker.ts`): its stretch (the start board's is START_SLOT), and how full of smoke it is, 0 to 1. */
  smoke?: { n: number; amount: number } | null
}

/** What a frame drew that a click can land on: the billboards, and the riders in front of them. */
export interface FrameShown {
  boards: BoardInView[]
  /** The rectangles the riders' pixels cover, art px. */
  cast: Rect[]
}

export interface FrameCaches {
  sprites: SpriteCache
  sky: Map<string, Uint32Array>
}

const SKY_CACHE_MAX = 16
const NIGHT_PX = hex(BRAND.night)
const BOARD_PX = hex(BRAND.board)
const LAMP = hex('#fff2c4')
const FRONT_LIGHT = hex('#fff6d0')
const REAR_LIGHT = hex(BRAND.sprinter)
/** How solid a friend's ghost is drawn: see-through, so it never reads as someone really there. */
export const GHOST_ALPHA = 5 / 8
const DUST_HAZE = hex('#e9b878')
const MOON = [92, 40, 8] as const // x from the right

const pick = (m: BiomeMix, x: number, y: number): BiomeId => (m.t > bayer(x, y) ? m.b : m.a)

function farHeight(b: BiomeId, L: number, seed: number): number {
  switch (b) {
    case 'meadow':
      return 16 + 24 * fbm(L / 90, seed + 1)
    case 'mountains': {
      const tri = (x: number) => Math.abs(mod(x, 1) - 0.5) * 2
      return 28 + 58 * (1 - tri(L / 120 + 0.3)) * (0.55 + 0.45 * vnoise(L / 120, seed + 5)) + 8 * fbm(L / 23, seed + 6)
    }
    case 'canyon': {
      const n = vnoise(L / 80, seed + 9)
      if (n > 0.56) return 50 + 3 * vnoise(L / 45, seed + 10)
      if (n > 0.46) return lerp(10, 50, smooth((n - 0.46) / 0.1))
      return 10 + 4 * fbm(L / 30, seed + 11)
    }
    case 'coast': {
      const n = vnoise(L / 60, seed + 12)
      return n > 0.68 ? (n - 0.68) * 70 : 0
    }
    case 'city': {
      const t = Math.floor(L / 16)
      if (mod(Math.floor(L), 16) < 2) return 12 + 4 * hash(t, seed + 16)
      return 22 + 52 * hash(t, seed + 17) * (0.5 + 0.5 * vnoise(L / 200, seed + 18))
    }
  }
}

function midHeight(b: BiomeId, L: number, seed: number): number {
  switch (b) {
    case 'meadow':
      return 10 + 24 * fbm(L / 120, seed + 2)
    case 'mountains':
      return 20 + 22 * fbm(L / 90, seed + 4) + (3 - Math.abs(mod(L, 6) - 3)) * 1.4
    case 'canyon': {
      const n = vnoise(L / 50, seed + 13)
      if (n > 0.6) return 38 + 3 * vnoise(L / 40, seed + 14)
      if (n > 0.5) return lerp(4, 38, smooth((n - 0.5) / 0.1))
      return 4 + 2 * vnoise(L / 20, seed + 16)
    }
    case 'coast': {
      const n = vnoise(L / 70, seed + 15)
      return n > 0.62 ? Math.min(34, (n - 0.62) * 160) : 0
    }
    case 'city': {
      const t = Math.floor(L / 28)
      const local = mod(Math.floor(L), 28)
      if (local < 3) return 0
      return 28 + 26 * hash(t, seed + 27) + (hash(t, seed + 28) > 0.55 && local >= 10 && local <= 16 ? 5 : 0)
    }
  }
}

// ---------- props ----------

function roundTree(r: Raster, x: number, y: number, s: number, p: Palette): void {
  r.rect(x - 1, y - s * 1.1, 2, s * 1.1, p.trunk)
  r.disc(x + 1, y - s * 1.5 + 1, s, p.objShade)
  r.disc(x, y - s * 1.5, s - 1, p.obj)
  r.disc(x - s * 0.35, y - s * 1.85, Math.max(1, s * 0.35), p.objHi)
}

function pine(r: Raster, x: number, y: number, H: number, p: Palette, snowy: boolean): void {
  const trunkH = Math.max(2, H * 0.12)
  r.rect(x - 1, y - trunkH, 2, trunkH, p.trunk)
  for (let t = 0; t < 3; t++) {
    const top = y - trunkH - H * 0.88 + t * H * 0.24
    const hh = H * 0.42
    for (let row = 0; row < hh; row++) {
      const w = (row / hh) * (H * 0.22 + t * H * 0.05)
      r.rect(x - w, top + row, w * 2 + 1, 1, p.obj)
      r.rect(x - w, top + row, 1, 1, p.objHi)
      r.rect(x + w - 1, top + row, 2, 1, p.objShade)
    }
    if (snowy) r.rect(x - 1, top + 1, 2, 1, p.snow)
  }
}

function cactus(r: Raster, x: number, y: number, H: number, p: Palette, seed: number): void {
  const w = 4
  r.rect(x - w / 2, y - H, w, H, p.obj)
  r.rect(x - w / 2, y - H + 1, 1, H - 1, p.objHi)
  r.rect(x + w / 2 - 1, y - H + 1, 1, H - 1, p.objShade)
  const armL = H * (0.35 + hash(seed, 3) * 0.2)
  const armR = H * (0.45 + hash(seed, 4) * 0.2)
  r.rect(x - w / 2 - 3, y - armL, 3, 2, p.obj)
  r.rect(x - w / 2 - 4, y - armL - H * 0.25, 2, H * 0.25 + 2, p.obj)
  r.rect(x + w / 2, y - armR, 3, 2, p.obj)
  r.rect(x + w / 2 + 2, y - armR - H * 0.2, 2, H * 0.2 + 2, p.obj)
  r.rect(x - w / 2 - 4, y - armL - H * 0.25, 1, H * 0.25, p.objHi)
}

function boulder(r: Raster, x: number, y: number, s: number, p: Palette): void {
  for (let row = 0; row < s; row++) {
    const w = Math.sqrt(Math.max(0, s * s - (s - row) * (s - row))) * 1.3
    r.rect(x - w, y - s + row, w * 2, 1, p.rock)
    if (row > 0) r.rect(x + w - 2, y - s + row, 2, 1, p.rockShade)
  }
  r.rect(x - s * 0.5, y - s + 1, s * 0.5, 1, p.accent2)
}

function barn(r: Raster, x: number, y: number, p: Palette): void {
  const w = 26
  const h = 14
  r.rect(x - w / 2, y - h, w, h, p.accent)
  for (let i = 3; i < w; i += 4) r.rect(x - w / 2 + i, y - h, 1, h, p.accentShade)
  for (let row = 0; row < 9; row++) r.rect(x - w / 2 - 2 + row, y - h - row, w + 4 - 2 * row, 1, p.trunkShade)
  r.rect(x - 4, y - 9, 8, 9, p.accent2)
  r.rect(x - 3, y - 8, 6, 8, p.accentShade)
  r.rect(x - 2, y - h - 5, 4, 3, p.lit)
}

function cabin(r: Raster, x: number, y: number, p: Palette): void {
  const w = 22
  const h = 11
  r.rect(x - w / 2, y - h, w, h, p.accent)
  for (let i = 1; i < h; i += 3) r.rect(x - w / 2, y - h + i, w, 1, p.accentShade)
  for (let row = 0; row < 8; row++) r.rect(x - w / 2 - 3 + row, y - h - row, w + 6 - 2 * row, 1, row < 2 ? p.snow : p.trunkShade)
  r.rect(x - w / 2 - 3, y - h - 1, w + 6, 2, p.snow)
  r.rect(x + 2, y - 7, 4, 4, p.lit)
  r.rect(x - 7, y - 7, 4, 4, p.lit)
}

/** Returns where its lamp is. */
function lighthouse(r: Raster, x: number, y: number, p: Palette): readonly [number, number] {
  const h = 44
  for (let row = 0; row < h; row++) {
    const w = lerp(3, 6, row / h)
    r.rect(x - w, y - h + row, w * 2, 1, Math.floor(row / 6) % 2 === 0 ? p.accent : p.accent2)
    r.rect(x + w - 1, y - h + row, 1, 1, p.accentShade)
  }
  r.rect(x - 4, y - h - 6, 8, 6, p.road)
  r.rect(x - 3, y - h - 5, 6, 4, p.sun)
  r.rect(x - 5, y - h - 7, 10, 1, p.accent2)
  return [x, y - h - 3]
}

function haybale(r: Raster, x: number, y: number, p: Palette): void {
  r.disc(x, y - 4, 4, p.field)
  r.rect(x - 1, y - 5, 2, 1, p.trunk)
}

const BOARD_TRIM = hex('#3a3d44')
const BOARD_STEEL = hex('#5d626c')
/** How much lamplight falls on each pair of rows down a board, in eighths. */
const BOARD_GLOW = [0.25, 0.125, 0.125] as const
const SMOKE = hex('#d6d9de')
const SMOKE_SHADE = hex('#aeb3bb')

/** A billboard on two legs and a catwalk, its picture lit by three steady lamps after dark. */
function billboard(r: Raster, cx: number, ground: number, id: BoardId, frame: number, p: Palette, night: boolean): void {
  const x = Math.round(cx - BOARD_W / 2)
  const y = ground - BOARD_LEGS - BOARD_H - 1
  for (const lx of [x + 18, x + BOARD_W - 20]) {
    r.rect(lx, y + BOARD_H, 3, BOARD_LEGS + 1, BOARD_STEEL)
    r.rect(lx + 2, y + BOARD_H, 1, BOARD_LEGS + 1, p.dark)
  }
  r.rect(x - 3, y + BOARD_H + 2, BOARD_W + 6, 1, BOARD_STEEL)
  r.rect(x - 3, y + BOARD_H + 3, BOARD_W + 6, 1, p.dark)
  r.rect(x - 2, y - 2, BOARD_W + 4, BOARD_H + 4, NIGHT_PX)
  r.rect(x - 1, y - 1, BOARD_W + 2, BOARD_H + 2, BOARD_TRIM)
  r.blit(boardPicture(id, frame), x, y)
  if (!night) return
  for (const lx of [x + 14, x + BOARD_W / 2, x + BOARD_W - 14]) {
    r.rect(lx, y - 5, 1, 3, BOARD_STEEL)
    r.rect(lx - 2, y - 5, 5, 1, BOARD_STEEL)
    r.rect(lx - 1, y - 4, 3, 1, LAMP)
  }
  // the light falls on the top of the board, fading down it
  BOARD_GLOW.forEach((a, k) => r.blendRect(x, y + k * 2, BOARD_W, 2, LAMP, a))
}

/**
 * A board being smoked: its pipes pour out more the more it's clicked, the smoke rolls up over the board and out
 * above it, and the picture greys over, until a full board is nothing but smoke.
 */
function smokeOver(r: Raster, cx: number, ground: number, id: BoardId, amount: number, t: number): void {
  const x = Math.round(cx - BOARD_W / 2)
  const y = ground - BOARD_LEGS - BOARD_H - 1
  const a = clamp(amount, 0, 1)
  r.blendRect(x, y, BOARD_W, BOARD_H, SMOKE, Math.round(a * 6) / 8)
  const [px, py] = pipeExit(id) ?? [BOARD_W / 3, BOARD_H - 9]
  const puffs = Math.round(4 + a * 20)
  for (let k = 0; k < puffs; k++) {
    // each puff leaves the pipes, drifts back and up past the top of the board, and grows as it goes
    const age = mod(t * 0.45 + k / puffs, 1)
    const reach = 0.5 + a * 0.9
    const sx = x + px - age * 24 * reach + Math.sin(k * 2.3 + t) * 3 + hash(k, 611) * 10 * a
    const sy = y + py - age * (py + 18) * reach
    const rad = 1.5 + age * (3 + a * 5)
    r.disc(sx + 1, sy + 1, rad, SMOKE_SHADE)
    r.disc(sx, sy, rad, SMOKE)
  }
}

function distanceBoard(r: Raster, x: number, y: number, label: string, p: Palette): void {
  const w = textWidth(label) + 4
  r.rect(x - 1, y - 18, 2, 18, p.roadShade)
  r.rect(x - w / 2 - 1, y - 27, w + 2, 11, NIGHT_PX)
  r.rect(x - w / 2, y - 26, w, 9, BOARD_PX)
  drawText(r, label, Math.round(x - w / 2 + 2), y - 24, NIGHT_PX)
}

// ---------- the frame ----------

function skyRows(c: FrameCaches, key: string, w: number, p: Palette): Uint32Array {
  let rows = c.sky.get(key)
  if (rows) return rows
  rows = new Uint32Array(w * MID_BASE)
  for (let y = 0; y < MID_BASE; y++) {
    const f = clamp(y / HORIZON, 0, 0.999) * 3
    const i = Math.floor(f)
    const seam = clamp((f - i - 0.62) / 0.38, 0, 1)
    const lo = p.sky[Math.min(3, i) as 0 | 1 | 2 | 3]
    const hi = p.sky[Math.min(3, i + 1) as 0 | 1 | 2 | 3]
    for (let x = 0; x < w; x++) rows[y * w + x] = (seam > bayer(x, y) ? hi : lo) >>> 0
  }
  if (c.sky.size >= SKY_CACHE_MAX) {
    const oldest = c.sky.keys().next().value
    if (oldest !== undefined) c.sky.delete(oldest)
  }
  c.sky.set(key, rows)
  return rows
}

export function renderFrame(r: Raster, s: SceneInput, c: FrameCaches): FrameShown {
  const shown: FrameShown = { boards: [], cast: [] }
  const { world, artW: AW, animS: t, weather: wv } = s
  const road = s.road ?? hillsRoad(world)
  const AH = r.h
  const seed = world.seed % 100000
  const nt = Math.round(clamp(s.night, 0, 1) * 4)
  const oc = Math.round(clamp(wv.overcast, 0, 1) * 3)
  const P = (b: BiomeId) => paletteFor(b, nt, oc)
  const camPx = s.cameraM * PX_PER_M - s.riderX // world px at the screen's left edge
  const mAt = (x: number) => s.cameraM + (x - s.riderX) / PX_PER_M
  const mixAtLayer = (L: number, p: number) => biomeAt(world, L / p / PX_PER_M)
  const wc = biomeAt(world, mAt(AW / 2))
  const dom = wc.t < 0.5 ? wc.a : wc.b
  const fogCol = P(dom).sky[3]
  const has = (b: BiomeId) => wc.a === b || wc.b === b

  // sky, dissolving from one biome's to the next
  {
    const a = skyRows(c, `${wc.a}|${nt}|${oc}|${AW}`, AW, P(wc.a))
    r.px.set(a.subarray(0, AW * MID_BASE), 0)
    if (wc.t > 0) {
      const b = skyRows(c, `${wc.b}|${nt}|${oc}|${AW}`, AW, P(wc.b))
      for (let y = 0; y < MID_BASE; y++) for (let x = 0; x < AW; x++) if (wc.t > bayer(x, y)) r.px[y * AW + x] = b[y * AW + x] ?? 0
    }
  }

  // the sun, or the moon and stars
  if (oc < 2) {
    const p = P(dom)
    if (nt >= 2) {
      for (let i = 0; i < 46; i++) r.set(hash(i, 201) * AW, 24 + hash(i, 202) * (HORIZON - 40), hash(i, 203) > 0.75 ? p.sun : p.sunRing)
      const mx = AW - MOON[0]
      r.disc(mx, MOON[1], MOON[2], p.sun)
      r.disc(mx + MOON[2] * 0.45, MOON[1] - MOON[2] * 0.2, MOON[2] * 0.85, p.sky[1])
    } else {
      const [sx, sy, sr] = BIOMES[dom].sun
      const X = AW - sx
      r.disc(X, sy, sr + 2, p.sunRing)
      r.disc(X, sy, sr, p.sun)
      if (dom === 'coast') for (let k = 2; k < sr; k += 3) r.rect(X - sr, sy + k, sr * 2 + 1, 1, p.sky[3])
    }
  }

  // clouds, drifting
  {
    const spacing = 96
    const L0 = camPx * 0.05 + t * 3
    for (let i = Math.floor((L0 - 80) / spacing); i <= Math.floor((L0 + AW + 80) / spacing); i++) {
      const b = hash(i, 77) < wc.t ? wc.b : wc.a
      const B = BIOMES[b]
      const p = P(b)
      if (hash(i, 31) > B.cloudDensity + wv.overcast * 0.5) continue
      const x = i * spacing + hash(i, 32) * 50 - L0
      const y = 10 + hash(i, 33) * (b === 'coast' ? 60 : 50)
      const k = 0.6 + hash(i, 34) * 0.8
      if (B.clouds === 'puffy') {
        r.disc(x + 9 * k, y + 2, 6 * k, p.cloudShade)
        r.disc(x + 19 * k, y - 2 * k + 2, 9 * k, p.cloudShade)
        r.disc(x + 31 * k, y + 2, 7 * k, p.cloudShade)
        r.disc(x + 8 * k, y, 6 * k, p.cloud)
        r.disc(x + 18 * k, y - 3 * k, 9 * k, p.cloud)
        r.disc(x + 30 * k, y - k, 7 * k, p.cloud)
        r.rect(x + 4 * k, y, 32 * k, 4 * k, p.cloud)
        r.rect(x + 4 * k, y + 4 * k, 32 * k, 1, p.cloudShade)
      } else if (B.clouds === 'thin') {
        r.rect(x, y, 46 * k, 2, p.cloud)
        r.rect(x + 10 * k, y - 2, 20 * k, 2, p.cloud)
        r.rect(x + 4 * k, y + 2, 38 * k, 1, p.cloudShade)
      } else {
        r.rect(x, y, 70 * k, 2, p.cloud)
        r.rect(x + 8 * k, y + 2, 46 * k, 1, p.cloudShade)
        r.rect(x + 20 * k, y - 2, 30 * k, 1, p.cloud)
      }
    }
    if (has('coast') && nt < 2) {
      const gull = hex('#2e2a4a')
      for (let i = 0; i < 4; i++) {
        const gx = mod(i * 97 - t * (10 + i * 2) - camPx * 0.1, AW + 40) - 20
        const gy = 40 + i * 13 + Math.sin(t + i) * 4
        const flap = Math.floor(t * 4 + i) % 2
        r.rect(gx, gy + flap, 2, 1, gull)
        r.rect(gx + 2, gy + 1 - flap, 1, 1, gull)
        r.rect(gx + 3, gy + flap, 2, 1, gull)
      }
    }
  }

  // far range: the whole layer dissolves into the next biome's over the blend
  {
    const off = camPx * 0.12
    const base = Math.floor(off)
    let prevH: number | null = null
    for (let x = -1; x <= AW; x++) {
      const L = base + x
      const h = lerp(farHeight(wc.a, L, seed), farHeight(wc.b, L, seed), wc.t)
      const b = wc.t > bayer(L, L >> 2) ? wc.b : wc.a
      const p = P(b)
      const top = HORIZON - h
      const bottom = b === 'coast' ? HORIZON : MID_BASE
      if (h > 0.5) r.rect(x, top, 1, Math.max(0, bottom - top), p.far)
      if (b === 'city') {
        const local = mod(L, 16)
        const tower = Math.floor(L / 16)
        if (local === 15) r.rect(x, top, 1, bottom - top, p.farShade)
        else if (local === 2) r.rect(x, top, 1, bottom - top, p.farHi)
        if (local % 3 === 0 && local > 2) for (let y = Math.floor(top) + 3; y < bottom - 2; y += 4) if (hash(tower * 977 + local * 31 + y, 23) > 0.86) r.set(x, y, p.lit)
        if (local === 9 && hash(tower, 19) > 0.6) {
          r.rect(x, top - 7, 1, 7, p.farShade)
          r.set(x, top - 8, p.light)
        }
      } else if (h > 0.5) {
        const rising = h >= (prevH ?? h)
        r.rect(x, top, 1, Math.min(h, 4 + h * 0.18), rising ? p.farHi : p.farShade)
        if (b === 'mountains' && h > 64) r.rect(x, top, 1, (h - 64) * 0.7 + 2 + hash(L, 41) * 2, rising ? p.snow : p.snowShade)
      }
      if (b === 'coast') r.rect(x, HORIZON, 1, MID_BASE - HORIZON, p.water)
      prevH = h
    }
    if (has('coast')) {
      const p = P('coast')
      const sunX = nt >= 2 ? AW - MOON[0] : AW - BIOMES.coast.sun[0]
      for (let row = 0; row < 9; row++) {
        const y = HORIZON + 2 + row * 3
        for (let i = 0; i < Math.ceil(AW / 38); i++) {
          const x = mod(hash(row * 31 + i, 51) * AW - t * (6 + row) - camPx * 0.12 * (1 + row * 0.15), AW + 20) - 10
          r.rect(x, y, 2 + hash(row * 31 + i, 52) * 5, 1, Math.abs(x - sunX) < 30 ? p.waterHi : p.waterShade)
        }
        r.rect(sunX - (10 + row * 2), y, (20 + row * 4) * (0.5 + 0.5 * Math.sin(t * 3 + row)), 1, p.waterHi)
      }
    }
  }
  fog(r, fogCol, wv.fog * 0.75, 0, MID_BASE)
  fog(r, DUST_HAZE, wv.dust * 0.45, 0, MID_BASE)

  // mid range: fixed in its layer, so it changes biome where the layer does
  {
    const pL = 0.3
    const base = Math.floor(camPx * pL)
    let prev: number | null = null
    for (let x = -1; x <= AW; x++) {
      const L = base + x
      const m = mixAtLayer(L, pL)
      const b = pick(m, L, 1)
      const p = P(b)
      const h = lerp(midHeight(m.a, L, seed), midHeight(m.b, L, seed), m.t)
      if (h < 0.5) {
        prev = h
        continue
      }
      const top = MID_BASE - h
      if (b === 'meadow') {
        const patch = Math.floor(L / 34)
        const split = top + h * 0.45
        const cols = [p.mid, p.field, p.midShade, p.midHi]
        r.rect(x, top, 1, split - top, cols[Math.floor(hash(patch, 61) * 4)] ?? p.mid)
        r.rect(x, split, 1, MID_BASE - split, cols[Math.floor(hash(patch, 62) * 4)] ?? p.mid)
        r.rect(x, split, 1, 1, p.objShade)
        if (mod(L, 34) === 0) r.rect(x, top, 1, h, p.objShade)
        r.rect(x, top, 1, 1, p.midHi)
        if (mod(L, 11) === 0 && hash(L, 63) > 0.45) r.disc(x, top - 1, 2, p.objShade)
      } else if (b === 'mountains') {
        r.rect(x, top, 1, h, p.mid)
        r.rect(x, MID_BASE - h * 0.3, 1, h * 0.3, p.midShade)
        r.rect(x, top + 1 + Math.floor(hash(L, 64) * h * 0.6), 1, 1, p.midHi)
        if (prev !== null && h > prev) r.rect(x, top, 1, 2, p.midHi)
      } else if (b === 'canyon') {
        r.rect(x, top, 1, h, p.mid)
        for (let y = Math.ceil(top / 7) * 7; y < MID_BASE; y += 7) r.rect(x, y, 1, 2 + (Math.floor(y / 7) % 2), p.midShade)
        r.rect(x, top, 1, 1, p.midHi)
        if (prev !== null && h > prev + 1) r.rect(x, top, 1, h * 0.6, p.midHi)
      } else if (b === 'coast') {
        r.rect(x, top, 1, h, prev !== null && h < prev ? p.midShade : p.mid)
        r.rect(x, top, 1, 2, p.grass)
      } else {
        const blk = Math.floor(L / 28)
        const local = mod(L, 28)
        const tank = hash(blk, seed + 28) > 0.55 && local >= 10 && local <= 16
        const roof = tank ? top + 5 : top
        r.rect(x, roof, 1, MID_BASE - roof, [p.mid, p.midShade, p.field][Math.floor(hash(blk, 29) * 3)] ?? p.mid)
        if (tank) r.rect(x, top, 1, 5, p.accentShade)
        r.rect(x, roof, 1, 1, p.midHi)
        if (local === 27) r.rect(x, roof, 1, MID_BASE - roof, p.dark)
        if (local > 3 && local < 26 && (local % 5 === 1 || local % 5 === 2))
          for (let y = Math.round(roof) + 3; y < MID_BASE - 3; y += 6) r.rect(x, y, 1, 3, hash(blk * 131 + Math.floor(local / 5) * 17 + y, 30) > 0.62 ? p.lit : p.dark)
      }
      prev = h
    }
  }
  // each later pass only covers the rows its own layer reaches, so the sky isn't fogged over and over
  fog(r, fogCol, wv.fog * 0.5, MID_BASE - 60, MID_BASE + 6)

  // the verge behind the road
  {
    const base = Math.floor(camPx)
    for (let x = 0; x <= AW + 8; x += 8) {
      const m = biomeAt(world, (base + x) / PX_PER_M)
      r.rect(x - mod(base, 8) - 8, MID_BASE, 16, AH - MID_BASE, P(pick(m, (base + x) >> 3, 2)).grass)
    }
    for (let row = 0; row < 8; row++) {
      const y = MID_BASE + 2 + row * 3
      const offR = camPx * (0.5 + row * 0.06)
      for (let i = 0; i < Math.ceil(AW / 27); i++) {
        const x = mod(hash(row * 17 + i, 71) * AW * 2 - offR, AW + 16) - 8
        r.rect(x, y, 3 + hash(i, row) * 6, 1, P(biomeAt(world, mAt(x)).a).grassShade)
      }
    }
  }

  // tree line
  {
    const pL = 0.55
    const sp = 22
    const off = camPx * pL
    for (let i = Math.floor((off - 40) / sp); i <= Math.floor((off + AW + 40) / sp); i++) {
      const Lw = i * sp + hash(i, 5) * 14
      const m = mixAtLayer(Lw, pL)
      const b = hash(i, 6) < m.t ? m.b : m.a
      const p = P(b)
      const x = Lw - off
      const y = OBJ_BASE
      const q = hash(i, 7)
      if (b === 'meadow') {
        if (mod(i, 9) === 0 && hash(i, 8) > 0.3) barn(r, x, y, p)
        else if (q < 0.45) roundTree(r, x, y, 6 + hash(i, 9) * 4, p)
        else if (q < 0.6) haybale(r, x, y, p)
      } else if (b === 'mountains') {
        if (mod(i, 11) === 0) cabin(r, x, y, p)
        else if (q < 0.75) pine(r, x, y, 20 + hash(i, 9) * 16, p, true)
      } else if (b === 'canyon') {
        if (q < 0.22) {
          const hh = 14 + hash(i, 9) * 14
          for (let k = 0; k < hh; k++) {
            const w = lerp(2, 5, k / hh) + (Math.floor(k / 5) % 2)
            r.rect(x - w, y - hh + k, w * 2, 1, p.rock)
            r.rect(x + w - 2, y - hh + k, 2, 1, p.rockShade)
          }
          r.disc(x, y - hh, 4, p.mid)
          r.rect(x - 3, y - hh - 3, 4, 1, p.midHi)
        } else if (q < 0.42) cactus(r, x, y, 10 + hash(i, 9) * 6, p, i)
      } else if (b === 'coast') {
        if (mod(i, 13) === 0) {
          const [lx, ly] = lighthouse(r, x, y, p)
          if (nt >= 2) {
            // a slow sweeping beam at night, never a blink
            const sw = Math.sin(t * 0.45 + i)
            const len = 110 * Math.abs(sw)
            const dir = sw < 0 ? -1 : 1
            for (let k = 4; k < len; k++) {
              const spread = Math.floor(k * 0.1)
              r.blendRect(lx + dir * k, ly - spread, 1, spread * 2 + 1, p.lit, 0.375)
            }
          }
        } else if (q < 0.35) {
          r.disc(x, y - 3, 4, p.obj)
          r.disc(x - 1, y - 4, 2, p.objHi)
        }
      } else if (q < 0.3) roundTree(r, x, y, 5 + hash(i, 9) * 3, p)
    }

    // the city's tram viaduct, and an empty tram along it
    const base = Math.floor(off)
    const deckY = OBJ_BASE - 30
    const pc = P('city')
    for (let x = -1; x <= AW; x++) {
      const L = base + x
      if (weightOf(mixAtLayer(L, pL), 'city') <= bayer(L, 3)) continue
      r.rect(x, deckY - 1, 1, 1, pc.accent2)
      r.rect(x, deckY, 1, 4, pc.accent)
      r.rect(x, deckY + 4, 1, 1, pc.accentShade)
      const k = mod(L, 40)
      if (k < 4) r.rect(x, deckY + 5, 1, OBJ_BASE - deckY - 5, k === 3 ? pc.accentShade : pc.accent)
      else {
        const bot = deckY + 8 + Math.round((1 - Math.sin(((k - 4) / 36) * Math.PI)) * 14)
        r.rect(x, deckY + 5, 1, bot - deckY - 5, pc.accent)
        r.rect(x, bot, 1, 1, pc.accentShade)
      }
    }
    const tx = mod(t * 34 - off + 900, 1800) - 300
    if (weightOf(mixAtLayer(tx + off, pL), 'city') > 0.5) {
      for (let car = 0; car < 3; car++) {
        const cx = tx + car * 24
        r.rect(cx, deckY - 10, 22, 9, pc.accent2)
        r.rect(cx, deckY - 10, 22, 1, pc.accentShade)
        r.rect(cx, deckY - 2, 22, 1, pc.light)
        for (let wdw = 2; wdw < 20; wdw += 5) r.rect(cx + wdw, deckY - 8, 3, 3, pc.lit)
      }
      r.rect(tx + 30, deckY - 14, 1, 4, pc.dark)
      r.rect(tx + 27, deckY - 14, 7, 1, pc.dark)
    }

    // now and then a billboard, standing back among the trees
    if (s.billboards) {
      const frame = Math.floor(t * 4)
      for (const b of boardsInView(world, AW, s.riderX, s.cameraM, s.night, s.billboards)) {
        shown.boards.push(b)
        const m = mixAtLayer(b.x + off, pL)
        billboard(r, b.x, OBJ_BASE, b.id, frame, P(m.t < 0.5 ? m.a : m.b), nt >= 2)
        if (s.smoke && s.smoke.n === b.n && s.smoke.amount > 0) smokeOver(r, b.x, OBJ_BASE, b.id, s.smoke.amount, t)
      }
    }
  }
  fog(r, fogCol, wv.fog * 0.3, OBJ_BASE - 60, OBJ_BASE)

  // the road, and the ground or river under it
  {
    const base = Math.floor(camPx)
    for (let x = -1; x <= AW; x++) {
      const L = base + x
      const m = L / PX_PER_M
      const mx = biomeAt(world, m)
      const b = pick(mx, L, L >> 3)
      const p = P(b)
      const top = Math.round(ROAD_BASE - road.height(m))
      r.rect(x, top, 1, 1, p.curb)
      r.rect(x, top + 1, 1, BAND - 1, p.road)
      r.rect(x, top + BAND - 1, 1, 1, p.roadShade)
      if (mod(L, 26) < 13) r.rect(x, top + 6, 1, 1, p.roadLine)
      const gt = top + BAND
      if (b === 'city') {
        if (road.bridge(m) > 0.5) {
          r.rect(x, gt, 1, AH - gt, p.water)
          r.rect(x, gt, 1, 3, p.dark)
          if (mod(L + Math.floor(t * 3), 11) === 0) r.set(x, gt + 6 + Math.floor(hash(L, 86) * (AH - gt - 8)), p.waterHi)
        } else {
          r.rect(x, gt, 1, AH - gt, p.dirt)
          r.rect(x, gt, 1, 1, p.dirtHi)
          if (mod(L, 12) === 0) r.rect(x, gt, 1, AH - gt, p.dirtShade)
          else for (let y = gt + 6; y < AH; y += 6) r.set(x, y, p.dirtShade)
        }
        continue
      }
      r.rect(x, gt, 1, AH - gt, p.dirt)
      r.rect(x, gt, 1, 1, p.dirtHi)
      r.set(x, gt + 3 + Math.floor(hash(L, 81) * (AH - gt)), p.dirtShade)
      if (hash(L, 82) > 0.6) r.set(x, gt + 2 + Math.floor(hash(L, 83) * (AH - gt)), p.dirtHi)
    }
    // the bridge's far truss, behind the riders
    const pc = P('city')
    for (let x = -1; x <= AW; x++) {
      const L = base + x
      const m = L / PX_PER_M
      if (road.bridge(m) < 0.98) continue
      const top = ROAD_BASE - road.height(m)
      const H = 30
      const k = mod(L, 24)
      r.rect(x, top - H, 1, 2, pc.accentShade)
      if (k === 0) r.rect(x, top - H, 1, H, pc.accentShade)
      r.set(x, top - H + Math.round((k < 12 ? k / 12 : (24 - k) / 12) * (H - 1)), pc.accent)
    }
  }

  // the roadside, behind the riders
  {
    const sp = 30
    for (let i = Math.floor((camPx - 60) / sp); i <= Math.floor((camPx + AW + 60) / sp); i++) {
      const wx = i * sp
      const m = wx / PX_PER_M
      const mx = biomeAt(world, m)
      const b = hash(i, 15) < mx.t ? mx.b : mx.a
      const p = P(b)
      const x = wx - camPx
      const y = Math.round(ROAD_BASE - road.height(m))
      const q = hash(i, 16)
      const fence = hash(Math.floor(i / 5), 17) > 0.45
      const y2 = () => ROAD_BASE - road.height((wx + sp) / PX_PER_M)
      if (b === 'meadow') {
        if (fence) {
          r.rect(x, y - 7, 2, 7, p.accent2)
          const e = y2()
          for (const hh of [5, 3]) for (let k = 0; k < sp; k++) r.set(x + k, lerp(y, e, k / sp) - hh, p.accent2)
        }
        if (q < 0.16) roundTree(r, x + 12, y, 10 + hash(i, 18) * 5, p)
        else if (q > 0.7) {
          r.set(x + 8, y - 2, p.flower1)
          r.set(x + 14, y - 1, p.flower2)
          r.set(x + 20, y - 2, p.flower1)
        }
      } else if (b === 'mountains') {
        if (q < 0.32) pine(r, x + 10, y, 28 + hash(i, 18) * 14, p, false)
        else if (q < 0.46) boulder(r, x + 6, y + 1, 4 + hash(i, 19) * 3, p)
      } else if (b === 'canyon') {
        if (q < 0.22) cactus(r, x + 8, y, 16 + hash(i, 18) * 10, p, i)
        else if (q < 0.34) {
          r.disc(x + 6, y - 2, 3, p.obj)
          r.set(x + 5, y - 5, p.flower1)
        } else if (q < 0.46) boulder(r, x + 6, y + 1, 3 + hash(i, 19) * 3, p)
      } else if (b === 'coast') {
        if (fence) {
          r.rect(x, y - 6, 2, 6, p.trunk)
          const e = y2()
          for (let k = 0; k < sp; k++) r.set(x + k, lerp(y, e, k / sp) - 4, p.trunk)
        }
        if (q < 0.4) for (let j = 0; j < 4; j++) r.rect(x + 6 + j * 2, y - (2 + (j % 2) * 2), 1, 2 + (j % 2) * 2, p.obj)
      } else if (mod(i, 2) === 0) {
        // a street lamp, lit at night with a steady pool of light
        if (nt >= 2) {
          r.blendDisc(x + 4, y - 20, 6, p.flower2, 0.25)
          r.blendDisc(x + 4, y - 20, 3, p.flower2, 0.25)
          for (let k = 0; k < 20; k++) r.blendRect(x + 4 - k * 0.45, y - 20 + k, k * 0.9 + 1, 1, p.flower2, 0.125)
        }
        r.rect(x, y - 24, 1, 24, p.dark)
        r.rect(x, y - 24, 4, 1, p.dark)
        r.rect(x + 3, y - 23, 2, 1, p.lit)
      } else if (q < 0.35) {
        r.rect(x + 6, y - 3, 8, 3, p.accentShade)
        roundTree(r, x + 10, y - 3, 6, p)
      } else if (q < 0.5) {
        r.rect(x + 6, y - 4, 9, 1, p.trunk)
        r.rect(x + 6, y - 6, 9, 1, p.trunk)
        r.rect(x + 7, y - 3, 1, 3, p.dark)
        r.rect(x + 13, y - 3, 1, 3, p.dark)
      } else if (q < 0.58) {
        r.rect(x + 8, y - 5, 3, 5, p.light)
        r.rect(x + 7, y - 4, 5, 1, p.light)
      }
    }
    // a board at every whole kilometre or mile of the real ride
    if (s.boards) {
      const u = s.boards.unitM
      for (let n = Math.max(1, Math.ceil(mAt(-30) / u)); n * u <= mAt(AW + 30); n++) {
        const m = n * u
        const x = s.riderX + (m - s.cameraM) * PX_PER_M
        distanceBoard(r, x, Math.round(ROAD_BASE - road.height(m)), `${n} ${s.boards.label}`, P(biomeAt(world, m).a))
      }
    }
  }
  fog(r, fogCol, wv.fog * 0.15, OBJ_BASE - 60, AH)

  // tumbleweed across the canyon road
  if (has('canyon')) {
    const p = P('canyon')
    const ph = mod(t, 9) / 9
    const x = lerp(AW + 20, -20, ph)
    const y = ROAD_BASE - road.height(mAt(x)) + 8 - Math.abs(Math.sin(ph * 24)) * 6
    for (let j = 0; j < 10; j++) r.set(x + Math.cos(ph * 40 + j) * 4, y - 4 + Math.sin(ph * 40 + j * 1.7) * 4, p.accent)
  }

  // the riders
  for (const k of s.cast) {
    const m = mAt(k.x)
    const sprite = c.sprites.get({
      kind: k.kind,
      frame: pedalFrame(k.crankRad),
      spoke: spokeFrame(k.wheelM),
      tilt: tiltStep(shapeSlope(road, m)),
      standing: k.standing,
      jerseyHue: k.jerseyHue,
      look: k.look,
    })
    shown.cast.push(castBox(k.kind, k.x, road.height(m), sprite, k.bob ?? 0))
    const bob = k.bob ?? 0
    const X = Math.round(k.x)
    const Y = Math.round(ROAD_BASE - road.height(m) + LANE[k.kind])
    // a ghost casts no shadow, carries no lights and lets the road show through
    if (k.kind === 'ghost') {
      r.blendBlit(sprite, X - sprite.ox, Y - sprite.oy - bob, GHOST_ALPHA)
      continue
    }
    r.rect(X - 12, Y, 24, 1, P(biomeAt(world, m).a).roadShade)
    const lights = s.night > 0.3 && k.kind !== 'hog'
    if (lights) for (let q = 0; q < 46; q++) r.blendRect(X + 13 + q, Y - 18 + q * 0.37 - q * 0.11, 1, q * 0.22 + 1, LAMP, Math.round(0.2 * s.night * 8) / 8)
    r.blit(sprite, X - sprite.ox, Y - sprite.oy - bob)
    if (lights) {
      r.set(X + 12, Y - 19 - bob, FRONT_LIGHT)
      r.set(X - 9, Y - 18 - bob, REAR_LIGHT)
    }
  }

  // the foreground, nearer than the riders
  {
    const pL = 1.35
    const sp = 46
    const off = camPx * pL
    for (let i = Math.floor((off - 20) / sp); i <= Math.floor((off + AW + 20) / sp); i++) {
      if (hash(i, 91) > 0.55) continue
      const x = i * sp + hash(i, 92) * 20 - off
      const b = biomeAt(world, mAt(x)).a
      const p = P(b)
      const y = AH - 1 - hash(i, 93) * 4
      if (b === 'canyon') {
        r.disc(x, y, 2, p.rock)
        r.set(x - 1, y - 2, p.accent2)
      } else if (b === 'city') {
        r.rect(x - 3, y - 1, 7, 2, p.dark)
        for (let j = -2; j <= 2; j += 2) r.set(x + j, y - 1, p.dirtShade)
      } else {
        const c1 = b === 'coast' ? p.obj : p.grassShade
        const c2 = b === 'coast' ? p.objHi : p.grass
        for (let j = -3; j <= 3; j++) r.rect(x + j, y - (4 - Math.abs(j)) - (j % 2 ? 0 : 2), 1, 4 - Math.abs(j) + (j % 2 ? 0 : 2), j < 0 ? c1 : c2)
        if (b === 'meadow' && hash(i, 94) > 0.5) r.set(x, y - 7, p.flower1)
        if (b === 'mountains' && hash(i, 94) > 0.5) r.set(x + 1, y - 6, p.flower1)
      }
    }
  }

  drawWeather(r, s, road, mAt)
  return shown
}

/** A see-through layer of fog or haze, in eighths, the way 16-bit colour maths blended. */
function fog(r: Raster, col: Pixel, amount: number, y0: number, y1: number): void {
  const a = Math.round(clamp(amount, 0, 1) * 0.85 * 8) / 8
  if (a > 0) r.blendRect(0, y0, r.w, y1 - y0, col, a)
}

function drawWeather(r: Raster, s: SceneInput, road: RoadShape, mAt: (x: number) => number): void {
  const { animS: t, weather: wv } = s
  const AW = r.w
  const AH = r.h
  const camPx = s.cameraM * PX_PER_M
  const night = clamp(s.night, 0, 1)
  if (wv.rain > 0.02) {
    const c = mix(hex('#c4d2e8'), hex('#5a688a'), night)
    const n = Math.round((150 * wv.rain * AW) / 384)
    for (let i = 0; i < n; i++) {
      const h1 = hash(i, 401)
      const h2 = hash(i, 402)
      const h3 = hash(i, 403)
      const x = mod(h1 * 1600 - t * (70 + h3 * 30) - camPx * 0.6, AW + 20) - 10
      const y = mod(h2 * AH + t * (230 + h3 * 60), AH + 10) - 10
      r.set(x, y, c)
      r.set(x - 1, y + 1, c)
      if (h3 > 0.45) r.set(x - 2, y + 2, c)
    }
    for (let i = 0; i < Math.round(16 * wv.rain); i++) {
      const x = hash(i * 7 + Math.floor(t * 6), 404) * AW
      const y = ROAD_BASE - road.height(mAt(x)) + 2 + Math.floor(hash(i, 405) * 8)
      r.set(x, y, c)
      r.set(x + 1, y - 1, c)
      r.set(x - 1, y - 1, c)
    }
  }
  if (wv.snow > 0.02) {
    const c = mix(hex('#ffffff'), hex('#b8c2dc'), night)
    const n = Math.round((130 * wv.snow * AW) / 384)
    for (let i = 0; i < n; i++) {
      const h1 = hash(i, 411)
      const h2 = hash(i, 412)
      const h3 = hash(i, 413)
      const x = mod(h1 * 1600 + Math.sin(t * 0.9 + i) * 6 - camPx * (0.25 + h3 * 0.6), AW + 10) - 5
      const y = mod(h2 * AH + t * (16 + h3 * 16), AH)
      r.rect(x, y, h3 > 0.72 ? 2 : 1, h3 > 0.72 ? 2 : 1, c)
    }
  }
  if (wv.dust > 0.02) {
    const c = hex('#f2d3a0')
    const n = Math.round((80 * wv.dust * AW) / 384)
    for (let i = 0; i < n; i++) {
      const h1 = hash(i, 421)
      const h2 = hash(i, 422)
      const h3 = hash(i, 423)
      const x = mod(h1 * 1600 - t * (60 + h3 * 70) - camPx * (0.6 + h3), AW + 20) - 10
      const y = 80 + h2 * 130 + Math.sin(t * 1.3 + i) * 3
      r.rect(x, y, h3 > 0.5 ? 2 : 1, 1, c)
    }
  }
}
