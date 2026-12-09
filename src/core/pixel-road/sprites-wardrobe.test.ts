import { describe, expect, it } from 'vitest'
import { CATALOG, DEFAULT_OUTFIT, resolveLook, type Look, type Outfit } from '../wardrobe'
import { hex, type Pixel } from './color'
import { BRAND } from './palettes'
import { PEDAL_FRAMES, SPOKE_FRAMES, SpriteCache, TILT_MAX, rasterSprite, type Sprite } from './sprites'

const look = (o: Partial<Outfit> = {}) => resolveLook({ ...DEFAULT_OUTFIT, ...o }, BRAND.stayer)
type Pose = { frame?: number; spoke?: number; tilt?: number; standing?: boolean }
const dressed = (l: Look | undefined, pose: Pose = {}): Sprite =>
  rasterSprite({ kind: 'rider', frame: pose.frame ?? 2, spoke: pose.spoke ?? 0, tilt: pose.tilt ?? 0, standing: pose.standing ?? false, look: l })
const rider = (o?: Partial<Outfit>, pose: Pose = {}): Sprite => dressed(o ? look(o) : undefined, pose)
/** Every pose the road draws: each pedal and spoke frame, every tilt, seated and standing. */
const POSES: Pose[] = []
for (let frame = 0; frame < PEDAL_FRAMES; frame++)
  for (let spoke = 0; spoke < SPOKE_FRAMES; spoke++)
    for (let tilt = -TILT_MAX; tilt <= TILT_MAX; tilt++) for (const standing of [false, true]) POSES.push({ frame, spoke, tilt, standing })
const has = (s: Sprite, c: string): boolean => s.px.includes(hex(c) >>> 0)
const count = (s: Sprite, c: Pixel): number => s.px.reduce((n, p) => n + (p === c >>> 0 ? 1 : 0), 0)

/** FNV-1a over every pose's pixels, parts and box: a change anywhere in the rider's drawing changes it. */
function digest(sprite: (pose: Pose) => Sprite): string {
  let h = 0x811c9dc5
  const take = (n: number) => {
    h = Math.imul(h ^ (n >>> 0), 0x01000193) >>> 0
  }
  for (const pose of POSES) {
    const s = sprite(pose)
    for (const p of s.px) take(p)
    for (const p of s.part) take(p)
    for (const v of [s.box.x0, s.box.y0, s.box.x1, s.box.y1]) take(v)
  }
  return h.toString(16).padStart(8, '0')
}

describe('the rider in a look', () => {
  it('without a look is still the rider the Pixel Road drew before the wardrobe, in every pose', () => {
    // recorded from the rider before the wardrobe (main at 99906d1); the default outfit is checked against this rider below
    expect(digest((pose) => rider(undefined, pose))).toBe('53b30597')
  })

  it('in the default outfit is pixel for pixel the Pixel Road rider, in every pose', () => {
    for (const pose of POSES) {
      const [a, b] = [rider({}, pose), rider(undefined, pose)]
      const at = JSON.stringify(pose)
      expect(a.px.join(), at).toBe(b.px.join())
      expect(a.part.join(), at).toBe(b.part.join())
      expect(a.box, at).toEqual(b.box)
    }
  })

  it("puts a jersey's pattern on the jersey only, never on a frame of the same white", () => {
    // the Track bike is the Track lines and Sash jerseys' white: the same bike in a colour of its own shows where its frame is
    const own = '#010203'
    for (const jersey of ['jersey.lanes', 'jersey.sash']) {
      const white = look({ jersey, bike: 'bike.track' })
      const marked: Look = { ...white, bike: { ...white.bike, colour: own } }
      for (const pose of POSES) {
        const [a, b] = [dressed(white, pose), dressed(marked, pose)]
        for (let i = 0; i < b.px.length; i++) if (b.px[i] === hex(own) >>> 0) expect(a.px[i], `${jersey} ${JSON.stringify(pose)} at ${i}`).toBe(hex(white.bike.colour) >>> 0)
      }
    }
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
