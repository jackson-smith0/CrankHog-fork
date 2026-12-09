import { describe, expect, it } from 'vitest'
import { renderFrame } from './frame'
import { ART_H, ART_W_MAX, ART_W_MIN, castBox, intersects } from './layout'
import { Raster } from './raster'
import { PX_PER_M, shapeSlope } from './road'
import { pedalFrame, spokeFrame, SpriteCache, tiltStep } from './sprites'
import { snapshotLayout, snapshotNight, snapshotScene, type SnapshotRide } from './snapshot'

const LONDON = { timeZone: 'Europe/London', offsetMin: 0 }
const at = (iso: string) => Date.parse(iso)
const RIDE: SnapshotRide = { rideId: 'ride-1', distanceM: 31_400, movingS: 3_900, endedAt: at('2026-06-21T12:00:00Z') }

describe('snapshotLayout', () => {
  it('makes every art pixel a whole number of device pixels, about one CSS pixel', () => {
    for (const dpr of [1, 1.5, 2, 3])
      for (const w of [480, 640, 900]) {
        const l = snapshotLayout(w, 72, dpr)
        expect(l.cssPerArt * dpr).toBeCloseTo(Math.round(l.cssPerArt * dpr), 9)
        expect(l.cssPerArt).toBeGreaterThanOrEqual(0.95)
        expect(l.cssPerArt).toBeLessThan(1.5)
        expect(l.canvasCssW - w).toBeGreaterThanOrEqual(0)
        expect(l.canvasCssW - w).toBeLessThan(l.cssPerArt)
        expect(l.offsetX).toBeCloseTo((w - l.canvasCssW) / 2)
        expect(l.rows * l.cssPerArt).toBeGreaterThanOrEqual(72)
      }
  })

  it('shows 72 rows of the frame in a 72 px strip on ordinary screens', () => {
    expect(snapshotLayout(600, 72, 1).rows).toBe(72)
    expect(snapshotLayout(600, 72, 2).rows).toBe(72)
  })

  it('keeps the art within its width limits, stretching only past them', () => {
    expect(snapshotLayout(200, 72, 2).artW).toBe(ART_W_MIN)
    expect(snapshotLayout(200, 72, 2).canvasCssW).toBeCloseTo(200)
    expect(snapshotLayout(2400, 72, 2).artW).toBeLessThanOrEqual(ART_W_MAX)
  })

  it('never shows more rows than the frame has, and survives odd sizes', () => {
    expect(snapshotLayout(600, 1000, 1).rows).toBe(ART_H)
    for (const [w, h, d] of [
      [0, 0, 0],
      [Number.NaN, Number.NaN, Number.NaN],
      [-5, -5, -1],
      [Number.POSITIVE_INFINITY, 72, 2],
    ] as const) {
      const l = snapshotLayout(w, h, d)
      expect(l.artW).toBeGreaterThanOrEqual(ART_W_MIN)
      expect(l.artW).toBeLessThanOrEqual(ART_W_MAX)
      expect(l.rows).toBeGreaterThanOrEqual(1)
      expect(Number.isFinite(l.cssPerArt)).toBe(true)
    }
  })
})

describe('snapshotNight', () => {
  it('follows sunrise and sunset where the viewer is, at the moment the ride ended', () => {
    expect(snapshotNight(at('2026-06-21T12:00:00Z'), LONDON)).toBe(0)
    expect(snapshotNight(at('2026-12-21T00:00:00Z'), LONDON)).toBe(1)
    // the same moment is 11 am for a viewer in Sydney
    expect(snapshotNight(at('2026-12-21T00:00:00Z'), { timeZone: 'Australia/Sydney', offsetMin: -660 })).toBe(0)
  })

  it('finds a place from the offset for a zone it doesn’t know, and is day when the time is missing', () => {
    expect(snapshotNight(at('2026-12-21T00:00:00Z'), { timeZone: undefined, offsetMin: 0 })).toBe(1)
    expect(snapshotNight(at('2026-12-21T00:00:00Z'), { timeZone: 'Nowhere/Atall', offsetMin: Number.NaN })).toBe(1)
    expect(snapshotNight(Number.NaN, LONDON)).toBe(0)
    expect(snapshotNight(Number.POSITIVE_INFINITY, LONDON)).toBe(0)
  })
})

describe('snapshotScene', () => {
  const layout = snapshotLayout(600, 72, 2)

  it('puts the rider alone where the ride ended, with Sir Loin beside them when asked, and never the coach', () => {
    const alone = snapshotScene(RIDE, layout, LONDON).scene
    expect(alone.cameraM).toBe(31_400)
    expect(alone.cast.map((c) => c.kind)).toEqual(['rider'])
    expect(alone.cast[0]!.x).toBe(layout.riderX)
    const withHog = snapshotScene({ ...RIDE, hog: true }, layout, LONDON).scene
    // the far lane first, so the rider is drawn in front
    expect(withHog.cast.map((c) => c.kind)).toEqual(['hog', 'rider'])
    expect(withHog.cast[0]!.x).toBeGreaterThan(layout.riderX)
    expect(withHog.boards).toBeNull()
  })

  it('is the same scene for the same ride, on any app', () => {
    const a = snapshotScene(RIDE, layout, LONDON)
    const b = snapshotScene(RIDE, layout, LONDON)
    expect(a.top).toBe(b.top)
    expect(a.scene.world.seed).toBe(b.scene.world.seed)
    expect(a.scene.weather).toEqual(b.scene.weather)
    expect(snapshotScene({ ...RIDE, rideId: 'ride-2' }, layout, LONDON).scene.world.seed).not.toBe(a.scene.world.seed)
  })

  it('shows the whole of every rider in the strip, clear of each other, on any hill', () => {
    const sprites = new SpriteCache()
    for (const rows of [40, 56, 72, 120])
      for (let i = 0; i < 60; i++) {
        const l = snapshotLayout(600, rows, 1)
        const { scene, top } = snapshotScene({ ...RIDE, rideId: `ride-${i}`, distanceM: i * 1_733, hog: true }, l, LONDON)
        expect(top).toBeGreaterThanOrEqual(0)
        expect(top + l.rows).toBeLessThanOrEqual(ART_H)
        const boxes = scene.cast.map((k) => {
          const m = scene.cameraM + (k.x - scene.riderX) / PX_PER_M
          const sprite = sprites.get({ kind: k.kind, frame: pedalFrame(k.crankRad), spoke: spokeFrame(k.wheelM), tilt: tiltStep(shapeSlope(scene.road!, m)), standing: k.standing })
          const box = castBox(k.kind, k.x, scene.road!.height(m), sprite)
          // a short strip keeps the wheels on the road and loses heads first
          if (rows >= 72) expect(box.y).toBeGreaterThanOrEqual(top)
          expect(box.y + box.h).toBeLessThanOrEqual(top + l.rows)
          return box
        })
        expect(intersects(boxes[0]!, boxes[1]!)).toBe(false)
      }
  })

  it('falls back to day at the start of the world when the ride’s numbers are odd', () => {
    const odd = [
      { rideId: '', distanceM: 0, movingS: 0, endedAt: Number.NaN },
      { rideId: 'x', distanceM: Number.NaN, movingS: Number.POSITIVE_INFINITY, endedAt: Number.NaN },
      { rideId: 'x', distanceM: -50, movingS: -1, endedAt: Number.NEGATIVE_INFINITY },
      { rideId: undefined as unknown as string, distanceM: Number.POSITIVE_INFINITY, movingS: Number.NaN, endedAt: 0 },
    ]
    for (const ride of odd) {
      const { scene } = snapshotScene(ride, layout, { timeZone: undefined, offsetMin: Number.NaN })
      expect(Number.isFinite(scene.cameraM)).toBe(true)
      expect(() => renderFrame(new Raster(layout.artW, ART_H), scene, { sprites: new SpriteCache(), sky: new Map() })).not.toThrow()
    }
    expect(snapshotScene(odd[0]!, layout, LONDON).scene.night).toBe(0)
    expect(snapshotScene(odd[1]!, layout, LONDON).scene.cameraM).toBe(0)
  })

  it('draws a night frame darker than the day one', () => {
    const caches = { sprites: new SpriteCache(), sky: new Map<string, Uint32Array>() }
    const light = (endedAt: number) => {
      const { scene, top } = snapshotScene({ ...RIDE, endedAt }, layout, LONDON)
      const r = new Raster(layout.artW, ART_H)
      renderFrame(r, scene, caches)
      let sum = 0
      for (let y = top; y < top + layout.rows; y++)
        for (let x = 0; x < layout.artW; x++) {
          const p = r.get(x, y)
          sum += (p & 0xff) + ((p >>> 8) & 0xff) + ((p >>> 16) & 0xff)
        }
      return sum
    }
    expect(light(at('2026-12-21T00:00:00Z'))).toBeLessThan(light(at('2026-06-21T12:00:00Z')) * 0.8)
  })
})
