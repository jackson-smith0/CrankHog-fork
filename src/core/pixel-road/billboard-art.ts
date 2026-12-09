// The roadside billboards' pictures: a biker on a wild boar with chrome ape
// hangers and straight pipes, under a gas station canopy, the way the hog
// riders ride. One template drawn row by row, dressed differently per board,
// and a few boards that are only words. All original pixel art.
//
// Sir Loin is still the only pink thing (BRAND.md): the boars here are wild,
// so brown and black, and no colour on any board sits in his rose (a test checks).
import { alpha, hex, type Pixel } from './color'
import { drawText, textWidth } from './font'
import { BRAND } from './palettes'
import { Raster, type PixelBlock } from './raster'

export const BOARD_W = 88
export const BOARD_H = 48
/** Frames of the smoke out of the pipes. */
export const SMOKE_FRAMES = 4

const NIGHT = hex(BRAND.night)
const WHITE = hex('#f6f4ee')

// The template, facing right. Legend:
//   W headwear  w its trim  F skin  f skin shade  G shades  Y beard
//   T shirt  t shirt shade  V vest  D jeans  d jeans shade  O boot
//   C chrome  c chrome shade  K a line in Night
//   B boar  b boar shade  h bristles  N snout  E eye  U tusk  L harness  A hoof
const RIDER: readonly string[] = [
  '................WWWWW.....................',
  '...............WWWWWWW....................',
  '...............WWWWWwww.....CC............',
  '...............WFFFGGG...FFKKC............',
  '...............WFFFFFFf..F...CKKcc........',
  '................YYYYYY..Ff...C...c........',
  '.................YYYY..FF....C...c........',
  '................VVTTTVTF.....C...c........',
  '...............VVVTTTTT......C...c........',
  '...............VVVTTTV.......C...c........',
  '...............VVVTTTVT......C...c........',
  '...............VVVTTTVT......C...c........',
  '...............VVVTTTVT......C...c........',
  '...............VVVttttt......C...c........',
  '...............KKKKKCK.hhhhh.C..bc........',
  '...............DDDDDDDDDDhhhhC.bbc........',
  '............BLLLLLLLLDDDdBhLhCBbbb........',
  '....h..BBBBBBBLLLLLLBBBDdBBLBBBBB.........',
  '.....hbBBBBBBBBBBBBBBBBDdBBLBBBBBEB.......',
  '......bBBBBBBBBBBBBBBBBDdBBLBBBBBBBBBNN...',
  '......bBBBBBBBBBBBBBBBBDdBBLBBBBBBBBBBNK..',
  '......bBBBBBBBBBBBBBBBOOOOOCBBBBBBBBBBNN..',
  '......bBBBBBBBBBBBBBBBOOOOOOBBBBBKKKKBU...',
  '.KCCCCCCCCCCCCCCCCCCCCCCBBBLBBBBBBBB.U....',
  '.KccccccccccccccccccccccBBBLBBBBBBB.......',
  'KCCCCCCCCCCCCCCCCCCCCBBBBBBLBBBBB.........',
  'Kccccccccccccccccccccbbbbbbbbbbb..........',
  '..........bbbbbbbbbbbbbbbbbbbb............',
  '.........BBB.bb...........bb.BBB..........',
  '.........BBB.bb...........bb.BBB..........',
  '.........BBB.bb...........bb.BBB..........',
  '.........BBB.bb...........bb.BBB..........',
  '.........AAA.AA...........AA.AAA..........',
]
/** The same boar at a gallop: legs out front and back. */
const GALLOP_LEGS: readonly string[] = [
  '.........BBB.bb...........bb.BBB..........',
  '.......BBBB...bb...........bb..BBBB.......',
  '.....BBBB......bbb..........bb...BBBB.....',
  '...BBBB.........bbb..........bb....BBBB...',
  '..AAA............AA...........AA.....AAA..',
]
export const RIDER_W = 42
export const RIDER_H = RIDER.length
/** Where the pipes end, in the template: smoke comes out of here. */
const PIPE_EXIT = [0, 24] as const

export interface Kit {
  W: Pixel
  w: Pixel
  F: Pixel
  f: Pixel
  G: Pixel
  Y: Pixel
  T: Pixel
  t: Pixel
  V: Pixel
  D: Pixel
  d: Pixel
  O: Pixel
  C: Pixel
  c: Pixel
  B: Pixel
  b: Pixel
  h: Pixel
  N: Pixel
  E: Pixel
  U: Pixel
  L: Pixel
  A: Pixel
  /** Tie-dye: the shirt in rings of these, worked out by where each pixel is. */
  dye?: readonly Pixel[]
}

const SKIN = { F: hex('#e9b48a'), f: hex('#c48d66') }
const CHROME = { C: hex('#e4e9f0'), c: hex('#8d97a8') }
const BROWN_BOAR = { B: hex('#7a5232'), b: hex('#57391f'), h: hex('#a07650'), N: hex('#4a3020'), E: NIGHT, U: hex(BRAND.tusk), A: hex('#2a1e16') }
const BLACK_BOAR = { B: hex('#3d3734'), b: hex('#29241f'), h: hex('#6d625a'), N: hex('#241e1a'), E: hex('#d8c27a'), U: hex(BRAND.tusk), A: hex('#17120e') }
const DENIM = { D: hex('#3e5687'), d: hex('#2c3e66') }
const LEATHER = hex('#22201f')

export const KITS = {
  /** Grey tee, black vest, open-face helmet and shades, on a brown boar. */
  bornToCrank: { ...SKIN, ...CHROME, ...BROWN_BOAR, ...DENIM, W: hex('#3a3d44'), w: hex('#5d626c'), G: hex('#14161c'), Y: hex('#8a6a52'), T: hex('#8f949b'), t: hex('#6f747b'), V: LEATHER, O: LEATHER, L: LEATHER },
  /** Bandana, black jacket and tee, on a black boar. */
  daySix: { ...SKIN, ...CHROME, ...BLACK_BOAR, ...DENIM, W: hex('#1d2433'), w: hex('#e8e6df'), G: hex('#14161c'), Y: hex('#6e4b34'), T: hex('#2a2a2e'), t: hex('#1e1e22'), V: LEATHER, O: LEATHER, L: hex('#4a3a2c') },
  /** Tie-dye, denim vest, a green cap and orange goggles, on a black boar. */
  hogWild: {
    ...SKIN, ...CHROME, ...BLACK_BOAR, D: hex('#2c3550'), d: hex('#1f263b'), W: hex('#3fae5a'), w: hex('#7bd45a'), G: hex('#f08a2a'), Y: hex('#a06a3c'), T: hex('#e04a3a'), t: hex('#c03a2e'), V: hex('#7d9cc8'), O: LEATHER, L: LEATHER,
    dye: [hex('#e04a3a'), hex('#f08a2a'), hex('#f2d24b'), hex('#5fb85a'), hex('#3f8fd8'), hex('#7a5ad0')],
  },
  /** Bandana and a grey work shirt, flat out on a brown boar down the highway. */
  wholeHog: { ...SKIN, ...CHROME, ...BROWN_BOAR, ...DENIM, W: hex('#20283a'), w: hex('#cfd3da'), G: hex('#14161c'), Y: hex('#9a8a7a'), T: hex('#6f747b'), t: hex('#585c62'), V: LEATHER, O: LEATHER, L: LEATHER },
} satisfies Record<string, Kit>

function outline(r: Raster, c: Pixel): void {
  const src = r.px.slice()
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const i = y * r.w + x
      if (alpha(src[i] ?? 0)) continue
      const near = (x > 0 && alpha(src[i - 1] ?? 0)) || (x < r.w - 1 && alpha(src[i + 1] ?? 0)) || (y > 0 && alpha(src[i - r.w] ?? 0)) || (y < r.h - 1 && alpha(src[i + r.w] ?? 0))
      if (near) r.px[i] = c >>> 0
    }
}

/** A biker on a boar, outlined in Night, with a pixel of room all round for the outline. */
export function riderOnHog(k: Kit, gallop = false): PixelBlock {
  const rows = gallop ? [...RIDER.slice(0, RIDER.length - GALLOP_LEGS.length), ...GALLOP_LEGS] : RIDER
  const r = new Raster(RIDER_W + 2, rows.length + 2)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x] ?? '.'
      if (ch === '.') continue
      let c: Pixel | undefined = ch === 'K' ? NIGHT : (k as unknown as Record<string, Pixel | undefined>)[ch]
      if (k.dye && (ch === 'T' || ch === 't')) {
        const dx = x - 19
        const dy = y - 10
        const turn = Math.floor(Math.hypot(dx, dy * 1.2) * 0.9 + (Math.atan2(dy, dx) / (2 * Math.PI)) * 3 + 6)
        c = k.dye[turn % k.dye.length]
      }
      if (c !== undefined) r.set(x + 1, y + 1, c)
    }
  })
  outline(r, NIGHT)
  return r
}

/** Text in a colour with a one-pixel Night edge all round, the way a meme's caption sits on a picture. */
export function captionText(r: Raster, s: string, x: number, y: number, c: Pixel, scale = 1, edge: Pixel = NIGHT): void {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) drawText(r, s, x + dx, y + dy, edge, scale)
  drawText(r, s, x, y, c, scale)
}

const centred = (s: string, scale = 1) => Math.round((BOARD_W - textWidth(s, scale)) / 2)

// ---------- backdrops ----------

const STATION = {
  nightSky: hex('#16203a'),
  daySky: hex('#9fb0c4'),
  canopy: hex('#eef0f2'),
  canopyEdge: hex('#2f9a5a'),
  light: hex('#fff6d0'),
  slab: hex('#8c8a86'),
  slabShade: hex('#6f6d69'),
  pump: hex('#d8dbe0'),
  pumpShade: hex('#9aa0aa'),
  pumpFace: hex('#2f9a5a'),
  screen: hex('#22303a'),
  hose: hex('#1c1c20'),
  pillar: hex('#dfe2e6'),
} as const

const FLOOR = BOARD_H - 5

/** Under the canopy of a gas station, at night or on a grey day. */
function station(r: Raster, night: boolean): void {
  r.rect(0, 0, BOARD_W, BOARD_H, night ? STATION.nightSky : STATION.daySky)
  // the canopy across the top, with its lights underneath
  r.rect(0, 0, BOARD_W, 13, STATION.canopy)
  r.rect(0, 13, BOARD_W, 1, STATION.canopyEdge)
  for (let x = 6; x < BOARD_W; x += 14) r.rect(x, 14, 5, 1, STATION.light)
  if (night) for (let x = 6; x < BOARD_W; x += 14) r.blendRect(x - 2, 15, 9, 2, STATION.light, 0.25)
  // a pillar and a pump on the right
  const px = BOARD_W - 23
  r.rect(px + 8, 14, 4, FLOOR - 14, STATION.pillar)
  r.rect(px + 11, 14, 1, FLOOR - 14, STATION.pumpShade)
  r.rect(px, FLOOR - 17, 7, 17, STATION.pump)
  r.rect(px + 6, FLOOR - 17, 1, 17, STATION.pumpShade)
  r.rect(px + 1, FLOOR - 15, 5, 4, STATION.screen)
  r.rect(px + 1, FLOOR - 9, 5, 6, STATION.pumpFace)
  r.rect(px - 1, FLOOR - 13, 1, 8, STATION.hose)
  // the forecourt
  r.rect(0, FLOOR, BOARD_W, 5, STATION.slab)
  r.rect(0, FLOOR, BOARD_W, 1, STATION.slabShade)
  for (let x = 4; x < BOARD_W; x += 19) r.rect(x, FLOOR + 2, 1, 3, STATION.slabShade)
}

const ROAD = { sky: hex('#b9c7d6'), far: hex('#8796a8'), rail: hex('#c9ced6'), asphalt: hex('#55585f'), line: hex('#e8e2c8'), truck: hex('#e8ebef'), truckShade: hex('#aab2be'), cab: hex('#c44a3a'), wheel: hex('#1c1c20') }

/** A grey day on the highway, a truck in the next lane. */
function highway(r: Raster): void {
  r.rect(0, 0, BOARD_W, BOARD_H, ROAD.sky)
  r.rect(0, 24, BOARD_W, 4, ROAD.far)
  // a trailer and a cab behind
  r.rect(4, 14, 42, 16, ROAD.truck)
  r.rect(4, 29, 42, 1, ROAD.truckShade)
  for (let x = 8; x < 46; x += 8) r.rect(x, 15, 1, 14, ROAD.truckShade)
  r.rect(46, 18, 10, 12, ROAD.cab)
  r.rect(50, 19, 5, 4, ROAD.far)
  for (const x of [10, 16, 38, 50]) r.disc(x, 31, 2, ROAD.wheel)
  r.rect(0, 33, BOARD_W, BOARD_H - 33, ROAD.asphalt)
  r.rect(0, 35, BOARD_W, 1, ROAD.rail)
  for (let x = 0; x < BOARD_W; x += 12) r.rect(x, 42, 6, 1, ROAD.line)
}

// ---------- the boards ----------

export type BoardId = 'born-to-crank' | 'day-6' | 'hog-wild' | 'whole-hog' | 'come-and-crank-it' | 'rather-be' | 'company-truck' | 'dont-mind-me'

/** Smoke out of the pipes, rolling back and up through its frames. */
function smoke(r: Raster, x: number, y: number, frame: number): void {
  const puff = hex('#d6d9de')
  const shade = hex('#aeb3bb')
  for (let k = 0; k < 3; k++) {
    const age = (frame + k * (SMOKE_FRAMES / 3)) % SMOKE_FRAMES
    const px = x - 2 - age * 3 - k * 2
    const py = y - age
    const rad = 1 + age * 0.6
    r.disc(px + 1, py + 1, rad, shade)
    r.disc(px, py, rad, puff)
  }
}

/** Where each hog rider sits across their board, art px from its left. */
const RIDER_AT: Readonly<Partial<Record<BoardId, number>>> = { 'born-to-crank': 20, 'day-6': 22, 'hog-wild': 20, 'whole-hog': 30 }

/** Where a board's pipes end, art px from its top left: where its smoke comes from. Null on a board with no hog rider. */
export function pipeExit(id: BoardId): readonly [number, number] | null {
  const x = RIDER_AT[id]
  return x === undefined ? null : [x + 1 + PIPE_EXIT[0], BOARD_H - (RIDER_H + 2) + 1 + PIPE_EXIT[1]]
}

/** The board's biker, hooves on the floor; returns where the pipes end. */
function placeRider(r: Raster, id: BoardId, k: Kit, gallop = false): readonly [number, number] {
  const sprite = riderOnHog(k, gallop)
  r.blit(sprite, RIDER_AT[id] ?? 0, BOARD_H - sprite.h)
  return pipeExit(id) ?? [0, 0]
}

function bornToCrank(frame: number): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  station(r, false)
  const [sx, sy] = placeRider(r, 'born-to-crank', KITS.bornToCrank)
  smoke(r, sx, sy, frame)
  captionText(r, 'BORN TO', 7, 4, WHITE)
  captionText(r, 'CRANK', 40, 2, WHITE, 2)
  return r
}

function daySix(frame: number): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  station(r, true)
  const [sx, sy] = placeRider(r, 'day-6', KITS.daySix)
  smoke(r, sx, sy, frame)
  captionText(r, 'DAY 6', 4, 2, WHITE, 2)
  return r
}

function hogWild(frame: number): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  station(r, true)
  const [sx, sy] = placeRider(r, 'hog-wild', KITS.hogWild)
  smoke(r, sx, sy, frame)
  captionText(r, 'HOG WILD', centred('HOG WILD', 2), 2, hex('#f2d24b'), 2)
  return r
}

function wholeHog(frame: number): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  highway(r)
  // speed lines behind
  for (const [y, w] of [[22, 10], [28, 14], [34, 8]] as const) r.rect(28 - w + ((frame * 2) % 4), y, w, 1, WHITE)
  const [sx, sy] = placeRider(r, 'whole-hog', KITS.wholeHog, frame % 2 === 1)
  smoke(r, sx, sy, frame)
  captionText(r, 'GO WHOLE HOG', centred('GO WHOLE HOG'), 3, WHITE)
  return r
}

/** A wild boar standing side on, in one colour (a flag's, or a shadow in a truck bed). */
function boarSilhouette(r: Raster, x: number, y: number, c: Pixel): void {
  const rows = [
    '............h.h.h.........',
    '...........hhhhhhh.hh.....',
    'h.....hhhhhhhhhhhhhh......',
    '.h.hhhhhhhhhhhhhhhhhh.....',
    '..hhhhhhhhhhhhhhhhhhhhh...',
    '..hhhhhhhhhhhhhhhhhhh.hhh.',
    '..hhhhhhhhhhhhhhhhhhhhhhhh',
    '...hhhhhhhhhhhhhhhhhhhhhh.',
    '....hhhhhhhhhhhhhhhhh.hh..',
    '.....hh.hh......hh.hh..h..',
    '.....hh.hh......hh.hh.....',
    '.....hh.hh......hh.hh.....',
    '.....hh.hh......hh.hh.....',
  ]
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) if (row[dx] === 'h') r.set(x + dx, y + dy, c)
  })
}

/** A five-pointed star, about 9 px across. */
function star(r: Raster, cx: number, cy: number, c: Pixel): void {
  const rows = ['....h....', '...hhh...', 'hhhhhhhhh', '.hhhhhhh.', '..hhhhh..', '.hhh.hhh.', 'hh.....hh']
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) if (row[dx] === 'h') r.set(cx - 4 + dx, cy - 3 + dy, c)
  })
}

const FLAG_BLACK = hex('#121214')

function comeAndCrankIt(): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  r.rect(0, 0, BOARD_W, BOARD_H, FLAG_BLACK)
  star(r, 44, 6, WHITE)
  boarSilhouette(r, 31, 13, WHITE)
  drawText(r, 'COME AND', centred('COME AND'), 29, WHITE)
  drawText(r, 'CRANK IT', centred('CRANK IT', 2), 36, WHITE, 2)
  return r
}

/** Straight pipes, the flag's marks either side of BE. */
function pipes(r: Raster, x: number, y: number, c: Pixel): void {
  for (let k = 0; k < 3; k++) {
    r.rect(x, y + k * 2, 14, 1, c)
    r.set(x + (k === 1 ? 14 : -1), y + k * 2, c)
  }
}

function ratherBe(): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  r.rect(0, 0, BOARD_W, BOARD_H, FLAG_BLACK)
  drawText(r, "I'D RATHER", centred("I'D RATHER", 2), 3, WHITE, 2)
  drawText(r, 'BE', centred('BE'), 16, WHITE)
  pipes(r, 22, 16, WHITE)
  pipes(r, 52, 16, WHITE)
  drawText(r, 'CRANKING', centred('CRANKING', 2), 24, WHITE, 2)
  drawText(r, 'MY HOG', centred('MY HOG', 2), 36, WHITE, 2)
  return r
}

const TRUCK = { paint: hex('#3e6f9e'), paintShade: hex('#2c5276'), glass: hex('#9fc0d8'), tire: hex('#1c1c20'), hub: hex('#c9ced6') }

function companyTruck(): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  const paper = hex('#d9d6cf')
  const ink = hex('#1c1c20')
  r.rect(0, 0, BOARD_W, BOARD_H, paper)
  drawText(r, 'I MAKE A PENNY', centred('I MAKE A PENNY'), 2, ink)
  drawText(r, 'MY BOSS MAKES A BUCK', centred('MY BOSS MAKES A BUCK'), 8, ink)
  // an old pickup with a boar in the bed, nobody at the wheel
  const x = 24
  const y = 16
  boarSilhouette(r, x + 1, y - 1, hex('#5a3c26'))
  r.rect(x, y + 8, 36, 8, TRUCK.paint)
  r.rect(x + 24, y + 2, 12, 7, TRUCK.paint)
  r.rect(x + 27, y + 3, 7, 4, TRUCK.glass)
  r.rect(x + 36, y + 9, 4, 5, TRUCK.paint)
  r.rect(x, y + 8, 24, 1, TRUCK.paintShade)
  r.rect(x, y + 15, 40, 1, TRUCK.paintShade)
  for (const wx of [x + 7, x + 31]) {
    r.disc(wx, y + 16, 3, TRUCK.tire)
    r.set(wx, y + 16, TRUCK.hub)
  }
  drawText(r, 'SO I CRANK MY HOG', centred('SO I CRANK MY HOG'), 36, ink)
  drawText(r, 'IN THE COMPANY TRUCK', centred('IN THE COMPANY TRUCK'), 42, ink)
  return r
}

function dontMindMe(): Raster {
  const r = new Raster(BOARD_W, BOARD_H)
  const sun = hex('#f2a83a')
  const burst = hex('#f6d36a')
  r.rect(0, 0, BOARD_W, BOARD_H, hex('#f7efd8'))
  // a sunburst behind the words
  for (let a = 0; a < 24; a += 2) {
    const th = (a / 24) * Math.PI * 2
    for (let d = 4; d < 52; d++) r.set(44 + Math.cos(th) * d, 25 + Math.sin(th) * d * 0.6, burst)
  }
  r.disc(44, 25, 13, sun)
  const yellow = hex('#ffd23a')
  captionText(r, "DON'T MIND ME JUST", centred("DON'T MIND ME JUST"), 4, yellow)
  captionText(r, 'CRANKING', centred('CRANKING', 2), 14, yellow, 2)
  captionText(r, 'MY HOG', centred('MY HOG', 2), 30, yellow, 2)
  return r
}

const DRAW: Readonly<Record<BoardId, (frame: number) => Raster>> = {
  'born-to-crank': bornToCrank,
  'day-6': daySix,
  'hog-wild': hogWild,
  'whole-hog': wholeHog,
  'come-and-crank-it': comeAndCrankIt,
  'rather-be': ratherBe,
  'company-truck': companyTruck,
  'dont-mind-me': dontMindMe,
}

/** The boards whose picture moves (smoke from the pipes): the rest have one frame. */
export const ANIMATED: ReadonlySet<BoardId> = new Set(['born-to-crank', 'day-6', 'hog-wild', 'whole-hog'])

const cache = new Map<string, PixelBlock>()

/** A board's picture, BOARD_W × BOARD_H, opaque. Drawn once per board and frame, then kept (there are only a few dozen). */
export function boardPicture(id: BoardId, frame: number): PixelBlock {
  const f = ANIMATED.has(id) ? ((frame % SMOKE_FRAMES) + SMOKE_FRAMES) % SMOKE_FRAMES : 0
  const key = `${id}|${f}`
  let p = cache.get(key)
  if (!p) {
    p = DRAW[id](f)
    cache.set(key, p)
  }
  return p
}

/** Every caption on every board, for checking the font has them. */
export const CAPTIONS: readonly string[] = [
  'BORN TO', 'CRANK', 'DAY 6', 'HOG WILD', 'GO WHOLE HOG', 'COME AND', 'CRANK IT', "I'D RATHER", 'BE', 'CRANKING MY HOG',
  'I MAKE A PENNY', 'MY BOSS MAKES A BUCK', 'SO I CRANK MY HOG', 'IN THE COMPANY TRUCK', "DON'T MIND ME JUST", 'CRANKING', 'MY HOG',
]

