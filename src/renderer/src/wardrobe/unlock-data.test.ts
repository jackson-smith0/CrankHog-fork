import { describe, expect, it } from 'vitest'
import type { RideSummary } from '@core/ride/types'
import { newlyUnlocked } from '@core/wardrobe'
import { freshUnlocks } from './store'
import { unlockInput, unlocksOf, type UnlockData } from './unlock-data'

const ride = (id: string, over: Partial<RideSummary> = {}): RideSummary =>
  ({
    id,
    startedAt: Date.UTC(2026, 0, 5, 9),
    endedAt: Date.UTC(2026, 0, 5, 10),
    movingS: 3600,
    distanceM: 30_000,
    elevationGainM: 300,
    kj: 700,
    tss: 60,
    kind: 'free',
    simulated: false,
    mmp: [],
    ...over,
  }) as RideSummary

const data = (rides: RideSummary[], over: Partial<UnlockData> = {}): UnlockData => ({ rides, ftp: [], weightKg: 75, journeysFinished: 0, secrets: [], ...over })

describe('the wardrobe’s unlock data', () => {
  it('maps rides with their distance, climb and kind, and leaves simulated ones to the rules', () => {
    const input = unlockInput(data([ride('a', { simulated: true }), ride('b', { kind: 'workout' })]))
    expect(input.rides.map((r) => [r.id, r.kind, r.simulated, r.climbM])).toEqual([
      ['a', 'free', true, 300],
      ['b', 'workout', false, 300],
    ])
  })

  it('earns achievement unlocks from the rides', () => {
    const test = ride('t', { kind: 'ftp-test' })
    expect(unlockInput(data([test])).achievements.has('ftp-test')).toBe(true)
    expect(unlocksOf(data([test])).unlocked.has('helmet.leather')).toBe(true)
  })

  it('says what one ride unlocked, by taking it back out', () => {
    const d = data([ride('a'), ride('b'), ride('c')])
    expect(newlyUnlocked(unlocksOf(d, 'c'), unlocksOf(d))).toEqual(['jersey.plain-blue', 'pants.plain-white'])
  })

  it('counts as fresh only earned items the rider has not seen, never the free ones', () => {
    const u = unlocksOf(data([ride('a')]))
    expect(freshUnlocks(u, [])).toEqual(['jersey.plain-red', 'pants.plain-grey'])
    expect(freshUnlocks(u, ['jersey.plain-red'])).toEqual(['pants.plain-grey'])
  })
})
