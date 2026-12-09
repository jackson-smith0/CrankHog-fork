import { describe, expect, it } from 'vitest'
import { BRAND_COLORS } from '@shared/brand'
import { BIOME_IDS, type BiomeId } from './biomes'
import { hex } from './color'
import { DUSK_S, nightAmount, placeForZone, sunTimes } from './daylight'
import { BRAND, paletteFor, ROLES } from './palettes'
import { CLEAR, FADE_S, describeWeather, effectOf, localKind, weatherNow, weatherTimeline, WEATHER_KINDS } from './weather'
import { ZONES } from './zones'
import { coachJersey, GHOST_KIT, rasterSprite } from './sprites'

function hsl(c: number): { h: number; s: number; l: number } {
  const [r, g, b] = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255].map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  const h = max === min ? 0 : max === r ? (60 * ((g - b) / (max - min)) + 360) % 360 : max === g ? 60 * ((b - r) / (max - min)) + 120 : 60 * ((r - g) / (max - min)) + 240
  return { h, s, l }
}
/** Sir Loin's own pink: a light, fairly saturated rose (hue about 350°). No scenery colour is that. */
function hogPink(c: number): boolean {
  const { h, s, l } = hsl(c)
  return s >= 0.3 && l >= 0.6 && (h >= 325 || h <= 5)
}
/** Anything a rider could wear that reads as pink beside him: rose, magenta or hot pink, at any lightness that shows. */
function pinkJersey(c: number): boolean {
  const { h, s, l } = hsl(c)
  return s >= 0.3 && l >= 0.35 && (h >= 290 || h <= 15)
}

const steady = (b: BiomeId) => ({ a: b, b, t: 0 })

describe('weather', () => {
  it('is the same for the same seed and starts every ride clear', () => {
    const a = weatherTimeline(11)
    const b = weatherTimeline(11)
    for (let s = 0; s < 20_000; s += 97) expect(a.at(s).spell).toEqual(b.at(s).spell)
    for (let seed = 1; seed < 30; seed++) {
      const first = weatherTimeline(seed).at(0).spell
      expect(first.kind).toBe('clear')
      expect(first.endS - first.startS).toBeGreaterThanOrEqual(120)
      expect(first.endS - first.startS).toBeLessThanOrEqual(240)
    }
  })

  it('lasts 3 to 8 minutes a spell and never repeats back to back', () => {
    const tl = weatherTimeline(77)
    let prev = tl.at(0).spell
    for (let s = 0; s < 40_000; s += 30) {
      const cur = tl.at(s).spell
      if (cur.startS !== prev.startS) {
        expect(cur.kind).not.toBe(prev.kind)
        expect(cur.endS - cur.startS).toBeGreaterThanOrEqual(180)
        expect(cur.endS - cur.startS).toBeLessThanOrEqual(480)
        prev = cur
      }
    }
  })

  it('only snows in the mountains and the city, and only blows dust in the canyon', () => {
    for (const b of BIOME_IDS) {
      expect(effectOf('snow', b).snow > 0).toBe(b === 'mountains' || b === 'city')
      expect(effectOf('dust', b).dust > 0).toBe(b === 'canyon')
    }
    expect(localKind('snow', 'meadow')).toBe('rain')
    expect(localKind('dust', 'coast')).toBe('clear')
    const tl = weatherTimeline(3)
    for (let s = 0; s < 30_000; s += 11) {
      expect(weatherNow(tl, s, steady('meadow')).snow).toBe(0)
      expect(weatherNow(tl, s, steady('city')).dust).toBe(0)
    }
  })

  it('never changes faster than a fade allows, so nothing flashes', () => {
    for (const seed of [1, 2, 3]) {
      const tl = weatherTimeline(seed)
      let prev = weatherNow(tl, 0, steady('mountains'))
      for (let s = 0.5; s < 10_000; s += 0.5) {
        const now = weatherNow(tl, s, steady('mountains'))
        for (const k of ['overcast', 'rain', 'fog', 'snow', 'dust'] as const) expect(Math.abs(now[k] - prev[k])).toBeLessThanOrEqual((0.5 / FADE_S) * 1.6 + 1e-9)
        prev = now
      }
    }
  }, 30_000)

  it('names the weather in words', () => {
    expect(describeWeather(CLEAR)).toBe('clear')
    for (const k of WEATHER_KINDS) expect(describeWeather(effectOf(k, k === 'dust' ? 'canyon' : 'mountains'))).toBe(k)
  })
})

describe('day and night', () => {
  const london = placeForZone('Europe/London', 0)
  const at = (iso: string) => Date.parse(iso)
  const hm = (ms: number) => new Date(ms).toISOString().slice(11, 16)

  it('knows sunrise and sunset to within a couple of minutes', () => {
    // London, 2 December 2026: sunrise 07:44, sunset 15:54 (GMT)
    const s = sunTimes(at('2026-12-02T12:00:00Z'), london)
    if ('polar' in s) throw new Error('not polar')
    expect(Math.abs(s.riseMs - at('2026-12-02T07:44:00Z'))).toBeLessThan(3 * 60_000)
    expect(Math.abs(s.setMs - at('2026-12-02T15:54:00Z'))).toBeLessThan(3 * 60_000)
    // New York, 21 June 2026: sunrise 09:25, sunset 00:31 UTC
    const ny = sunTimes(at('2026-06-21T16:00:00Z'), placeForZone('America/New_York', 240))
    if ('polar' in ny) throw new Error('not polar')
    expect(hm(ny.riseMs)).toMatch(/^09:2[3-7]$/)
    expect(hm(ny.setMs)).toMatch(/^00:(29|3[0-3])$/)
  })

  it('is night after sunset and day after sunrise, easing in between', () => {
    expect(nightAmount(at('2026-12-02T01:10:00Z'), london)).toBe(1)
    expect(nightAmount(at('2026-12-02T12:00:00Z'), london)).toBe(0)
    const s = sunTimes(at('2026-12-02T12:00:00Z'), london)
    if ('polar' in s) throw new Error('not polar')
    expect(nightAmount(s.setMs, london)).toBeCloseTo(0.5, 1)
    let prev = nightAmount(s.setMs - DUSK_S * 1000, london)
    for (let d = -DUSK_S; d <= DUSK_S; d += 1) {
      const n = nightAmount(s.setMs + d * 1000, london)
      expect(n).toBeGreaterThanOrEqual(prev - 1e-9)
      expect(n - prev).toBeLessThanOrEqual(2 / DUSK_S)
      prev = n
    }
  })

  it('handles the midnight sun and the polar night', () => {
    const tromso = { lat: 69.6, lon: 18.9 }
    expect(nightAmount(at('2026-06-21T23:00:00Z'), tromso)).toBe(0)
    expect(nightAmount(at('2026-12-21T12:00:00Z'), tromso)).toBe(1)
  })

  it('places every time zone it knows, and guesses from the offset for the rest', () => {
    expect(Object.keys(ZONES).length).toBeGreaterThan(400)
    for (const [, [lat, lon]] of Object.entries(ZONES)) {
      expect(Math.abs(lat)).toBeLessThanOrEqual(90)
      expect(Math.abs(lon)).toBeLessThanOrEqual(180)
    }
    expect(placeForZone('Asia/Calcutta', -330).lat).toBeCloseTo(22.5, 0)
    expect(placeForZone('Europe/Oslo', -60).lat).toBeCloseTo(59.9, 0)
    expect(placeForZone('Mars/Olympus', 300)).toEqual({ lat: 45, lon: -75 })
    expect(placeForZone(undefined, -60)).toEqual({ lat: 45, lon: 15 })
  })
})

describe('palettes', () => {
  it('has every role for every biome, by day, by night and under cloud', () => {
    for (const b of BIOME_IDS)
      for (const nt of [0, 2, 4])
        for (const oc of [0, 3]) {
          const p = paletteFor(b, nt, oc)
          for (const r of ROLES) expect(typeof p[r]).toBe('number')
          expect(p.sky).toHaveLength(4)
        }
  })

  it('keeps Sir Loin the only thing in his pink', () => {
    expect(hogPink(hex(BRAND.hog))).toBe(true)
    expect(hogPink(hex(BRAND.hogShade))).toBe(true)
    for (const b of BIOME_IDS)
      for (const nt of [0, 4])
        for (const oc of [0, 3]) {
          const p = paletteFor(b, nt, oc)
          for (const c of [...ROLES.map((r) => p[r]), ...p.sky]) expect(hogPink(c)).toBe(false)
        }
  })

  it('never puts a coach in pink: every hue a coach can have makes a jersey outside his rose and magenta', () => {
    expect(pinkJersey(hex(BRAND.hog))).toBe(true)
    const riderHue = hsl(hex(BRAND.stayer)).h
    for (let h = 0; h < 360; h += 0.5) {
      const { jersey, shade } = coachJersey(h)
      // and never the rider's own blue
      expect(Math.abs(hsl(jersey).h - riderHue), `hue ${h}`).toBeGreaterThan(15)
      expect(pinkJersey(jersey), `hue ${h}`).toBe(false)
      expect(pinkJersey(shade), `hue ${h}`).toBe(false)
    }
  })

  it('dresses a friend’s ghost in greys: never pink, never the coach’s or your colours, never any colour', () => {
    const chroma = (c: number) => Math.max(c & 255, (c >>> 8) & 255, (c >>> 16) & 255) - Math.min(c & 255, (c >>> 8) & 255, (c >>> 16) & 255)
    for (const c of Object.values(GHOST_KIT)) {
      expect(pinkJersey(hex(c)), c).toBe(false)
      expect(chroma(hex(c)), c).toBeLessThanOrEqual(12)
    }
    // and nothing else gets into the sprite but its Night outline
    const night = hex(BRAND.night) >>> 0
    for (const standing of [false, true]) {
      const px = new Set(rasterSprite({ kind: 'ghost', frame: 3, spoke: 1, tilt: 2, standing }).px)
      for (const p of px) if (p !== 0 && p !== night) expect(chroma(p)).toBeLessThanOrEqual(12)
    }
  })

  it('dresses the cast in the brand colours', () => {
    for (const [k, v] of Object.entries(BRAND)) expect(BRAND_COLORS[k as keyof typeof BRAND_COLORS]).toBe(v)
  })

  it('makes night darker than day, except what gives off light', () => {
    const lum = (c: number) => (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255)
    for (const b of BIOME_IDS) {
      const d = paletteFor(b, 0, 0)
      const n = paletteFor(b, 4, 0)
      expect(lum(n.grass)).toBeLessThan(lum(d.grass))
      expect(lum(n.sky[0])).toBeLessThan(lum(d.sky[0]))
      expect(n.lit).toBe(hex('#ffd47a'))
    }
  })
})
