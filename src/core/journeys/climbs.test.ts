import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildRoute } from '../routes/route'
import type { RoutePoint } from '../routes/model'
import { climbsOf, type Climb } from './climbs'
import { courseFromData, type JourneyCourse, type JourneyData, type Milestone } from './course'

/** A straight road north from 45°N with elevation from `ele(m)`, a point every 25 m. */
function course(lengthM: number, ele: (m: number) => number, milestones: Milestone[] = [], name = 'Test road'): JourneyCourse {
  const pts: RoutePoint[] = []
  for (let m = 0; m <= lengthM; m += 25) pts.push({ lat: 45 + m / 111_195, lon: 7, ele: ele(m), distM: m })
  const route = buildRoute(pts, { id: 'journey:test', name, source: 'journey' })
  return { id: 'test', name, kind: 'drop', start: 'A', end: 'B', route, lengthM: pts.at(-1)!.distM, milestones, bridges: [] }
}

/** Flat, then a steady ramp of `grade` from `fromM` to `toM`, then flat at the top. */
const ramp = (fromM: number, toM: number, grade: number, base = 500) => (m: number) => base + grade * Math.min(Math.max(m - fromM, 0), toM - fromM)

const noOverlap = (cs: Climb[]) => {
  for (let i = 1; i < cs.length; i++) expect(cs[i]!.fromM).toBeGreaterThanOrEqual(cs[i - 1]!.toM)
}

describe('climbsOf', () => {
  it('finds a steady climb in the road and names it after the course', () => {
    const cs = climbsOf(course(20_000, ramp(5000, 10_000, 0.06)))
    expect(cs).toHaveLength(1)
    const c = cs[0]!
    expect(c.name).toBe('Test road climb 1')
    expect(Math.abs(c.fromM - 5000)).toBeLessThanOrEqual(300)
    expect(Math.abs(c.toM - 10_000)).toBeLessThanOrEqual(300)
    expect(c.gainM).toBeGreaterThan(270)
    expect(c.gainM).toBeLessThanOrEqual(300)
    expect(c.avgGradePct).toBeGreaterThan(5)
    expect(c.avgGradePct).toBeLessThan(6.5)
    expect(c.id).toBe(`c${Math.round(c.fromM / 100)}-${Math.round(c.toM / 100)}`)
  })

  it('makes a summit milestone a named climb from the lowest point in the 30 km before it', () => {
    // down into a valley at 12 km, then 15 km up at 5 % to the pass at 27 km
    const ele = (m: number) => (m < 12_000 ? 900 - m * 0.03 : m < 27_000 ? 540 + (m - 12_000) * 0.05 : 1290 - (m - 27_000) * 0.05)
    const cs = climbsOf(course(40_000, ele, [{ atM: 27_000, name: 'Col de Test', kind: 'summit' }]))
    const pass = cs.find((c) => c.name === 'Col de Test')!
    expect(pass).toBeDefined()
    expect(pass.id).toBe('s270')
    expect(pass.toM).toBe(27_000)
    expect(Math.abs(pass.fromM - 12_000)).toBeLessThanOrEqual(200)
    expect(pass.gainM).toBeGreaterThan(700)
    expect(pass.avgGradePct).toBeGreaterThan(4.5)
    // the road's own rise to the pass isn't counted twice
    expect(cs.filter((c) => c.fromM < pass.toM && pass.fromM < c.toM)).toHaveLength(1)
  })

  it('starts a summit climb no earlier than the summit before it', () => {
    // two passes 10 km apart with a short drop between: the second starts after the first's top
    const ele = (m: number) => (m < 10_000 ? 500 + m * 0.06 : m < 12_000 ? 1100 - (m - 10_000) * 0.05 : 1000 + (m - 12_000) * 0.06)
    const ms: Milestone[] = [
      { atM: 10_000, name: 'First pass', kind: 'summit' },
      { atM: 20_000, name: 'Second pass', kind: 'summit' },
    ]
    const cs = climbsOf(course(25_000, ele, ms))
    const second = cs.find((c) => c.name === 'Second pass')!
    expect(second.fromM).toBeGreaterThanOrEqual(10_000)
    expect(Math.abs(second.fromM - 12_000)).toBeLessThanOrEqual(200)
    noOverlap(cs)
  })

  it('finds no climbs on a rolling road, however long', () => {
    // 40 m up and down every 2 km, with a few metres of noise
    const ele = (m: number) => 300 + 40 * Math.sin((m / 2000) * Math.PI * 2) + 3 * Math.sin(m * 0.37)
    expect(climbsOf(course(60_000, ele))).toEqual([])
    // and none on a road that rises too gently
    expect(climbsOf(course(30_000, ramp(0, 30_000, 0.02)))).toEqual([])
    // or too little
    expect(climbsOf(course(10_000, ramp(2000, 3200, 0.07)))).toEqual([])
  })

  it('doesn’t split a climb at a short dip, or invent one from noise', () => {
    // 4 km at 6 %, a 15 m dip over 500 m, 4 km more at 6 %
    const ele = (m: number) => {
      if (m < 2000) return 400
      if (m < 6000) return 400 + (m - 2000) * 0.06
      if (m < 6500) return 640 - (m - 6000) * 0.03
      if (m < 10_500) return 625 + (m - 6500) * 0.06
      return 865
    }
    const noisy = (m: number) => ele(m) + 4 * Math.sin(m * 1.3) + 2 * Math.sin(m * 0.21)
    for (const e of [ele, noisy]) {
      const cs = climbsOf(course(14_000, e))
      expect(cs).toHaveLength(1)
      expect(cs[0]!.gainM).toBeGreaterThan(420)
    }
  })

  it('names a climb after the place just past its top', () => {
    const c = course(20_000, ramp(5000, 10_000, 0.06), [
      { atM: 10_000, name: 'Halfway', kind: 'halfway' },
      { atM: 12_500, name: 'Topville', kind: 'place' },
      { atM: 19_000, name: 'Farville', kind: 'place' },
    ])
    expect(climbsOf(c).map((x) => x.name)).toEqual(['Climb to Topville'])
    // too far past the top to be its place
    const far = course(20_000, ramp(5000, 10_000, 0.06), [{ atM: 16_000, name: 'Farville', kind: 'place' }])
    expect(climbsOf(far).map((x) => x.name)).toEqual(['Test road climb 1'])
  })

  it('numbers unnamed climbs in order and keeps them apart', () => {
    const ele = (m: number) => {
      const up = (a: number, b: number) => Math.min(Math.max(m - a, 0), b - a) * 0.05
      const down = (a: number, b: number) => Math.min(Math.max(m - a, 0), b - a) * 0.05
      return 200 + up(2000, 6000) - down(6000, 9000) + up(12_000, 16_000) - down(16_000, 19_000)
    }
    const cs = climbsOf(course(25_000, ele))
    expect(cs.map((c) => c.name)).toEqual(['Test road climb 1', 'Test road climb 2'])
    noOverlap(cs)
  })

  it('gives the same climbs and ids for the same course, every time', () => {
    const make = () => course(40_000, (m) => 300 + 0.05 * Math.max(0, Math.min(m, 9000) - 2000) + 0.04 * Math.max(0, Math.min(m, 30_000) - 22_000), [{ atM: 9000, name: 'Peak', kind: 'summit' }])
    const a = climbsOf(make())
    const b = climbsOf(make())
    expect(a.length).toBeGreaterThan(1)
    expect(b).toEqual(a)
    expect(new Set(a.map((c) => c.id)).size).toBe(a.length)
    for (let i = 1; i < a.length; i++) expect(a[i]!.fromM).toBeGreaterThanOrEqual(a[i - 1]!.fromM)
  })

  it('splits two climbs at a long flat between them, and ignores a wall no road has', () => {
    const twoUp = (m: number) => 100 + 0.05 * (Math.min(Math.max(m - 1000, 0), 4000) + Math.min(Math.max(m - 9000, 0), 4000))
    expect(climbsOf(course(15_000, twoUp)).map((c) => c.name)).toEqual(['Test road climb 1', 'Test road climb 2'])
    // 400 m in 1.5 km is the elevation data's hillside, not a road
    expect(climbsOf(course(10_000, ramp(4000, 5500, 0.27)))).toEqual([])
  })

  it('has nothing to say about a road too short to climb', () => {
    expect(climbsOf(course(40, () => 100))).toEqual([])
  })
})

describe('climbsOf on the shipped journeys', () => {
  const load = (id: string): JourneyCourse => courseFromData(JSON.parse(readFileSync(new URL(`../../renderer/src/journeys/data/${id}.json`, import.meta.url), 'utf8')) as JourneyData)

  it('finds the Stelvio from Prato to the pass', () => {
    const stelvio = load('stelvio')
    const cs = climbsOf(stelvio)
    const pass = cs.find((c) => c.name === 'Passo dello Stelvio')!
    expect(pass).toBeDefined()
    expect(pass.gainM).toBeGreaterThan(1000)
    expect(pass.avgGradePct).toBeGreaterThan(5)
    expect(pass.avgGradePct).toBeLessThan(10)
    expect(climbsOf(load('stelvio'))).toEqual(cs)
    noOverlap(cs)
  })

  it('keeps every climb sane on every drop', () => {
    const index = JSON.parse(readFileSync(new URL('../../renderer/src/journeys/data/index.json', import.meta.url), 'utf8')) as { id: string; kind: string }[]
    for (const { id } of index.filter((j) => j.kind === 'drop')) {
      const c = load(id)
      const cs = climbsOf(c)
      noOverlap(cs)
      for (const x of cs) {
        expect(x.toM, id).toBeLessThanOrEqual(c.lengthM)
        expect(x.fromM, id).toBeGreaterThanOrEqual(0)
        expect(x.gainM, `${id} ${x.name}`).toBeGreaterThan(0)
      }
    }
  })
})
