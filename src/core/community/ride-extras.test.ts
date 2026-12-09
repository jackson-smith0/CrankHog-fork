import { describe, expect, it } from 'vitest'
import { HOG_RACE_START, HOG_WAIT_M, stepHogRace, type HogRaceState } from '../mascot/race'
import { CourseTally, HogTally, compactExtras, type TallyCourse } from './ride-extras'

const COURSE: TallyCourse = {
  id: 'ventoux',
  lengthM: 10_000,
  bridges: [
    { fromM: 1000, toM: 1050 },
    { fromM: 6000, toM: 6200 },
  ],
  climbs: [
    { id: 'c20-50', fromM: 2000, toM: 5000 },
    { id: 's90', fromM: 7000, toM: 9000 },
  ],
}

/** Rides the dot from `from` to `to` at `mps`, one tick a second, through the tally; returns the moving seconds after. */
function ride(t: CourseTally, from: number, to: number, mps: number, startS: number, reversedPastEnd = false): number {
  let s = startS
  let m = from
  const dir = Math.sign(to - from)
  while ((to - m) * dir > 0) {
    m = dir > 0 ? Math.min(to, m + mps) : Math.max(to, m - mps)
    s++
    t.update(m, reversedPastEnd, Math.abs(m - from), s)
  }
  return s
}

describe('CourseTally', () => {
  it('keeps where the ride started and the furthest it reached', () => {
    const t = new CourseTally(COURSE, 3000)
    ride(t, 3000, 4500, 10, 0)
    expect(t.result().journey).toEqual({ courseId: 'ventoux', fromM: 3000, toM: 4500 })
  })

  it('leaves the journey off a ride that hardly moved', () => {
    const t = new CourseTally(COURSE, 3000)
    ride(t, 3000, 3050, 5, 0)
    expect(t.result()).toEqual({})
  })

  it('counts bridges crossed going forward, from before their start', () => {
    const t = new CourseTally(COURSE, 0)
    ride(t, 0, 6100, 8, 0)
    // the second is only half crossed
    expect(t.result().bridges).toBe(1)
    const u = new CourseTally(COURSE, 1020)
    ride(u, 1020, 7000, 8, 0)
    // started on the first: only the second counts
    expect(u.result().bridges).toBe(1)
  })

  it('counts a bridge crossed in a single tick', () => {
    const t = new CourseTally(COURSE, 990)
    t.update(1100, false, 110, 1)
    expect(t.result().bridges).toBe(1)
  })

  it('times a climb from its foot to its top in moving seconds', () => {
    const t = new CourseTally(COURSE, 0)
    // 2 km at 10 m/s, then the climb's 3 km at 5 m/s, then on
    let s = ride(t, 0, 2000, 10, 0)
    s = ride(t, 2000, 5000, 5, s)
    ride(t, 5000, 6500, 10, s)
    expect(t.result().climbs).toEqual([{ courseId: 'ventoux', climbId: 'c20-50', seconds: 600 }])
  })

  it('doesn’t time a climb started part way up, ended before the top, or ridden back below its foot', () => {
    const mid = new CourseTally(COURSE, 3000)
    ride(mid, 3000, 6000, 10, 0)
    expect(mid.result().climbs).toBeUndefined()
    const short = new CourseTally(COURSE, 0)
    ride(short, 0, 4900, 10, 0)
    expect(short.result().climbs).toBeUndefined()
    // up past the foot, then back down past it (riding back the way it came), then up past the top
    const back = new CourseTally(COURSE, 0)
    let s = ride(back, 0, 3000, 10, 0)
    back.update(1900, false, 4100, ++s)
    ride(back, 1900, 5500, 10, s)
    // timed from the second pass of the foot (at 2000 m: 10 s after 1900 m), not the first
    expect(back.result().climbs).toEqual([{ courseId: 'ventoux', climbId: 'c20-50', seconds: 300 }])
  })

  it('rides a turn at the end of the course as reaching it, and doesn’t count bridges ridden back over', () => {
    const t = new CourseTally({ ...COURSE, climbs: [{ id: 'top', fromM: 8000, toM: 10_000 }] }, 7500)
    let s = ride(t, 7500, 9990, 10, 0)
    // the next tick is past the end, riding back
    t.update(9990, true, 2500, ++s)
    ride(t, 9990, 5000, 10, s, true)
    const r = t.result()
    expect(r.journey).toEqual({ courseId: 'ventoux', fromM: 7500, toM: 10_000 })
    expect(r.climbs).toEqual([{ courseId: 'ventoux', climbId: 'top', seconds: 200 }])
    expect(r.bridges).toBeUndefined()
  })

  it('keeps the best of a climb ridden twice', () => {
    const c: TallyCourse = { id: 'loop', lengthM: 3000, bridges: [{ fromM: 500, toM: 600 }], climbs: [{ id: 'hill', fromM: 1000, toM: 2000 }] }
    const t = new CourseTally(c, 0)
    let s = ride(t, 0, 3000, 5, 0) // the hill in 200 s
    t.update(2990, true, 3010, ++s)
    s = ride(t, 2990, 0, 20, s, true)
    t.update(10, false, 6010, ++s)
    ride(t, 10, 2500, 10, s) // the hill in 100 s
    const r = t.result()
    expect(r.climbs).toEqual([{ courseId: 'loop', climbId: 'hill', seconds: 100 }])
    expect(r.bridges).toBe(2)
  })
})

describe('HogTally', () => {
  const ftp = 250
  const steps = (s: HogRaceState, n: number, watts: number) => {
    let x = s
    const out: HogRaceState[] = []
    for (let i = 0; i < n; i++) out.push((x = stepHogRace(x, 0.5, { watts, kmh: null }, ftp)))
    return out
  }

  it('says nothing when the race never moved this ride', () => {
    const leftover = steps(HOG_RACE_START, 10, 200).at(-1)!
    const t = new HogTally(leftover)
    for (let s = 0; s < 60; s++) t.sample(leftover, s)
    expect(t.result()).toBeNull()
  })

  it('records the gap, who leads, the moving seconds it ran, and whether he waited', () => {
    const t = new HogTally(HOG_RACE_START)
    // two samples a second: a rider well under his pace lets him get clear
    const race = steps(HOG_RACE_START, 1200, 120)
    race.forEach((st, i) => t.sample(st, i / 2))
    const r = t.result()!
    expect(r.seconds).toBe(600)
    expect(r.gapM).toBe(race.at(-1)!.gapM)
    expect(r.gapM).toBeGreaterThan(HOG_WAIT_M)
    expect(r.lead).toBe('hog')
    expect(r.waited).toBe(true)
  })

  it('doesn’t call it waiting when you were the one clear', () => {
    const t = new HogTally(HOG_RACE_START)
    steps(HOG_RACE_START, 600, 400).forEach((st, i) => t.sample(st, i / 2))
    const r = t.result()!
    expect(r.lead).toBe('you')
    expect(r.gapM).toBeLessThan(0)
    expect(r.waited).toBe(false)
  })

  it('counts a still race (paused, held) as no time', () => {
    const t = new HogTally(HOG_RACE_START)
    const [a, b] = steps(HOG_RACE_START, 2, 200)
    t.sample(a!, 0)
    for (let s = 1; s < 50; s++) t.sample(a!, s)
    t.sample(b!, 50)
    expect(t.result()!.seconds).toBe(2)
  })
})

describe('compactExtras', () => {
  it('keeps only what has something in it, and nothing at all when empty', () => {
    expect(compactExtras({})).toBeUndefined()
    expect(compactExtras({ bridges: 0, climbs: [] })).toBeUndefined()
    expect(compactExtras({ bridges: 2, climbs: [] })).toEqual({ bridges: 2 })
  })
})
