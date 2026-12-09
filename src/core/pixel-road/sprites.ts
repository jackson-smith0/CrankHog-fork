// The cast, drawn in pixels from a skeleton: the bike, then the legs solved to
// the pedals with two-bone IK, so the pedalling matches any cadence exactly.
// Each sprite is outlined in the brand's Night and cached by its pose.
//
// Sir Loin keeps his marks where the pixels allow (BRAND.md): the cap in the
// accent with the track's red and white stripes, a flat heavy lid, a monocle
// glint and its cord, and a tusk up in clear air that never touches the snout.
//
// A friend's ghost (a shared ride raced again) is the rider's own figure in
// greys with no hue to speak of, so it is never his pink, the coach's colours
// or your blue; the frame lays it over the road see-through (frame.ts).
import { BRAND } from './palettes'
import { alpha, hex, hsl, type Pixel } from './color'
import { clamp, mod } from './noise'
import type { Look } from '../wardrobe'
import { Canvas, H, OX, OY, PART, W, type Kit } from './sprite-parts'
import * as Wd from './sprites-wardrobe'

export type CastKind = 'rider' | 'coach' | 'hog' | 'ghost'
export const CAST_KINDS: readonly CastKind[] = ['rider', 'coach', 'hog', 'ghost']

export const PEDAL_FRAMES = 8
export const SPOKE_FRAMES = 3
export const TILT_DEG = 3
export const TILT_MAX = 5
/** Stand on the pedals above this drawn grade, sit again below the lower one, so the pose never flickers. */
export const STAND_ON_PCT = 4.5
export const STAND_OFF_PCT = 3.5
const WHEEL_R_M = 0.34

export type Vec = readonly [number, number]

/** The knee for a hip and a pedal, bending forward, with the bones kept at their lengths (the leg straightens when the pedal is out of reach). */
export function solveKnee(hip: Vec, pedal: Vec, l1: number, l2: number): Vec {
  const dx = pedal[0] - hip[0]
  const dy = pedal[1] - hip[1]
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-6)
  const th = Math.atan2(dy, dx)
  const al = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1))
  return [hip[0] + Math.cos(th - al) * l1, hip[1] + Math.sin(th - al) * l1]
}

export function pedalFrame(crankRad: number): number {
  return mod(Math.floor((crankRad / (Math.PI * 2)) * PEDAL_FRAMES), PEDAL_FRAMES)
}

/** Spokes cross every quarter turn, so the frames cycle over a quarter of a wheel's travel. */
export function spokeFrame(wheelM: number): number {
  return mod(Math.floor((wheelM / WHEEL_R_M / (Math.PI / 2)) * SPOKE_FRAMES), SPOKE_FRAMES)
}

/** The drawn slope as tilt steps of TILT_DEG, nose up on a climb. */
export function tiltStep(slope: number): number {
  return clamp(Math.round(-Math.atan(slope) / ((TILT_DEG * Math.PI) / 180)), -TILT_MAX, TILT_MAX) || 0
}

export function standingNext(prev: boolean, visualPct: number): boolean {
  return prev ? visualPct > STAND_OFF_PCT : visualPct > STAND_ON_PCT
}

export interface SpriteKey {
  kind: CastKind
  frame: number
  spoke: number
  tilt: number
  standing: boolean
  /** The coach's jersey, from the persona's hue. */
  jerseyHue?: number
  /** The rider's wardrobe (core/wardrobe); anyone else ignores it. */
  look?: Look
}

/** Pixel parts, kept beside the colours so tests can check how Sir Loin is put together. */
export { PART } from './sprite-parts'

export interface Sprite {
  w: number
  h: number
  /** The anchor (the road contact between the wheels) inside the sprite. */
  ox: number
  oy: number
  px: Uint32Array
  part: Uint8Array
  /** The bounds of its opaque pixels, relative to the anchor. */
  box: { x0: number; y0: number; x1: number; y1: number }
}


const NIGHT = hex(BRAND.night)
const BASE = {
  shorts: hex('#2e3a5c'),
  shortsFar: hex('#1f2842'),
  tire: hex('#171b26'),
  spoke: hex('#8a94a8'),
  hub: hex('#c8cfdb'),
}

/**
 * The coach's jersey from their hue. Hues are squeezed into 20°..290° first, so no coach ever rides in a pink,
 * magenta or rose (Sir Loin is the only pink thing on the road, BRAND.md), and they skip 200°..240°, the rider's
 * own Stayer Blue, so the coach never looks like you.
 */
export const JERSEY_HUES = { from: 20, to: 290, skip: [200, 240] } as const
export function coachJersey(hue: number): { jersey: Pixel; shade: Pixel } {
  const [s0, s1] = JERSEY_HUES.skip
  const span = JERSEY_HUES.to - JERSEY_HUES.from - (s1 - s0)
  let h = JERSEY_HUES.from + (mod(hue, 360) / 360) * span
  if (h >= s0) h += s1 - s0
  return { jersey: hsl(h, 0.72, 0.5), shade: hsl(h, 0.72, 0.36) }
}

/** The ghost's greys, kept here so a test can check none of them has a colour. */
export const GHOST_KIT = {
  jersey: '#d6d9de',
  jerseyShade: '#a8acb2',
  shorts: '#7c8088',
  shortsFar: '#5f6269',
  skin: '#e7e8eb',
  skinFar: '#babdc2',
  shoe: '#5f6269',
  frame: '#eff0f2',
  frameFar: '#a8acb2',
  tire: '#4b4e54',
  spoke: '#91959c',
  hub: '#cacdd2',
  helmet: '#f5f6f7',
  stripe: '#babdc2',
} as const

function kit(k: SpriteKey): Kit {
  if (k.kind === 'ghost') {
    const g = GHOST_KIT
    return {
      jersey: hex(g.jersey), jerseyShade: hex(g.jerseyShade), shorts: hex(g.shorts), shortsFar: hex(g.shortsFar), skin: hex(g.skin), skinFar: hex(g.skinFar), shoe: hex(g.shoe),
      frame: hex(g.frame), frameFar: hex(g.frameFar), tire: hex(g.tire), spoke: hex(g.spoke), hub: hex(g.hub), helmet: hex(g.helmet), stripe: hex(g.stripe), head: 'human',
    }
  }
  if (k.kind === 'rider' && k.look) return Wd.lookKit(k.look)
  if (k.kind === 'rider')
    return { ...BASE, jersey: hex(BRAND.stayer), jerseyShade: hex('#153f99'), skin: hex('#efb98f'), skinFar: hex('#c9906a'), shoe: hex('#1a2034'), frame: hex('#dfe5ee'), frameFar: hex('#9aa6b8'), helmet: hex('#f2f6fb'), stripe: hex(BRAND.azure), head: 'human' }
  if (k.kind === 'coach') {
    const { jersey, shade } = coachJersey(k.jerseyHue ?? 40)
    return { ...BASE, jersey, jerseyShade: shade, skin: hex('#a8754f'), skinFar: hex('#865a3a'), shoe: hex('#f2f6fb'), frame: hex('#2a2f3c'), frameFar: hex('#1b1f29'), helmet: hex('#1a2034'), stripe: jersey, head: 'human' }
  }
  return { ...BASE, jersey: hex(BRAND.hog), jerseyShade: hex(BRAND.hogShade), skin: hex(BRAND.hog), skinFar: hex(BRAND.hogShade), shoe: hex('#4a2e36'), frame: hex(BRAND.board), frameFar: hex('#a9b4c4'), helmet: hex(BRAND.azure), stripe: hex(BRAND.sprinter), head: 'hog' }
}

export function rasterSprite(key: SpriteKey): Sprite {
  const K = kit(key)
  const look = key.kind === 'rider' ? key.look : undefined
  const tilt = (key.tilt * TILT_DEG * Math.PI) / 180
  const cs = Math.cos(tilt)
  const sn = Math.sin(tilt)
  const P = (x: number, y: number): Vec => [OX + x * cs - y * sn, OY + x * sn + y * cs]
  const wheels = new Canvas()
  const body = new Canvas()

  // wheels, spokes turning in quarter turns
  const r = 7
  const sa = (key.spoke / SPOKE_FRAMES) * (Math.PI / 2)
  for (const hx of [-11, 11]) {
    const [cx, cy] = P(hx, -7)
    wheels.circle(cx, cy, r, K.tire, PART.wheel)
    wheels.circle(cx, cy, r - 1, K.tire, PART.wheel)
    if (look && Wd.wheelExtras(wheels, cx, cy, r, look.bike, hx < 0, K.tire)) continue
    for (const a of [sa, sa + Math.PI / 2]) {
      const dx = Math.cos(a) * (r - 1.5)
      const dy = Math.sin(a) * (r - 1.5)
      wheels.line(cx - dx, cy - dy, cx + dx, cy + dy, K.spoke, 1, PART.wheel)
    }
    wheels.dot(cx, cy, K.hub, PART.wheel)
  }

  // the skeleton, seated or standing
  const st = key.standing
  const BB: Vec = [-1, -6]
  const hip: Vec = st ? [0, -26] : [-5, -23]
  const shoulder: Vec = st ? [8, -31] : [5, -31]
  const head: Vec = K.head === 'hog' ? (st ? [12, -36] : [9, -36]) : st ? [12, -34] : [9, -34]
  const elbow: Vec = st ? [11, -25] : [8, -26]
  const hand: Vec = [11, -20]
  const ang = (key.frame / PEDAL_FRAMES) * Math.PI * 2
  const pedal = (a: number): Vec => [BB[0] + Math.cos(a) * 4, BB[1] + Math.sin(a) * 4]
  const near = pedal(ang)
  const far = pedal(ang + Math.PI)
  const L = (a: Vec, b: Vec, c: Pixel, th = 2) => {
    const A = P(a[0], a[1])
    const B = P(b[0], b[1])
    body.line(A[0], A[1], B[0], B[1], c, th)
  }
  const pen: Wd.Pen = { body, P, L }
  const leg = (p: Vec, isFar: boolean) => {
    const kn = solveKnee(hip, p, 10, 10)
    if (look) return Wd.leg(pen, look.pants, K, hip, kn, p, isFar)
    L(hip, kn, isFar ? K.shortsFar : K.shorts, 3)
    L(kn, p, isFar ? K.skinFar : K.skin, 2)
    L(p, [p[0] + 3, p[1]], K.shoe, 2)
  }
  if (look) Wd.cape(pen, look.jersey, shoulder)
  leg(far, true)
  L(BB, far, K.frameFar, 1)
  const seatTop: Vec = [-5, -19]
  const headTop: Vec = [7, -18]
  const headBot: Vec = [8, -14]
  const tube = look ? Wd.tubeWidth(look.bike) : 2
  L(BB, seatTop, K.frame, tube)
  L(seatTop, headTop, K.frame)
  L(BB, headBot, K.frame, tube)
  L(headTop, headBot, K.frame)
  L(headBot, [11, -7], K.frame)
  L(BB, [-11, -7], K.frame, 1)
  L(seatTop, [-11, -7], K.frame, 1)
  L([-8, -21], [-3, -21], K.shorts)
  L(headTop, [9, -20], K.frameFar, 1)
  if (look) {
    Wd.bars(pen, look.bike, K.frameFar)
    Wd.lugs(pen, look.bike, [seatTop, headTop, headBot])
    if (look.bike.frame === 'chariot') Wd.chariot(pen, look.bike)
  } else {
    L([9, -20], [12, -20], K.frameFar, 1)
    L([12, -20], [12, -17], K.frameFar, 1)
  }
  // the torso on a canvas of its own, so a jersey's pattern reaches only its pixels (never a frame in the same white)
  const torso = new Canvas()
  const T = (a: Vec, b: Vec, c: Pixel, th: number) => {
    const A = P(a[0], a[1])
    const B = P(b[0], b[1])
    torso.line(A[0], A[1], B[0], B[1], c, th)
  }
  T(hip, shoulder, K.jersey, 4)
  T([hip[0] + 1, hip[1] + 2], [shoulder[0] + 1, shoulder[1] + 2], K.jerseyShade, 1)
  if (look) Wd.jerseyPattern({ ...pen, body: torso }, look.jersey, K, hip, shoulder)
  body.paste(torso)
  leg(near, false)
  if (look) Wd.tunic(pen, look.pants, hip)
  {
    const c = P(BB[0], BB[1])
    body.circle(c[0], c[1], 2, K.frameFar)
  }
  L(BB, near, K.hub, 1)
  if (look) {
    Wd.arm(pen, look.jersey, K, shoulder, elbow, hand)
    if (look.bike.frame === 'chariot') Wd.horse(pen, look.bike)
  } else {
    L(shoulder, elbow, K.jersey)
    L(elbow, hand, K.skin)
  }

  const [hx, hy] = P(head[0], head[1])
  const X = Math.round(hx)
  const Y = Math.round(hy)
  if (K.head === 'human') {
    const hr = 3.6
    body.disc(X, Y, hr, K.skin)
    for (let dy = -Math.ceil(hr + 1); dy <= 0; dy++) {
      const q = (hr + 1) * (hr + 1) - dy * dy
      if (q < 0) continue
      const w = Math.round(Math.sqrt(q))
      body.rect(X - w, Y + dy - 1, 2 * w + 1, 1, K.helmet)
    }
    body.rect(Math.round(X + hr), Y - 2, 2, 1, K.helmet)
    if (look) Wd.helmet(body, look.helmet, X, Y)
  } else {
    const hr = 6
    body.disc(X, Y, hr, K.skin)
    // the snout, low at mouth height, and the nose on the end of it
    body.rect(X + 3, Y + 1, 6, 4, K.skin, PART.snout)
    body.rect(X + 9, Y + 1, 2, 4, K.skinFar, PART.snout)
    body.rect(X - 3, Y + hr - 1, 6, 1, K.skinFar)
    // the cap over the crown, its peak forward
    for (let dy = -Math.ceil(hr + 1); dy <= -2; dy++) {
      const q = (hr + 0.6) * (hr + 0.6) - dy * dy
      if (q < 0) continue
      const w = Math.round(Math.sqrt(q))
      body.rect(X - w, Y + dy, 2 * w + 1, 1, K.helmet)
    }
    body.rect(X + hr - 1, Y - 3, 4, 1, K.helmet)
    body.rect(X - 6, Y - 3, 12, 1, K.stripe)
    body.rect(X - 5, Y - 4, 10, 1, hex(BRAND.board))
    // the ear, flopped forward over the cap
    body.rect(X - 4, Y - 6, 3, 1, K.skinFar)
    body.rect(X - 3, Y - 5, 3, 1, K.skinFar)
    body.rect(X - 2, Y - 4, 3, 1, K.skinFar)
    // the tusk, up from the jaw into clear air: a row of air between it and the snout
    body.rect(X + 7, Y - 2, 1, 2, hex(BRAND.tusk), PART.tusk)
    body.dot(X + 8, Y - 3, hex(BRAND.tusk), PART.tusk)
  }

  body.outline(NIGHT)

  // details after the outline, so they stay crisp
  if (look) {
    Wd.helmetDetails(body, look.helmet, X, Y, K)
    if (look.bike.frame === 'chariot') Wd.horseEye(pen)
  } else if (K.head === 'human') {
    body.rect(X - 2, Y - 4, 3, 1, K.stripe)
    body.rect(X + 1, Y, 3, 1, NIGHT)
  } else {
    // a heavy lid, flat across the eye; a monocle glint and its cord
    body.rect(X + 1, Y - 1, 4, 1, NIGHT)
    body.rect(X + 2, Y, 2, 1, NIGHT)
    body.dot(X + 4, Y, hex(BRAND.board))
    body.dot(X + 1, Y + 2, NIGHT)
    body.dot(X, Y + 3, NIGHT)
    body.dot(X + 10, Y + 2, NIGHT, PART.snout)
    body.dot(X + 10, Y + 4, NIGHT, PART.snout)
  }

  const px = new Uint32Array(W * H)
  const part = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) {
    const b = body.px[i] ?? 0
    const w = wheels.px[i] ?? 0
    if (alpha(b)) {
      px[i] = b
      part[i] = body.part[i] ?? 0
    } else if (alpha(w)) {
      px[i] = w
      part[i] = PART.wheel
    }
  }
  let x0 = W
  let y0 = H
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (alpha(px[y * W + x] ?? 0)) {
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
  return { w: W, h: H, ox: OX, oy: OY, px, part, box: { x0: x0 - OX, y0: y0 - OY, x1: x1 - OX, y1: y1 - OY } }
}

/** Sprites by pose, oldest dropped first once it holds `max`. A ride uses a few dozen. */
export class SpriteCache {
  private readonly map = new Map<string, Sprite>()
  constructor(private readonly max = 256) {}
  get size(): number {
    return this.map.size
  }
  /** Lets every sprite go, for when the view closes or the ride ends. */
  clear(): void {
    this.map.clear()
  }
  get(k: SpriteKey): Sprite {
    const key = `${k.kind}|${k.frame}|${k.spoke}|${k.tilt}|${k.standing ? 1 : 0}|${k.kind === 'coach' ? Math.round(k.jerseyHue ?? 40) : ''}|${k.kind === 'rider' && k.look ? Wd.lookKey(k.look) : ''}`
    let s = this.map.get(key)
    if (s) {
      this.map.delete(key)
      this.map.set(key, s)
      return s
    }
    s = rasterSprite(k)
    this.map.set(key, s)
    if (this.map.size > this.max) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) this.map.delete(oldest)
    }
    return s
  }
}
