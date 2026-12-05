import { describe, expect, it } from 'vitest'
import { foldPosition } from '../journeys/layer'
import { sampleAt } from '../routes/lookup'
import type { ProfilePoint } from '../routes/model'
import { createWorld } from './biomes'
import { STAND_ON_PCT } from './sprites'
import { journeyRise, ProfileClimb, routeRise, steadyRise, type Rise } from './relief'
import { FLAT_ROAD, hillsRoad, RELIEF_MAX, reliefRoad, ROAD_HEIGHT_MAX, shapeSlope } from './road'

/** A profile every 10 m whose grade is `grade(d)`, with elevations that roughly follow it (as a real one's do). */
function profile(lengthM: number, grade: (d: number) => number): ProfilePoint[] {
  const out: ProfilePoint[] = []
  let ele = 100
  for (let d = 0; d <= lengthM; d += 10) {
    if (d > 0) ele += ((grade(d - 10) + grade(d)) / 2) * 0.1
    out.push({ distM: d, ele, gradePct: grade(d), lat: 0, lon: 0 })
  }
  return out
}

/** Rolling terrain: climbs, descents and every grade between, up to 12 %, crossing zero again and again. */
const rolling = profile(6000, (d) => Math.round((9 * Math.sin(d / 410) + 4 * Math.sin(d / 97 + 1)) * 10) / 10)

/** On screen: from the rider, art px 0 (30 m behind) to 960 (70 m ahead). */
const SCREEN_M = Array.from({ length: 200 }, (_, i) => -30 + i * 0.5)

describe('the real road', () => {
  it('climbs by the profile’s own grade, level beyond its ends', () => {
    const steady = new ProfileClimb(profile(1000, () => 5))
    expect(steady.at(0)).toBe(0)
    expect(steady.at(400)).toBeCloseTo(20, 9)
    expect(steady.at(1000)).toBeCloseTo(50, 9)
    expect(steady.at(-50)).toBe(0)
    expect(steady.at(1500)).toBeCloseTo(50, 9)
    // a grade that changes along a stretch is integrated exactly: 0 % to 10 % over 10 m climbs 0.5 m
    const ramp = new ProfileClimb([
      { distM: 0, ele: 0, gradePct: 0, lat: 0, lon: 0 },
      { distM: 10, ele: 0.5, gradePct: 10, lat: 0, lon: 0 },
    ])
    expect(ramp.at(10)).toBeCloseTo(0.5, 9)
    expect(ramp.at(5)).toBeCloseTo(0.125, 9)
  })

  it('never draws a climb where the grade box says descent, or a descent on a climb, and stays in the scene', () => {
    const climb = new ProfileClimb(rolling)
    let checked = 0
    for (let camera = 0; camera <= 5900; camera += 37) {
      const road = reliefRoad(routeRise(climb, { atM: camera, lapM: 6000, totalM: 6000 }), camera)
      for (const d of SCREEN_M) {
        const m = camera + d
        const h = road.height(m)
        expect(Math.abs(h)).toBeLessThanOrEqual(RELIEF_MAX)
        const grade = sampleAt(rolling, m).gradePct
        // the box rounds to a tenth: away from a change of sign, the drawn slope goes the same way as the grade
        if (Math.abs(grade) < 0.5 || m < 1 || m > 5999) continue
        expect(Math.sign(shapeSlope(road, m))).toBe(Math.sign(grade))
        expect(Math.sign(road.poseGradePct(m))).toBe(Math.sign(grade))
        checked++
      }
    }
    expect(checked).toBeGreaterThan(20_000)
    // inside the band the layout keeps clear of the metric boxes
    expect(RELIEF_MAX).toBeLessThan(ROAD_HEIGHT_MAX)
  })

  it('draws a real climb as a climb right across the screen, and the riders stand on a steep one', () => {
    const up = reliefRoad(steadyRise(6), 500)
    const down = reliefRoad(steadyRise(-6), 500)
    for (const d of SCREEN_M) {
      expect(shapeSlope(up, 500 + d)).toBeGreaterThan(0)
      expect(shapeSlope(down, 500 + d)).toBeLessThan(0)
    }
    // the rider's own wheel is on the base line, and the road there is as steep as it reads
    expect(up.height(500)).toBe(0)
    expect(up.poseGradePct(500)).toBeCloseTo(6, 6)
    expect(up.poseGradePct(500)).toBeGreaterThan(STAND_ON_PCT)
    expect(down.poseGradePct(500)).toBeLessThan(0)
    // even a wall stays inside the scene
    const wall = reliefRoad(steadyRise(25), 0)
    expect(wall.height(70)).toBeLessThan(RELIEF_MAX)
    expect(wall.height(-30)).toBeGreaterThan(-RELIEF_MAX)
  })

  it('draws a 0 % ride flat, with no bridges on any real road', () => {
    const flat = reliefRoad(steadyRise(0), 1234)
    const real = reliefRoad(routeRise(new ProfileClimb(rolling), { atM: 0, lapM: 6000, totalM: 6000 }), 0)
    for (let m = 0; m < 20_000; m += 13) {
      expect(Math.abs(flat.height(m))).toBe(0)
      expect(real.bridge(m)).toBe(0)
      expect(FLAT_ROAD.height(m)).toBe(0)
    }
    // the seed's hills (a ride with no grade) still have their bridges
    const hills = hillsRoad(createWorld(7))
    expect(Array.from({ length: 4000 }, (_, i) => hills.bridge(i * 10)).some((f) => f >= 1)).toBe(true)
  })

  it('rides a route lap after lap, climbing on from where the last lap finished, and level past the finish', () => {
    // a 1 km lap at 5 %: the trainer climbs it again from the bottom on every lap, though the map jumps back
    const climb = new ProfileClimb(profile(1000, () => 5))
    const rise: Rise = routeRise(climb, { atM: 980, lapM: 1000, totalM: 2000 })
    expect(rise(0)).toBe(0)
    expect(rise(40)).toBeCloseTo(2, 6)
    const nearFinish = routeRise(climb, { atM: 1980, lapM: 1000, totalM: 2000 })
    expect(nearFinish(20)).toBeCloseTo(1, 6)
    expect(nearFinish(70)).toBeCloseTo(1, 6)
    // and before the start
    const start = routeRise(climb, { atM: 10, lapM: 1000, totalM: 2000 })
    expect(start(-30)).toBeCloseTo(-0.5, 6)
  })

  it('rides a journey on to its end and back the way it came, as the ride does', () => {
    // 2 km up at 4 %, then the rider turns round and the same road goes down
    const course = profile(2000, () => 4)
    const climb = new ProfileClimb(course)
    const rise = journeyRise(climb, { travelM: 1980, lengthM: 2000 })
    expect(rise(20)).toBeCloseTo(0.8, 6)
    expect(rise(60)).toBeCloseTo(-0.8, 6)
    // the grade the journey reports past its end (the course's, turned round) is the way the drawn road goes
    const road = reliefRoad(rise, 1980)
    for (const d of [5, 15, 30, 50, 69]) {
      const { positionM, reversed } = foldPosition(1980 + d, 2000)
      const reported = sampleAt(course, positionM).gradePct * (reversed ? -1 : 1)
      if (Math.abs(1980 + d - 2000) > 1) expect(Math.sign(shapeSlope(road, 1980 + d))).toBe(Math.sign(reported))
    }
  })
})
