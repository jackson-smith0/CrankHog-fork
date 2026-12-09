import { describe, expect, it } from 'vitest'
import { CATALOG, itemById, itemsFor } from './catalog'
import { SLOTS, type Look } from './look'

const hexes = (look: Look[keyof Look]): string[] =>
  Object.values(look).flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v): v is string => typeof v === 'string' && v.startsWith('#'))

/** Hue (degrees), saturation and lightness (0..1) of a #rrggbb colour. */
function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s, l }
}

describe('the wardrobe catalogue', () => {
  it('has unique ids, each prefixed by its slot', () => {
    const ids = CATALOG.map((i) => i.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const i of CATALOG) expect(i.id.startsWith(`${i.slot}.`)).toBe(true)
  })

  it('has something free in every slot', () => {
    for (const s of SLOTS) expect(itemsFor(s).some((i) => i.unlock.kind === 'free')).toBe(true)
  })

  it('has exactly one Roman item per slot, all behind the one secret', () => {
    const roman = CATALOG.filter((i) => i.unlock.kind === 'secret')
    expect(roman.map((i) => i.id).sort()).toEqual(['bike.chariot', 'helmet.crested', 'jersey.cuirass', 'pants.greaves'])
    for (const s of SLOTS) expect(roman.filter((i) => i.slot === s)).toHaveLength(1)
    for (const i of roman) expect(i.unlock).toEqual({ kind: 'secret', id: 'spqr' })
  })

  it('has eight early colours each for jerseys and bibs, in the order they unlock', () => {
    const early = [
      { kind: 'rides', count: 1 },
      { kind: 'rides', count: 3 },
      { kind: 'hours', hours: 5 },
      { kind: 'distance', km: 100 },
      { kind: 'rides', count: 10 },
      { kind: 'hours', hours: 10 },
      { kind: 'distance', km: 250 },
      { kind: 'hours', hours: 20 },
    ]
    for (const s of ['jersey', 'pants'] as const) {
      const swatches = itemsFor(s).filter((i) => i.swatch)
      expect(swatches.map((i) => i.unlock)).toEqual(early)
    }
    expect(CATALOG.filter((i) => i.swatch && i.slot !== 'jersey' && i.slot !== 'pants')).toEqual([])
  })

  it("keeps the early colours' ids, whatever their names become", () => {
    const ids = (s: 'jersey' | 'pants') => itemsFor(s).filter((i) => i.swatch).map((i) => i.id)
    expect(ids('jersey')).toEqual(['red', 'blue', 'green', 'yellow', 'black', 'white', 'orange', 'purple'].map((c) => `jersey.plain-${c}`))
    expect(ids('pants')).toEqual(['grey', 'white', 'red', 'blue', 'green', 'brown', 'olive', 'burgundy'].map((c) => `pants.plain-${c}`))
  })

  it('has no pink: Sir Loin is the only pink thing on the road', () => {
    for (const i of CATALOG) {
      for (const c of hexes(i.look)) {
        const { h, s, l } = hsl(c)
        const pinkish = s > 0.25 && l > 0.55 && (h >= 300 || h <= 15)
        expect(pinkish, `${i.id} ${c}`).toBe(false)
      }
    }
  })

  it('finds items by id', () => {
    expect(itemById('bike.chariot')?.look).toMatchObject({ frame: 'chariot' })
    expect(itemById('nope')).toBeUndefined()
  })
})
