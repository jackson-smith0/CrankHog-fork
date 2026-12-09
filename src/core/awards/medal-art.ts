// The trophy case's medals, as 16-bit pixel art (BRAND.md, "The trophy case").
// A medal is a ribbon over a round disc in its tier's metal, with a motif
// struck in the middle. Everything is a pure function of the motif, the tier
// and (for a journey's route) the route's outline; the renderer turns the grid
// into one SVG (features/community/Medal.tsx).
//
// The medals keep their own palette, like the Pixel Road's scenery: nothing in
// it sits in Sir Loin's rose or the coach's magenta (medal-art.test.ts checks),
// and his own colours appear only on the hog medal and on the hog tier's badge.
import type { MedalMotif, Tier } from './catalog'

/** The grid: 24 × 28, so 48 px wide is exactly 2×. */
export const MEDAL_W = 24
export const MEDAL_H = 28
/** The disc's centre and radius, in pixels (a pixel's centre is at +0.5). */
export const DISC = { cx: 12, cy: 18, r: 10 } as const
/** The 12 × 12 square the motif is drawn in, centred in the disc. */
export const MOTIF_BOX = { x: 6, y: 12, size: 12 } as const
/** Where the hog tier's Sir Loin badge sits: on the disc's shoulder, beside the ribbon. */
export const BADGE_BOX = { x: 15, y: 1, w: 9, h: 9 } as const

/** Sir Loin's own colours (BRAND.md), for the hog medal and the hog tier's badge only. */
export const SIR_LOIN = { hog: '#e9a2ab', hogShade: '#c8818d', tusk: '#f4f1e6', night: '#111d36' } as const

export interface Metal {
  light: string
  mid: string
  dark: string
  outline: string
}
export type MetalName = 'bronze' | 'silver' | 'gold'

export const METALS: Record<MetalName, Metal> = {
  bronze: { light: '#f2bd7e', mid: '#cf8c4c', dark: '#9c5c2b', outline: '#4f2a10' },
  silver: { light: '#f4f7fa', mid: '#c4ccd5', dark: '#8a95a3', outline: '#3c4550' },
  gold: { light: '#fff3b0', mid: '#eab52b', dark: '#b88310', outline: '#5d3c05' },
}

/** The tier's metal: the hog tier is gold, with Sir Loin on it. */
export function tierMetal(tier: Tier): MetalName {
  return tier === 1 ? 'bronze' : tier === 2 ? 'silver' : 'gold'
}

/** The ribbon: a blue band with a pale stripe down the middle. */
export const RIBBON = { edge: '#1a3474', main: '#2f63c8', stripe: '#9cd6ff', shade: '#244f9f' } as const

/** The motif's inks, the same on every metal. */
export const INK = {
  k: '#2b2730', // charcoal
  w: '#ffffff',
  r: '#de5a1e', // a warm red, well clear of his rose
  a: '#f39a2a', // amber
  y: '#ffef5c', // yellow
  g: '#4caf50', // green
  G: '#22703b', // dark green
  b: '#3b7be0', // blue
  B: '#1f3e86', // navy
  c: '#9bd8ff', // sky
  n: '#93602f', // brown
  s: '#a7b1bc', // steel
  S: '#5f6b78', // dark steel
} as const

/** A locked medal: a flat grey silhouette, its motif in darker greys. */
export const LOCKED = { ribbon: '#a3aab3', disc: '#89919a', edge: '#5e656d', fill: '#6b727a', ink: '#474d54' } as const

type InkKey = keyof typeof INK
type MetalKey = 'o' | 'd' | 'm' | 'l'
type HogKey = 'H' | 'h' | 'T' | 'K'
const HOG_KEYS: Record<HogKey, string> = { H: SIR_LOIN.hog, h: SIR_LOIN.hogShade, T: SIR_LOIN.tusk, K: SIR_LOIN.night }
const METAL_KEYS: Record<MetalKey, keyof Metal> = { o: 'outline', d: 'dark', m: 'mid', l: 'light' }
/** Keys drawn in the locked medal's darkest grey (the strokes); the rest are fills. */
const STROKES = new Set(['o', 'd', 'k', 'S', 'B', 'G', 'n', 'K'])

/**
 * Each motif as 12 rows of 12 characters. `.` is the bare disc;
 * `o d m l` are the tier's metal (outline, dark, mid, light);
 * `k w r a y g G b B c n s S` are the inks above;
 * `H h T K` are Sir Loin's own colours, for the hog alone.
 */
export const MOTIF_ART: Record<MedalMotif, readonly string[]> = {
  wheel: [
    '....kkkk....',
    '..kksssskk..',
    '.kss..S.ssk.',
    '.ksS..S.Ssk.',
    'ks..S.SS..sk',
    'ksSSSoo...sk',
    'ks...ooSSSsk',
    'ks..SS.S..sk',
    '.ksS.S..Ssk.',
    '.kss.S..ssk.',
    '..kksssskk..',
    '....kkkk....',
  ],
  mountain: [
    '............',
    '....oo......',
    '...owwo.....',
    '..owwwwo....',
    '..owswwSo.oo',
    '.owsssSSoowo',
    '.osssssSowwo',
    'osssssSowsSo',
    'ossssSSossSo',
    'osssSSSosSSo',
    'oooooooooooo',
    '............',
  ],
  clock: [
    '....oooo....',
    '..oowwwwoo..',
    '.owwwwowwwo.',
    '.owwwwowwwo.',
    'owwwwwowwwwo',
    'oSwwwwoooowo',
    'owwwwwwwwwSo',
    'owwwwwwwwwwo',
    '.owwwwwwwwo.',
    '.owwwwSwwwo.',
    '..oowwwwoo..',
    '....oooo....',
  ],
  bolt: [
    '............',
    '.....oooo...',
    '....oyyyo...',
    '....oyyo....',
    '...oyyo.....',
    '...oyyoooo..',
    '..oyyyyyyo..',
    '..ooooyyo...',
    '.....oyo....',
    '....oyo.....',
    '....oo......',
    '............',
  ],
  bike: [
    '............',
    '............',
    '............',
    '...kk...kk..',
    '....bbbbb...',
    '.kkbb..bbkk.',
    'k..bkbbk.b.k',
    'k.obbo.k.o.k',
    'k...k..k...k',
    '.kkk....kkk.',
    '............',
    '............',
  ],
  calendar: [
    '...k....k...',
    '.orkrrrrkro.',
    '.orrrrrrrro.',
    '.oooooooooo.',
    '.owwwwwwwwo.',
    '.owSwSwSwSo.',
    '.owwwwwwwwo.',
    '.owSwSwSwSo.',
    '.owwwwwwwwo.',
    '.owSwSwrrwo.',
    '.owwwwwrrwo.',
    '.oooooooooo.',
  ],
  flame: [
    '......o.....',
    '.....oo.....',
    '.....oro....',
    '....orro.o..',
    '...orrrroro.',
    '...oraaarro.',
    '..orraaaaro.',
    '..oraayaaro.',
    '..oraayyaro.',
    '..orayyyaro.',
    '...orayaro..',
    '....ooooo...',
  ],
  check: [
    '............',
    '............',
    '.........oo.',
    '........oggo',
    '.......oggo.',
    '.oo...oggo..',
    'oggo.oggo...',
    '.oggoggo....',
    '..ogggo.....',
    '..oggo......',
    '...oo.......',
    '............',
  ],
  scroll: [
    '............',
    '.oooooooooo.',
    'onnnnnnnnnno',
    '.oooooooooo.',
    '..owwwwwwo..',
    '..owSSSSwo..',
    '..owwwwwwo..',
    '..owSSSwwo..',
    '..owwwwwwo..',
    '.oooooooooo.',
    'onnnnnnnnnno',
    '.oooooooooo.',
  ],
  gauge: [
    '............',
    '............',
    '...oooooo...',
    '.oowwyywwoo.',
    '.ogwwwwwwro.',
    'ogwwwwwwowro',
    'owwwwwwowwwo',
    'owwwwwowwwwo',
    'owwwwoowwwwo',
    'oooooooooooo',
    '............',
    '............',
  ],
  'arrow-up': [
    '.....oo.....',
    '....oggo....',
    '...oggggo...',
    '..oggggggo..',
    '.oggggggggo.',
    '.oooggggooo.',
    '...oggggo...',
    '...oggggo...',
    '...oggggo...',
    '...oggggo...',
    '...oooooo...',
    '............',
  ],
  scale: [
    '.....oo.....',
    '.oooooooooo.',
    '.o...oo...o.',
    'o.o..oo..o.o',
    'o.o..oo..o.o',
    'oyyo.oo.oyyo',
    '.oo..oo..oo.',
    '.....oo.....',
    '.....oo.....',
    '....oooo....',
    '...oooooo...',
    '............',
  ],
  metronome: [
    '.........k..',
    '.....oo.k...',
    '....onnok...',
    '....owwrr...',
    '...onwwkno..',
    '...onwkwno..',
    '..onnwknnno.',
    '..onnkwnnno.',
    '.onnnkwnnno.',
    '.onnnnnnnno.',
    'oooooooooooo',
    '............',
  ],
  engine: [
    '............',
    '..oo........',
    '.oooooooooo.',
    'obbbbbbbocco',
    'obbbbbbbocco',
    'oyyyyyyyyyyo',
    'obbbbbbbbbbo',
    'oooooooooooo',
    '.kk..kk..kk.',
    '.kk..kk..kk.',
    '............',
    '............',
  ],
  storm: [
    '....oooo....',
    '..oossssoo..',
    '.osssssssso.',
    'osssssssssso',
    'oSSSSSSSSSSo',
    '.oooooooooo.',
    '....oyo.....',
    '.b.oyo..b...',
    '...oyyo...b.',
    '.b..oyo.b...',
    '....oo......',
    '............',
  ],
  hundred: [
    '............',
    '............',
    '.o..oo...oo.',
    'oo.o..o.o..o',
    '.o.o..o.o..o',
    '.o.o..o.o..o',
    '.o.o..o.o..o',
    '.o.o..o.o..o',
    '.o.o..o.o..o',
    'ooo.oo...oo.',
    '............',
    '............',
  ],
  gear: [
    '....oooo....',
    '.oo.osso.oo.',
    '.osoossooso.',
    '..osssssso..',
    '.oossoossoo.',
    'ossso..ossso',
    'ossso..ossso',
    '.oossoossoo.',
    '..osssssso..',
    '.osoossooso.',
    '.oo.osso.oo.',
    '....oooo....',
  ],
  route: [
    '............',
    '........oor.',
    '.......o.lll',
    '..ooooo.l...',
    '..olllll....',
    '..ol........',
    '..oo........',
    '...looo.....',
    '.....lloo...',
    '......ooll..',
    '.goooo.ll...',
    '..lllll.....',
  ],
  stamp: [
    '............',
    '.o.oo.oo.o..',
    'owwwwwwwwwo.',
    '.wccccccccw.',
    'owccccccccwo',
    'owcccgccccw.',
    '.wccgggcccwo',
    'owcgggggccw.',
    '.wgggggggcwo',
    'owwwwwwwwww.',
    '.o.oo.oo.oo.',
    '............',
  ],
  flag: [
    '....oooooo..',
    '....orrrrro.',
    '....orrrrrro',
    '....orrrrro.',
    '....oooooo..',
    '....o.......',
    '....o.......',
    '...ooo......',
    '..owwwo.....',
    '.owwsssoo...',
    'osssssSSSo..',
    'oooooooooooo',
  ],
  bridge: [
    '............',
    '.o..o..o..o.',
    'oooooooooooo',
    'osssssssssso',
    'osssoooossso',
    'osso....osso',
    'oso......oso',
    'oso......oso',
    'cbccbccbccbc',
    'bcbbcbbcbbcb',
    '............',
    '............',
  ],
  hog: [
    '.KK......KK.',
    'KhhK....KhhK',
    'KhhhKKKKhhhK',
    '.KHHHHHHHHK.',
    'KHHHHHHHHHHK',
    'KHKKKHHKKKHK',
    'KHHKHHHHKHHK',
    'KHHhhhhhhHHK',
    'KTHhKhhKhHTK',
    'KTHhhhhhhHTK',
    '.KHHHHHHHHK.',
    '..KKKKKKKK..',
  ],
  sandwich: [
    '............',
    '.....gG.....',
    '.....n......',
    '.oooooooooo.',
    'onnnnnnnnnno',
    'gGgGgGgGgGgG',
    'orrrrrrrrrro',
    'oyyyyyyyyyyo',
    'onnnnnnnnnno',
    '.oooooooooo.',
    '............',
    '............',
  ],
  'thumbs-up': [
    '.....oo.....',
    '....owwo....',
    '....owwo....',
    '...owwwo....',
    '..owwwwooooo',
    'oooowwwwwwwo',
    'obbowwwooooo',
    'obbowwwwwwwo',
    'obbowwwooooo',
    'obbowwwwwwwo',
    'oooooooooooo',
    '............',
  ],
  star: [
    '.....oo.....',
    '....oyyo....',
    '....oyyo....',
    '...oyyyyo...',
    'ooooyyyyoooo',
    'oyyyyyyyyyyo',
    '.oyyyyyyyyo.',
    '..oyyyyyyo..',
    '..oyyyyyyo..',
    '.oyyyooyyyo.',
    '.oyoo..ooyo.',
    '.oo......oo.',
  ],
  handshake: [
    '............',
    '............',
    'oo........oo',
    'bbo.oooo.ogg',
    'bbooaaaannog',
    'bboaaaonnnog',
    'bboaaonnnnog',
    'bbooaoonnoog',
    'bbo.oooooogg',
    'oo........oo',
    '............',
    '............',
  ],
  swords: [
    'oo........oo',
    'oso......oso',
    '.oso....oso.',
    '..oso..oso..',
    '...osooso...',
    '....osso....',
    '....osso....',
    '...osooso...',
    '.ooo....ooo.',
    '..ono..ono..',
    '.onno..onno.',
    '.oo......oo.',
  ],
  crown: [
    '............',
    '............',
    '.o...oo...o.',
    'oyo.oyyo.oyo',
    'oyyoyyyyoyyo',
    'oyyyyyyyyyyo',
    'oyryybbyyryo',
    'oyyyyyyyyyyo',
    'oaaaaaaaaaao',
    'oooooooooooo',
    '............',
    '............',
  ],
  brick: [
    '............',
    '............',
    'oooooooooooo',
    'orrrrrorrrro',
    'oooooooooooo',
    'orrorrrrorro',
    'oooooooooooo',
    'orrrrrorrrro',
    'oooooooooooo',
    'orrorrrrorro',
    'oooooooooooo',
    '............',
  ],
  tri: [
    '............',
    '.bb..bb..bb.',
    'b..bb..bb..b',
    '............',
    '............',
    '.kkk........',
    'k...k.ooo...',
    'k.o.k.orroo.',
    'k...k.orrrro',
    '.kkk..owwwwo',
    '.......oooo.',
    '............',
  ],
  fish: [
    '............',
    '............',
    '...ooooo....',
    '.oobbbbboo.o',
    'obwbbbbbbooo',
    'obkbbbbbbbbo',
    'occcccccccbo',
    '.oocccccooo.',
    '...ooooo.ooo',
    '............',
    '............',
    '............',
  ],
  shoe: [
    '............',
    '............',
    '.ooo........',
    '.orro.......',
    '.orrrooooo..',
    '.orrwrwrrroo',
    'orrrrrrrrrro',
    'owwwwwwwwwwo',
    '.oooooooooo.',
    '............',
    '............',
    '............',
  ],
  sunrise: [
    '............',
    '.....aa.....',
    '.a...aa...a.',
    '..a......a..',
    '....oooo....',
    '..ooyyyyoo..',
    'aoyyyyyyyyoa',
    '.oyyyyyyyyo.',
    'oooooooooooo',
    'bbbbbbbbbbbb',
    '.cccc..cccc.',
    '............',
  ],
  moon: [
    '....oooo....',
    '..oowwo.....',
    '.owwwo......',
    '.owwo.......',
    'owwwo....y..',
    'owwo....yyy.',
    'owwo.....y..',
    'owwwo.......',
    '.owwwo....o.',
    '.owwwwoooo..',
    '..oowwwwoo..',
    '....oooo....',
  ],
  tree: [
    '.....yy.....',
    '....oGGo....',
    '...oggggo...',
    '..oggrgggo..',
    '...oggggo...',
    '..oggggygo..',
    '.oggbgggggo.',
    '..oggggggo..',
    '.ogggggrggo.',
    'oggyggggbggo',
    '.oooonnoooo.',
    '.....nn.....',
  ],
  firework: [
    '.....rr.....',
    '.b...rr...b.',
    '..b......b..',
    '...b.rr.b...',
    '............',
    'rr.r.yy.r.rr',
    'rr.r.yy.r.rr',
    '............',
    '...b.rr.b...',
    '..b......b..',
    '.b...rr...b.',
    '.....rr.....',
  ],
  frog: [
    '............',
    '..oo....oo..',
    '.owko..okwo.',
    '.owwoooowwo.',
    'oggggggggggo',
    'oggggggggggo',
    'ogoggggggogo',
    'oggoooooogg.',
    '.oggggggggo.',
    '..oooooooo..',
    '............',
    '............',
  ],
  cake: [
    '.....ay.....',
    '.....bb.....',
    '.....bb.....',
    '.oooooooooo.',
    '.owwwwwwwwo.',
    '.owwowwowwo.',
    '.onnnnnnnno.',
    '.oyyyyyyyyo.',
    '.onnnnnnnno.',
    'oooooooooooo',
    '.ssssssssss.',
    '............',
  ],
  cat: [
    '............',
    '.k........k.',
    '.kk......kk.',
    '.kkk....kkk.',
    '.kkkkkkkkkk.',
    'kkkkkkkkkkkk',
    'kkggkkkkggkk',
    'kkgkkkkkkgkk',
    'kkkkkwwkkkkk',
    '.kkkkkkkkkk.',
    '..kkkkkkkk..',
    '............',
  ],
  twelve: [
    '....oooo....',
    '..ooBwBBoo..',
    '.oBcBwBBcBo.',
    '.oBBBwwBBBo.',
    'ocBBBwwBBBco',
    'oBBBBwwBBBBo',
    'ocBBBBBBBBco',
    'oBBBBBBBBBBo',
    '.oBcBBBBcBo.',
    '..ooBBcBoo..',
    '....oooo....',
    '............',
  ],
  tie: [
    '............',
    '............',
    '.oooooooooo.',
    '.owwwwwwwwo.',
    '.oooooooooo.',
    '............',
    '............',
    '.oooooooooo.',
    '.owwwwwwwwo.',
    '.oooooooooo.',
    '............',
    '............',
  ],
  question: [
    '............',
    '...oooooo...',
    '..oo....oo..',
    '..oo....oo..',
    '........oo..',
    '.......oo...',
    '.....ooo....',
    '.....oo.....',
    '.....oo.....',
    '............',
    '.....oo.....',
    '.....oo.....',
  ],
}

/** Sir Loin's head for the hog tier, facing you: ears, heavy lids, snout, a tusk each side clear of it. */
const BADGE_ART: readonly string[] = [
  '.KK...KK.',
  'KhhKKKhhK',
  'KhHHHHHhK',
  'KHKKHKKHK',
  'KHHhhhHHK',
  'KTHKhKHTK',
  'KTHhhhHTK',
  '.KHHHHHK.',
  '..KKKKK..',
]

/** The winding road a route medal shows when it has no outline of its own. */
const ROAD_ART = MOTIF_ART.route

export type Cell = readonly [x: number, y: number]

/**
 * A route's outline rasterised onto an n × n grid (Bresenham between the
 * points), in order and without repeats. Points are 0..1 on both axes, y down
 * (0 is the top; a north-up outline passes 1 − its latitude's share).
 * Null when there aren't two usable points.
 */
export function routeCells(outline: readonly (readonly [number, number])[] | undefined, n = MOTIF_BOX.size): Cell[] | null {
  if (!outline) return null
  const pts = outline
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map(([x, y]) => [Math.round(clamp01(x) * (n - 1)), Math.round(clamp01(y) * (n - 1))] as const)
  if (pts.length < 2) return null
  const out: Cell[] = []
  const seen = new Set<number>()
  const put = (x: number, y: number) => {
    const k = y * n + x
    if (seen.has(k)) return
    seen.add(k)
    out.push([x, y])
  }
  put(pts[0]![0], pts[0]![1])
  for (let i = 1; i < pts.length; i++) {
    let [x0, y0] = pts[i - 1]!
    const [x1, y1] = pts[i]!
    const dx = Math.abs(x1 - x0)
    const dy = -Math.abs(y1 - y0)
    const sx = x0 < x1 ? 1 : -1
    const sy = y0 < y1 ? 1 : -1
    let err = dx + dy
    for (;;) {
      put(x0, y0)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 >= dy) {
        err += dy
        x0 += sx
      }
      if (e2 <= dx) {
        err += dx
        y0 += sy
      }
    }
  }
  return out
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** The route motif's rows: the outline drawn as a line, green at the start and red at the end. */
function routeArt(outline: readonly (readonly [number, number])[] | undefined): readonly string[] {
  const cells = routeCells(outline)
  if (!cells) return ROAD_ART
  const n = MOTIF_BOX.size
  const rows = Array.from({ length: n }, () => Array<string>(n).fill('.'))
  for (const [x, y] of cells) rows[y]![x] = 'o'
  // engraved: a light edge below and right of the groove, where the disc shows
  for (const [x, y] of cells) if (x + 1 < n && y + 1 < n && rows[y + 1]![x + 1] === '.') rows[y + 1]![x + 1] = 'l'
  const first = cells[0]!
  const last = cells[cells.length - 1]!
  rows[last[1]]![last[0]] = 'r'
  rows[first[1]]![first[0]] = 'g'
  return rows.map((r) => r.join(''))
}

export interface MedalGrid {
  w: number
  h: number
  /** Row by row, a hex colour or null for transparent. */
  px: (string | null)[]
}

export interface MedalOptions {
  locked?: boolean
  /** A route's outline, 0..1 on both axes, y down: drawn by the `route` motif. */
  outline?: readonly (readonly [number, number])[]
}

export type DiscPart = 'outside' | 'outline' | 'rim' | 'field'

const inDisc = (x: number, y: number) => Math.hypot(x + 0.5 - DISC.cx, y + 0.5 - DISC.cy) <= DISC.r
const around = (x: number, y: number) => [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const
const onEdge = (x: number, y: number) => inDisc(x, y) && around(x, y).some(([a, b]) => !inDisc(a, b))

/** Which part of the disc a pixel is: its outline, the rim just inside it, or the field the motif sits on. */
function discPart(x: number, y: number): DiscPart {
  if (!inDisc(x, y)) return 'outside'
  if (onEdge(x, y)) return 'outline'
  if (around(x, y).some(([a, b]) => onEdge(a, b))) return 'rim'
  return 'field'
}

const PARTS: DiscPart[] = []
for (let y = 0; y < MEDAL_H; y++) for (let x = 0; x < MEDAL_W; x++) PARTS.push(discPart(x, y))

/** The disc part at a pixel. */
export function discPartAt(x: number, y: number): DiscPart {
  if (x < 0 || y < 0 || x >= MEDAL_W || y >= MEDAL_H) return 'outside'
  return PARTS[y * MEDAL_W + x]!
}

const RIBBON_X = 7
const RIBBON_W = 10
const RIBBON_COLS: readonly (keyof typeof RIBBON)[] = ['edge', 'main', 'main', 'shade', 'stripe', 'stripe', 'shade', 'main', 'main', 'edge']

/**
 * A medal as a grid of hex colours (null where it's transparent): the ribbon
 * on top, the disc in the tier's metal, the motif in the middle, and on the
 * hog tier Sir Loin's head on the disc's shoulder. A locked medal is a flat
 * grey silhouette with its motif in darker greys (the caller picks `question`
 * for a secret one).
 */
export function medalPixels(motif: MedalMotif, tier: Tier, opts: MedalOptions = {}): MedalGrid {
  const locked = opts.locked === true
  const metal = METALS[tierMetal(tier)]
  const px: (string | null)[] = Array<string | null>(MEDAL_W * MEDAL_H).fill(null)
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && y >= 0 && x < MEDAL_W && y < MEDAL_H) px[y * MEDAL_W + x] = c
  }

  // the ribbon, down to the clasp
  for (let y = 0; y <= 7; y++)
    for (let i = 0; i < RIBBON_W; i++) set(RIBBON_X + i, y, locked ? LOCKED.ribbon : RIBBON[RIBBON_COLS[i]!])
  // the clasp: a metal bar across the ribbon's foot
  for (let x = RIBBON_X; x < RIBBON_X + RIBBON_W; x++) {
    set(x, 6, locked ? LOCKED.edge : metal.outline)
    set(x, 8, locked ? LOCKED.edge : metal.outline)
    const end = x === RIBBON_X || x === RIBBON_X + RIBBON_W - 1
    const lit = x < RIBBON_X + 4 // the bar catches the light on its left
    set(x, 7, locked ? LOCKED.edge : end ? metal.outline : lit ? metal.light : metal.mid)
  }

  // the disc: outline, a bevelled and notched rim, the field
  for (let y = 0; y < MEDAL_H; y++)
    for (let x = 0; x < MEDAL_W; x++) {
      const part = discPartAt(x, y)
      if (part === 'outside') continue
      if (locked) {
        set(x, y, part === 'outline' ? LOCKED.edge : LOCKED.disc)
        continue
      }
      if (part === 'outline') set(x, y, metal.outline)
      else if (part === 'field') set(x, y, metal.mid)
      else {
        const dx = x + 0.5 - DISC.cx
        const dy = y + 0.5 - DISC.cy
        const lit = -dx - dy // light from the top left
        // milled: 24 notches round the rim, every other one a shade darker
        const notch = Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 24) % 2 === 0
        set(x, y, lit > 4 ? (notch ? metal.light : metal.mid) : lit < -4 ? (notch ? metal.dark : metal.outline) : notch ? metal.mid : metal.dark)
      }
    }

  // the motif
  const art = motif === 'route' ? routeArt(opts.outline) : MOTIF_ART[motif]
  for (let r = 0; r < art.length; r++) {
    const row = art[r]!
    for (let c = 0; c < row.length; c++) {
      const k = row[c]!
      if (k === '.') continue
      const color = locked ? (STROKES.has(k) ? LOCKED.ink : LOCKED.fill) : keyColor(k, metal)
      set(MOTIF_BOX.x + c, MOTIF_BOX.y + r, color)
    }
  }

  // the hog tier: Sir Loin on the disc's shoulder
  if (tier === 4 && !locked)
    for (let r = 0; r < BADGE_ART.length; r++) {
      const row = BADGE_ART[r]!
      for (let c = 0; c < row.length; c++) {
        const k = row[c]!
        if (k !== '.') set(BADGE_BOX.x + c, BADGE_BOX.y + r, HOG_KEYS[k as HogKey])
      }
    }

  return { w: MEDAL_W, h: MEDAL_H, px }
}

function keyColor(k: string, metal: Metal): string {
  if (Object.hasOwn(METAL_KEYS, k)) return metal[METAL_KEYS[k as MetalKey]]
  if (Object.hasOwn(INK, k)) return INK[k as InkKey]
  if (Object.hasOwn(HOG_KEYS, k)) return HOG_KEYS[k as HogKey]
  throw new Error(`medal-art: unknown key ${k}`)
}

/** One horizontal run of a colour: what the renderer draws as one rect. */
export interface MedalRun {
  x: number
  y: number
  w: number
  fill: string
}

/** The grid as horizontal runs of one colour each, so an SVG needs a rect per run, not per pixel. */
export function medalRuns(grid: MedalGrid): MedalRun[] {
  const runs: MedalRun[] = []
  for (let y = 0; y < grid.h; y++) {
    let x = 0
    while (x < grid.w) {
      const fill = grid.px[y * grid.w + x]
      if (!fill) {
        x++
        continue
      }
      let end = x + 1
      while (end < grid.w && grid.px[y * grid.w + end] === fill) end++
      runs.push({ x, y, w: end - x, fill })
      x = end
    }
  }
  return runs
}
