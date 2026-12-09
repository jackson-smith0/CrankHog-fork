import { describe, expect, it } from 'vitest'
import { ghostDistAt, ghostFromAverage, ghostFromSpeed, ghostGap, ghostRaceable } from './ghost'

describe('ghostFromSpeed', () => {
  it('moves on by each second’s speed', () => {
    expect(ghostFromSpeed([10, 10, 5])).toEqual([
      { tS: 0, distM: 0 },
      { tS: 1, distM: 10 },
      { tS: 2, distM: 20 },
      { tS: 3, distM: 25 },
    ])
  })

  it('holds still through a missing, negative or impossible speed, never going back', () => {
    const g = ghostFromSpeed(Float32Array.from([8, Number.NaN, -3, 400, 8]))
    expect(g.map((s) => s.distM)).toEqual([0, 8, 8, 8, 8, 16])
    for (let i = 1; i < g.length; i++) expect(g[i]!.distM).toBeGreaterThanOrEqual(g[i - 1]!.distM)
  })

  it('makes a ghost that goes nowhere from a chart with no speed in it', () => {
    expect(ghostRaceable(ghostFromSpeed([Number.NaN, Number.NaN]))).toBe(false)
    expect(ghostRaceable(ghostFromSpeed([]))).toBe(false)
    expect(ghostRaceable(ghostFromSpeed([0, 7]))).toBe(true)
  })
})

describe('ghostFromAverage', () => {
  it('rides the whole distance at the average pace', () => {
    const g = ghostFromAverage(36_000, 3600)
    expect(ghostDistAt(g, 1800)).toBeCloseTo(18_000)
    expect(ghostDistAt(g, 5000)).toBe(36_000)
  })

  it('has nothing to race without a distance and a time', () => {
    expect(ghostFromAverage(0, 3600)).toEqual([])
    expect(ghostFromAverage(1000, 0)).toEqual([])
    expect(ghostFromAverage(Number.NaN, 10)).toEqual([])
  })
})

describe('ghostGap', () => {
  const steady = ghostFromSpeed(new Array(600).fill(10)) // 10 m/s for 10 minutes: 6 km

  it('is positive when the ghost is ahead, in metres and in seconds', () => {
    const g = ghostGap(steady, 900, 100) // the ghost is at 1000 m
    expect(g.gapM).toBeCloseTo(100)
    expect(g.gapS).toBeCloseTo(10) // it was at 900 m ten seconds ago
    expect(g.finished).toBe(false)
  })

  it('is negative when you’re ahead', () => {
    const g = ghostGap(steady, 1200, 100)
    expect(g.gapM).toBeCloseTo(-200)
    expect(g.gapS).toBeCloseTo(-20) // it gets to 1200 m in twenty seconds
  })

  it('holds the ghost at its finish once its ride is over', () => {
    const behind = ghostGap(steady, 5000, 700)
    expect(behind.finished).toBe(true)
    expect(behind.gapM).toBeCloseTo(1000)
    expect(behind.gapS).toBeCloseTo(200) // it passed 5000 m at 500 s
    const past = ghostGap(steady, 6500, 700)
    expect(past.gapM).toBeCloseTo(-500)
    expect(past.gapS).toBeNull()
  })

  it('works from the average-pace ghost too', () => {
    const g = ghostGap(ghostFromAverage(30_000, 3000), 9000, 1000)
    expect(g.gapM).toBeCloseTo(1000)
    expect(g.gapS).toBeCloseTo(100)
  })

  it('says nothing much about an empty ghost', () => {
    expect(ghostGap([], 100, 10)).toEqual({ gapM: 0, gapS: null, finished: true })
  })
})
