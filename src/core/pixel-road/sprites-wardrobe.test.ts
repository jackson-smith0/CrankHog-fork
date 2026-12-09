import { describe, expect, it } from 'vitest'
import { CATALOG, DEFAULT_OUTFIT, resolveLook, type Outfit } from '../wardrobe'
import { hex, type Pixel } from './color'
import { BRAND } from './palettes'
import { PEDAL_FRAMES, SpriteCache, TILT_MAX, rasterSprite, type Sprite } from './sprites'

const look = (o: Partial<Outfit> = {}) => resolveLook({ ...DEFAULT_OUTFIT, ...o }, BRAND.stayer)
const rider = (o?: Partial<Outfit>, pose: { frame?: number; tilt?: number; standing?: boolean } = {}): Sprite =>
  rasterSprite({ kind: 'rider', frame: pose.frame ?? 2, spoke: 0, tilt: pose.tilt ?? 0, standing: pose.standing ?? false, look: o ? look(o) : undefined })
const has = (s: Sprite, c: string): boolean => s.px.includes(hex(c) >>> 0)
const count = (s: Sprite, c: Pixel): number => s.px.reduce((n, p) => n + (p === c >>> 0 ? 1 : 0), 0)

describe('the rider in a look', () => {
  it('in the default outfit is pixel for pixel the Pixel Road rider, in every pose', () => {
    for (let frame = 0; frame < PEDAL_FRAMES; frame++)
      for (const tilt of [-TILT_MAX, 0, TILT_MAX])
        for (const standing of [false, true]) expect(rider({}, { frame, tilt, standing }).px.join()).toBe(rider(undefined, { frame, tilt, standing }).px.join())
  })

  it('draws every item differently from the default', () => {
    const plain = rider({}).px.join()
    for (const i of CATALOG.filter((i) => !Object.values(DEFAULT_OUTFIT).includes(i.id))) expect(rider({ [i.slot]: i.id }).px.join(), i.id).not.toBe(plain)
  })

  it('wears the colours it names', () => {
    expect(has(rider({ jersey: 'jersey.plain-red' }), '#d7263d')).toBe(true)
    expect(has(rider({ pants: 'pants.plain-olive' }), '#5d6232')).toBe(true)
    expect(has(rider({ bike: 'bike.steel' }), '#2a5a8c')).toBe(true)
    expect(has(rider({ helmet: 'helmet.road-black' }), '#1b1d22')).toBe(true)
  })

  it('puts the Roman set on: a bronze helm and plume, a cape, bronze greaves and the chariot', () => {
    const s = rider({ helmet: 'helmet.crested', jersey: 'jersey.cuirass', pants: 'pants.greaves', bike: 'bike.chariot' })
    expect(count(s, hex('#a8212b'))).toBeGreaterThan(30) // the plume, the cape and the tunic
    expect(count(s, hex('#b8862b'))).toBeGreaterThan(30) // the helm, the cuirass, the greaves and the chariot
    // the cape streams out behind: well back past where the plain rider ends
    expect(s.box.x0).toBeLessThan(rider({}).box.x0 - 4)
  })

  it('keeps each look its own in the cache', () => {
    const cache = new SpriteCache()
    const key = { kind: 'rider' as const, frame: 0, spoke: 0, tilt: 0, standing: false }
    const a = cache.get({ ...key, look: look() })
    const b = cache.get({ ...key, look: look({ jersey: 'jersey.hoops' }) })
    expect(a).not.toBe(b)
    expect(cache.get({ ...key, look: look() })).toBe(a)
  })

  it('never dresses anyone but the rider', () => {
    const coach = rasterSprite({ kind: 'coach', frame: 0, spoke: 0, tilt: 0, standing: false, jerseyHue: 120 })
    const dressed = rasterSprite({ kind: 'coach', frame: 0, spoke: 0, tilt: 0, standing: false, jerseyHue: 120, look: look({ jersey: 'jersey.hoops' }) })
    expect(dressed.px.join()).toBe(coach.px.join())
  })
})
