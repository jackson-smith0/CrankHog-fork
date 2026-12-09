import { describe, expect, it } from 'vitest'
import { BRAND_COLORS } from '@shared/brand'
import { distance, hex } from '../pixel-road/color'
import { MEDAL_MOTIFS, type MedalMotif, type Tier } from './catalog'
import {
  BADGE_BOX,
  INK,
  LOCKED,
  MEDAL_H,
  MEDAL_W,
  METALS,
  MOTIF_ART,
  MOTIF_BOX,
  RIBBON,
  SIR_LOIN,
  discPartAt,
  medalPixels,
  medalRuns,
  routeCells,
  tierMetal,
  type MedalGrid,
} from './medal-art'

const TIERS: Tier[] = [1, 2, 3, 4]

// The same colour rules as the Pixel Road's palettes (pixel-road/sky.test.ts).
function hsl(c: number): { h: number; s: number; l: number } {
  const [r, g, b] = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255].map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  const h = max === min ? 0 : max === r ? (60 * ((g - b) / (max - min)) + 360) % 360 : max === g ? 60 * ((b - r) / (max - min)) + 120 : 60 * ((r - g) / (max - min)) + 240
  return { h, s, l }
}
/** Sir Loin's own pink: a light, fairly saturated rose (hue about 350°). */
function hogPink(c: number): boolean {
  const { h, s, l } = hsl(c)
  return s >= 0.3 && l >= 0.6 && (h >= 325 || h <= 5)
}
/** Anything that reads as pink beside him: rose, magenta or hot pink (the coach jersey rule). */
function pinkJersey(c: number): boolean {
  const { h, s, l } = hsl(c)
  return s >= 0.3 && l >= 0.35 && (h >= 290 || h <= 15)
}

const MEDAL_PALETTE: [string, string][] = [
  ...Object.entries(METALS).flatMap(([m, v]) => Object.entries(v).map(([k, c]) => [`${m}.${k}`, c] as [string, string])),
  ...Object.entries(RIBBON).map(([k, c]) => [`ribbon.${k}`, c] as [string, string]),
  ...Object.entries(INK).map(([k, c]) => [`ink.${k}`, c] as [string, string]),
  ...Object.entries(LOCKED).map(([k, c]) => [`locked.${k}`, c] as [string, string]),
]
const HOG_COLORS = new Set<string>(Object.values(SIR_LOIN))
const LOCKED_COLORS = new Set<string>(Object.values(LOCKED))

const at = (g: MedalGrid, x: number, y: number) => g.px[y * g.w + x] ?? null
const inBox = (x: number, y: number, b: { x: number; y: number; w: number; h: number }) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h
const MOTIF_RECT = { x: MOTIF_BOX.x, y: MOTIF_BOX.y, w: MOTIF_BOX.size, h: MOTIF_BOX.size }

/** Every cell an 8-neighbour of another, as one piece. */
function connected(cells: readonly (readonly [number, number])[]): boolean {
  if (cells.length === 0) return false
  const key = (x: number, y: number) => `${x},${y}`
  const all = new Set(cells.map(([x, y]) => key(x, y)))
  const seen = new Set<string>([key(cells[0]![0], cells[0]![1])])
  const queue = [cells[0]!]
  while (queue.length) {
    const [x, y] = queue.pop()!
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const k = key(x + dx, y + dy)
        if (all.has(k) && !seen.has(k)) {
          seen.add(k)
          queue.push([x + dx, y + dy])
        }
      }
  }
  return seen.size === all.size
}

describe('medal art', () => {
  it('draws every motif in the catalog, and nothing else', () => {
    expect(Object.keys(MOTIF_ART).sort()).toEqual([...MEDAL_MOTIFS].sort())
    const seen = new Set<string>()
    for (const m of MEDAL_MOTIFS) {
      const art = MOTIF_ART[m]
      expect(art, m).toHaveLength(MOTIF_BOX.size)
      for (const row of art) {
        expect(row, m).toHaveLength(MOTIF_BOX.size)
        expect(row, m).toMatch(/^[.odmlkwraygGbBcnsSHhTK]+$/)
      }
      const inked = art.join('').replace(/\./g, '').length
      expect(inked, `${m} is drawn`).toBeGreaterThanOrEqual(16)
      const key = art.join('\n')
      expect(seen.has(key), `${m} is its own drawing`).toBe(false)
      seen.add(key)
    }
  })

  it('renders every motif at every tier, locked or not, on one grid size', () => {
    for (const m of MEDAL_MOTIFS)
      for (const t of TIERS)
        for (const locked of [false, true]) {
          const g = medalPixels(m, t, { locked })
          expect(g.w).toBe(MEDAL_W)
          expect(g.h).toBe(MEDAL_H)
          expect(g.px).toHaveLength(MEDAL_W * MEDAL_H)
          for (const c of g.px) if (c !== null) expect(c).toMatch(/^#[0-9a-f]{6}$/)
          // the motif is there: the middle of the disc isn't bare metal
          const field = locked ? LOCKED.disc : METALS[tierMetal(t)].mid
          let drawn = 0
          for (let y = MOTIF_BOX.y; y < MOTIF_BOX.y + MOTIF_BOX.size; y++)
            for (let x = MOTIF_BOX.x; x < MOTIF_BOX.x + MOTIF_BOX.size; x++) if (at(g, x, y) !== field) drawn++
          expect(drawn, `${m} ${t} ${locked}`).toBeGreaterThanOrEqual(12)
        }
  })

  it('has a ribbon on top and a round disc below, in the tier’s metal', () => {
    for (const t of TIERS) {
      const g = medalPixels('star', t)
      const metal = METALS[tierMetal(t)]
      expect(at(g, 11, 0)).toBe(RIBBON.stripe)
      expect(at(g, 0, 0)).toBeNull()
      expect(at(g, 12, 27)).toBe(metal.outline) // the disc's foot
      expect(at(g, 2, 18)).toBe(metal.outline) // its left edge
      expect(at(g, 0, 18)).toBeNull()
      expect(at(g, 23, 27)).toBeNull()
    }
    expect(tierMetal(1)).toBe('bronze')
    expect(tierMetal(2)).toBe('silver')
    expect(tierMetal(3)).toBe('gold')
    expect(tierMetal(4)).toBe('gold')
  })

  it('keeps every motif pixel inside the disc’s field, clear of the rim', () => {
    for (const m of MEDAL_MOTIFS) {
      const art = MOTIF_ART[m]
      for (let r = 0; r < art.length; r++)
        for (let c = 0; c < art[r]!.length; c++)
          if (art[r]![c] !== '.') expect(discPartAt(MOTIF_BOX.x + c, MOTIF_BOX.y + r), `${m} at ${c},${r}`).toBe('field')
    }
    // the whole motif square is field, so a route can go anywhere in it
    for (let y = MOTIF_BOX.y; y < MOTIF_BOX.y + MOTIF_BOX.size; y++)
      for (let x = MOTIF_BOX.x; x < MOTIF_BOX.x + MOTIF_BOX.size; x++) expect(discPartAt(x, y)).toBe('field')
  })

  it('keeps the medal palette out of Sir Loin’s rose and the coach’s magenta', () => {
    expect(hogPink(hex(SIR_LOIN.hog))).toBe(true)
    expect(hogPink(hex(SIR_LOIN.hogShade))).toBe(true)
    for (const [name, c] of MEDAL_PALETTE) {
      expect(hogPink(hex(c)), name).toBe(false)
      expect(pinkJersey(hex(c)), name).toBe(false)
      expect(distance(hex(c), hex(SIR_LOIN.hog)), name).toBeGreaterThan(48)
      expect(distance(hex(c), hex(SIR_LOIN.hogShade)), name).toBeGreaterThan(48)
      expect(HOG_COLORS.has(c), name).toBe(false)
    }
  })

  it('dresses Sir Loin in his brand colours', () => {
    expect(SIR_LOIN).toEqual({ hog: BRAND_COLORS.hog, hogShade: BRAND_COLORS.hogShade, tusk: BRAND_COLORS.tusk, night: BRAND_COLORS.night })
  })

  it('uses his colours only on the hog medal and the hog tier’s badge', () => {
    for (const m of MEDAL_MOTIFS) {
      if (m !== 'hog') expect(MOTIF_ART[m].join(''), m).not.toMatch(/[HhTK]/)
      for (const t of TIERS) {
        const g = medalPixels(m, t)
        let badge = 0
        for (let y = 0; y < g.h; y++)
          for (let x = 0; x < g.w; x++) {
            const c = at(g, x, y)
            if (!c || !HOG_COLORS.has(c)) continue
            const allowed = (t === 4 && inBox(x, y, BADGE_BOX)) || (m === 'hog' && inBox(x, y, MOTIF_RECT))
            expect(allowed, `${m} tier ${t} at ${x},${y}`).toBe(true)
            if (inBox(x, y, BADGE_BOX)) badge++
          }
        if (t === 4) expect(badge, `${m} wears the badge`).toBeGreaterThan(30)
      }
    }
    // the hog medal is all him: every inked pixel is one of his colours
    const g = medalPixels('hog', 3)
    for (let r = 0; r < MOTIF_BOX.size; r++)
      for (let c = 0; c < MOTIF_BOX.size; c++)
        if (MOTIF_ART.hog[r]![c] !== '.') expect(HOG_COLORS.has(at(g, MOTIF_BOX.x + c, MOTIF_BOX.y + r)!)).toBe(true)
  })

  it('draws a locked medal in the grey set only, with no badge', () => {
    for (const [name, c] of Object.entries(LOCKED)) {
      const { s } = hsl(hex(c))
      expect(s, name).toBeLessThan(0.12)
    }
    for (const m of MEDAL_MOTIFS)
      for (const t of TIERS) {
        const g = medalPixels(m, t, { locked: true, outline: [[0, 0], [1, 1]] })
        for (const c of g.px) if (c !== null) expect(LOCKED_COLORS.has(c), `${m} ${t} ${c}`).toBe(true)
        // the same silhouette as the medal it stands for
        const open = medalPixels(m, t, { outline: [[0, 0], [1, 1]] })
        for (let i = 0; i < g.px.length; i++) {
          const x = i % MEDAL_W
          const y = Math.floor(i / MEDAL_W)
          if (!inBox(x, y, BADGE_BOX)) expect(g.px[i] === null, `${m} ${t} at ${x},${y}`).toBe(open.px[i] === null)
        }
      }
  })

  it('rasterises a route outline into one connected line', () => {
    const outlines: [number, number][][] = [
      [[0, 0], [1, 1]],
      [[0, 1], [0.3, 0.2], [0.6, 0.8], [1, 0]],
      [[0.1, 0.5], [0.5, 0], [0.9, 0.5], [0.5, 1], [0.1, 0.5]],
      [[0.2, 0.9], [0.25, 0.1], [0.8, 0.15], [0.75, 0.95], [0.21, 0.88]],
    ]
    for (const o of outlines) {
      const cells = routeCells(o)!
      expect(cells).not.toBeNull()
      expect(connected(cells), JSON.stringify(o)).toBe(true)
      for (const [x, y] of cells) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThan(MOTIF_BOX.size)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThan(MOTIF_BOX.size)
      }
      expect(cells[0]).toEqual([Math.round(o[0]![0] * 11), Math.round(o[0]![1] * 11)])
      expect(new Set(cells.map((c) => c.join())).size).toBe(cells.length)
    }
    // a diagonal is a staircase of single steps, with no gaps
    expect(routeCells([[0, 0], [1, 1]])).toEqual(Array.from({ length: 12 }, (_, i) => [i, i]))
    // out-of-range and broken points are clamped or dropped
    expect(routeCells([[-1, 2], [Number.NaN, 0.5], [2, -1]])).toEqual(Array.from({ length: 12 }, (_, i) => [i, 11 - i]))
    expect(routeCells([[0.5, 0.5]])).toBeNull()
    expect(routeCells([])).toBeNull()
    expect(routeCells(undefined)).toBeNull()
  })

  it('draws the route on the medal, green at the start and red at the end, or a winding road without one', () => {
    const outline: [number, number][] = [[0, 1], [0.3, 0.2], [0.6, 0.8], [1, 0]]
    const g = medalPixels('route', 3, { outline })
    const cells = routeCells(outline)!
    const metal = METALS.gold
    const [sx, sy] = cells[0]!
    const [ex, ey] = cells[cells.length - 1]!
    expect(at(g, MOTIF_BOX.x + sx, MOTIF_BOX.y + sy)).toBe(INK.g)
    expect(at(g, MOTIF_BOX.x + ex, MOTIF_BOX.y + ey)).toBe(INK.r)
    for (const [x, y] of cells.slice(1, -1)) expect(at(g, MOTIF_BOX.x + x, MOTIF_BOX.y + y)).toBe(metal.outline)
    // no outline (or one too short to draw) falls back to the road
    const road = medalPixels('route', 3)
    expect(medalPixels('route', 3, { outline: [[0.5, 0.5]] }).px).toEqual(road.px)
    expect(road.px).not.toEqual(g.px)
    // the outline only changes the route medal
    expect(medalPixels('star', 3, { outline }).px).toEqual(medalPixels('star', 3).px)
  })

  it('packs the grid into horizontal runs that redraw it exactly', () => {
    for (const [m, t, locked] of [['hog', 4, false], ['wheel', 1, false], ['question', 2, true], ['route', 3, false]] as [MedalMotif, Tier, boolean][]) {
      const g = medalPixels(m, t, { locked })
      const runs = medalRuns(g)
      const back: (string | null)[] = Array<string | null>(g.w * g.h).fill(null)
      for (const r of runs) for (let x = r.x; x < r.x + r.w; x++) back[r.y * g.w + x] = r.fill
      expect(back).toEqual(g.px)
      const filled = g.px.filter(Boolean).length
      expect(runs.length).toBeLessThan(filled * 0.6)
      // touching runs on a row are always different colours
      for (let i = 1; i < runs.length; i++) {
        const a = runs[i - 1]!
        const b = runs[i]!
        if (a.y === b.y && a.x + a.w === b.x) expect(a.fill).not.toBe(b.fill)
      }
    }
  })
})
