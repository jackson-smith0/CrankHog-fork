// The rider's wardrobe in pixels: the same look the 3D rider wears (core/wardrobe),
// drawn on the Pixel Road's skeleton. sprites.ts draws the rider as always and
// calls in here where a look changes something; the default outfit changes
// nothing, so the rider in it is pixel for pixel the one the road always drew.
//
// Everything is in the rider's own space (x forward, y up the screen negative,
// the road contact at 0) through `pen.P`, which tilts it with the road, except
// the helmet, which is drawn round the head's pixel like the head itself.
import { SKIN, type BikeLook, type HelmetLook, type JerseyLook, type Look, type PantsLook } from '../wardrobe'
import { hex, mix, type Pixel } from './color'
import { BRAND } from './palettes'
import { H, PART, W, type Canvas, type Kit } from './sprite-parts'

type Vec = readonly [number, number]

/** What the wardrobe draws with: the body canvas, the road's tilt, and a line in the rider's space. */
export interface Pen {
  body: Canvas
  P: (x: number, y: number) => Vec
  L: (a: Vec, b: Vec, c: Pixel, th?: number) => void
}

const NIGHT = hex(BRAND.night)
/** The Pixel Road rider's own shades, so the default outfit is drawn exactly as before; anything else is darkened toward Night. */
const SHADES: Record<string, string> = { '#1e59cd': '#153f99', '#2e3a5c': '#1f2842', '#efb98f': '#c9906a', '#dfe5ee': '#9aa6b8' }
const shade = (c: string): Pixel => (SHADES[c] ? hex(SHADES[c]) : mix(hex(c), NIGHT, 0.32))
const STEEL = hex('#c9ccd1')
const RIM = hex('#3b4252')
const DISC = hex('#2a2f3c')
/** The Roman set's red, wherever a piece doesn't name its own. */
const ROMAN_RED = '#a8212b'

const lerp = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

const keys = new WeakMap<Look, string>()

/** A key for the sprite cache: two looks that draw alike share sprites. Kept per look object, as the cache asks every frame. */
export function lookKey(look: Look): string {
  let key = keys.get(look)
  if (key === undefined) {
    key = JSON.stringify(look)
    keys.set(look, key)
  }
  return key
}

/** The rider's colours in a look. */
export function lookKit(look: Look): Kit {
  const { jersey: j, pants: p, bike: b, helmet: h } = look
  return {
    jersey: hex(j.base),
    jerseyShade: shade(j.base),
    shorts: hex(p.base),
    shortsFar: shade(p.base),
    skin: hex(SKIN),
    skinFar: shade(SKIN),
    shoe: hex('#1a2034'),
    frame: hex(b.colour),
    frameFar: shade(b.colour),
    tire: hex('#171b26'),
    spoke: hex(b.spokes ?? '#8a94a8'),
    hub: hex('#c8cfdb'),
    helmet: hex(h.shell),
    stripe: hex(h.trim),
    head: 'human',
  }
}

/** Fills a polygon in the rider's space, row by row with 2 px lines so a tilt leaves no gaps. */
function fill(pen: Pen, pts: readonly Vec[], c: Pixel): void {
  const ys = pts.map((p) => p[1])
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    const xs: number[] = []
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i]!
      const [x1, y1] = pts[(i + 1) % pts.length]!
      if ((y0 <= y && y < y1) || (y1 <= y && y < y0)) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0))
    }
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) pen.L([xs[i]!, y], [xs[i + 1]!, y], c, 2)
  }
}

// ---------- the bike ----------

/** Draws what a look changes about a wheel at (cx, cy); returns whether the spokes are hidden (a disc). */
export function wheelExtras(wheels: Canvas, cx: number, cy: number, r: number, b: BikeLook, rear: boolean, tire: Pixel): boolean {
  if (b.frame === 'gravel') wheels.circle(cx, cy, r + 1, tire, PART.wheel)
  if (b.wheels === 'disc' && rear) {
    wheels.disc(cx, cy, r - 2, DISC, PART.wheel)
    for (const a of [-2.2, -1.8, -1.4]) wheels.dot(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3), hex(b.trim), PART.wheel)
    return true
  }
  if (b.wheels === 'deep' || b.wheels === 'disc') {
    wheels.circle(cx, cy, r - 2, RIM, PART.wheel)
    wheels.dot(cx + r - 2, cy, hex(b.trim), PART.wheel)
  }
  return false
}

/** How thick the main tubes are, px. */
export const tubeWidth = (b: BikeLook): number => (b.frame === 'aero' || b.frame === 'tt' ? 3 : 2)

/** The bars beyond the stem, from (9, -20): drops, flared drops, bullhorns, or bullhorns with TT extensions. */
export function bars(pen: Pen, b: BikeLook, c: Pixel): void {
  const { L } = pen
  if (b.frame === 'track') {
    L([9, -20], [13, -21], c, 1)
    L([13, -21], [14, -23], c, 1)
  } else if (b.frame === 'tt') {
    L([9, -20], [12, -21], c, 1)
    L([9, -21], [16, -21], c, 1)
    L([10, -22], [12, -22], c, 1)
  } else {
    L([9, -20], [12, -20], c, 1)
    L([12, -20], b.frame === 'gravel' ? [13, -17] : [12, -17], c, 1)
  }
}

/** A steel frame's lugs, in its trim, at the joints. */
export function lugs(pen: Pen, b: BikeLook, joints: readonly Vec[]): void {
  if (b.frame !== 'steel') return
  for (const [x, y] of joints) {
    const [X, Y] = pen.P(x, y)
    pen.body.dot(X, Y, hex(b.trim))
  }
}

/** The chariot round the back wheel (axle at (-11, -7)): bronze sides, a red rail, a scrolled front, a scythe off the hub. */
export function chariot(pen: Pen, b: BikeLook): void {
  const bronze = hex(b.trim)
  const red = hex(b.spokes ?? ROMAN_RED)
  fill(
    pen,
    [
      [-19, -8],
      [-19, -13],
      [-16, -16],
      [-10, -17],
      [-4, -17],
      [-4, -8],
    ],
    bronze,
  )
  pen.L([-4, -17], [-2, -20], bronze, 2)
  pen.L([-17, -15], [-5, -16], red, 1)
  pen.L([-11, -7], [-21, -8], STEEL, 1)
  pen.L([-21, -8], [-23, -11], STEEL, 1)
}

/** The horse's head up on the stem, looking down the road, with a red mane. */
export function horse(pen: Pen, b: BikeLook): void {
  const bronze = hex(b.trim)
  pen.L([10, -19], [13, -26], bronze, 2)
  pen.L([13, -26], [17, -23], bronze, 2)
  pen.L([12, -28], [13, -27], bronze, 1)
  pen.L([9, -21], [11, -27], hex(b.spokes ?? ROMAN_RED), 1)
}

/** The horse's eye, after the outline so it stays sharp. */
export function horseEye(pen: Pen): void {
  const [X, Y] = pen.P(15, -25)
  pen.body.dot(X, Y, NIGHT)
}

// ---------- the rider ----------

/** A cape pinned at the shoulders and streaming back over the bike, drawn first so the rider stands in front of it. */
export function cape(pen: Pen, j: JerseyLook, shoulder: Vec): void {
  if (!j.cape) return
  const [sx, sy] = [shoulder[0] - 5, shoulder[1] + 31]
  const at = (x: number, y: number): Vec => [x + sx, y + sy]
  fill(pen, [at(6, -32), at(-6, -33), at(-18, -30), at(-25, -24), at(-21, -23), at(-23, -19), at(-16, -21), at(-12, -18), at(-6, -24), at(3, -28)], hex(j.cape))
}

/**
 * The jersey's pattern, over the torso's jersey pixels only (from `hip` to `shoulder`, 4 px thick): along the
 * spine from the hip and across it, negative at the back. `pen.body` holds the torso alone (and its shade line, which
 * keeps its own colour), so nothing else in the jersey's colour, like a white frame, takes the pattern.
 */
export function jerseyPattern(pen: Pen, j: JerseyLook, kit: Kit, hip: Vec, shoulder: Vec): void {
  if (j.pattern === 'plain') return
  const A = pen.P(hip[0], hip[1])
  const B = pen.P(shoulder[0], shoulder[1])
  const len = Math.hypot(B[0] - A[0], B[1] - A[1])
  const d = [(B[0] - A[0]) / len, (B[1] - A[1]) / len] as const
  const n = [-d[1], d[0]] as const
  const trim = j.trim.map(hex)
  const at = (along: number, across: number): Pixel | null => {
    const u = along / len
    switch (j.pattern) {
      case 'band':
        return u > 0.5 && u < 0.75 ? trim[0]! : null
      case 'hoops':
        return Math.floor(along / 2) % 2 === 1 ? trim[0]! : null
      case 'sash':
        return Math.abs(along - len * 0.5 + across * 1.6) < 1.1 ? trim[0]! : null
      case 'dots':
        return (Math.round(along) + 3 * Math.round(across)) % 4 === 0 ? trim[0]! : null
      case 'lanes': {
        if (u < 0.4) return null
        const row = Math.min(3, Math.max(0, Math.floor(across + 2)))
        return trim[row] ?? null
      }
      case 'cuirass':
        // a shine down the back, the shadow under the chest
        return across < -1.2 ? (trim[1] ?? null) : across > 1.2 && u > 0.3 ? (trim[0] ?? null) : null
      default:
        return null
    }
  }
  const box = { x0: Math.floor(Math.min(A[0], B[0]) - 3), x1: Math.ceil(Math.max(A[0], B[0]) + 3), y0: Math.floor(Math.min(A[1], B[1]) - 3), y1: Math.ceil(Math.max(A[1], B[1]) + 3) }
  const { body } = pen
  for (let y = Math.max(0, box.y0); y <= Math.min(H - 1, box.y1); y++)
    for (let x = Math.max(0, box.x0); x <= Math.min(W - 1, box.x1); x++) {
      if (body.px[y * W + x] !== kit.jersey >>> 0) continue
      const vx = x - A[0]
      const vy = y - A[1]
      const c = at(vx * d[0] + vy * d[1], vx * n[0] + vy * n[1])
      if (c !== null) body.dot(x, y, c)
    }
}

/** The arm: the sleeve, or a bare arm with a bronze bracer under a cuirass. */
export function arm(pen: Pen, j: JerseyLook, kit: Kit, shoulder: Vec, elbow: Vec, hand: Vec): void {
  const bare = j.pattern === 'cuirass'
  pen.L(shoulder, elbow, bare ? kit.skin : kit.jersey)
  pen.L(elbow, hand, kit.skin)
  if (bare) pen.L(lerp(elbow, hand, 0.25), lerp(elbow, hand, 0.8), hex(j.base))
}

/** A leg from the hip through the knee to the pedal, in the pants' pattern. */
export function leg(pen: Pen, p: PantsLook, kit: Kit, hip: Vec, knee: Vec, pedal: Vec, isFar: boolean): void {
  const { L } = pen
  const tone = (c: string): Pixel => (isFar ? shade(c) : hex(c))
  const shorts = isFar ? kit.shortsFar : kit.shorts
  const skin = isFar ? kit.skinFar : kit.skin
  if (p.pattern === 'greaves') {
    // bare legs under the tunic, and bronze down the shin with a guard on the knee
    L(hip, lerp(hip, knee, 0.45), shorts, 3)
    L(lerp(hip, knee, 0.45), knee, skin, 3)
    L(knee, pedal, skin, 2)
    L(lerp(knee, pedal, 0.82), lerp(knee, pedal, 0.98), tone(p.socks), 2)
    L(lerp(knee, pedal, 0.08), lerp(knee, pedal, 0.78), tone(p.trim), 3)
    L(knee, lerp(knee, pedal, 0.12), tone(p.trim), 3)
  } else {
    L(hip, knee, shorts, 3)
    if (p.pattern === 'panel') L(lerp(hip, knee, 0.1), lerp(hip, knee, 0.9), tone(p.trim), 1)
    L(knee, pedal, skin, 2)
    const cover = p.pattern === 'tights' ? 0.85 : p.pattern === 'warmers' ? 0.5 : p.pattern === 'knickers' ? 0.3 : 0
    if (cover) L(knee, lerp(knee, pedal, cover), shorts, 2)
    if (p.pattern === 'knickers') {
      L(lerp(knee, pedal, 0.3), pedal, tone(p.socks), 2)
      for (const t of [0.5, 0.75]) {
        const [X, Y] = pen.P(...lerp(knee, pedal, t))
        pen.body.dot(X, Y, tone(p.trim))
      }
    }
  }
  L(pedal, [pedal[0] + 3, pedal[1]], p.pattern === 'greaves' ? tone(p.socks) : kit.shoe, 2)
}

/** The tunic's skirt flaring over the near thigh, drawn after it. */
export function tunic(pen: Pen, p: PantsLook, hip: Vec): void {
  if (p.pattern !== 'greaves') return
  const at = (x: number, y: number): Vec => [hip[0] + x, hip[1] + y]
  fill(pen, [at(-3, -1), at(3, -1), at(7, 3), at(5, 5), at(1, 4), at(-3, 5), at(-4, 2)], hex(p.base))
}

// ---------- the helmet, round the head's pixel (X, Y), radius 3.6 ----------

/** What the shape adds to the plain dome, before the outline. */
export function helmet(body: Canvas, h: HelmetLook, X: number, Y: number): void {
  const shell = hex(h.shell)
  if (h.shape === 'aero') {
    body.rect(X - 7, Y - 2, 3, 1, shell)
    body.rect(X - 6, Y - 3, 2, 1, shell)
    body.rect(X - 8, Y - 1, 2, 1, shell)
  }
  if (h.shape === 'crested') {
    // the bowl comes down over the face, a guard flares at the nape, and a plume stands front to back over the top
    body.disc(X, Y, 4.2, shell)
    body.rect(X - 6, Y + 1, 2, 2, shell)
    const crest = hex(h.crest ?? h.trim)
    for (let dy = -11; dy <= -4; dy++)
      for (let dx = -9; dx <= 8; dx++) {
        const r = Math.hypot(dx + 0.5, dy + 1)
        if (r >= 5.6 && r <= 9.2) body.dot(X + dx, Y + dy, crest)
      }
  }
}

/** What the shape adds after the outline: the stripe or dots, the strips, the lens, the eye slot. */
export function helmetDetails(body: Canvas, h: HelmetLook, X: number, Y: number, kit: Kit): void {
  const trim = hex(h.trim)
  switch (h.shape) {
    case 'road':
      if (h.dots) for (const [dx, dy] of [[-3, -3], [0, -5], [2, -3], [-1, -2]] as const) body.dot(X + dx, Y + dy, trim)
      else body.rect(X - 2, Y - 4, 3, 1, kit.stripe)
      body.rect(X + 1, Y, 3, 1, NIGHT)
      return
    case 'aero':
      body.rect(X - 5, Y - 4, 5, 1, trim)
      body.rect(X + 1, Y, 3, 1, NIGHT)
      return
    case 'leather':
      body.rect(X - 3, Y - 5, 6, 1, trim)
      body.rect(X - 4, Y - 3, 8, 1, trim)
      body.rect(X + 1, Y, 3, 1, NIGHT)
      return
    case 'visor':
      body.rect(X + 1, Y - 1, 4, 2, trim)
      return
    case 'crested':
      // the eye slot, the opening down the face beside the nose guard, a glint on the bowl
      body.rect(X + 1, Y - 1, 4, 1, NIGHT)
      body.rect(X + 3, Y, 1, 3, NIGHT)
      body.dot(X - 1, Y - 3, hex('#e8c374'))
      return
  }
}
