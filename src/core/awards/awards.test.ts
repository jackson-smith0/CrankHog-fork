import { describe, expect, it } from 'vitest'
import { AWARDS, MEDAL_MOTIFS, awardDef, awardTitle, challengeAwardId, journeyAwardId, medalTier } from './catalog'
import { earnedAwards, evaluateAwards, newlySeen, type AwardInput, type AwardRide } from './evaluate'

const DAY = 86_400_000
// Mon 7 Dec 2026, 10:00 UTC
const MON = Date.UTC(2026, 11, 7, 10)

let n = 0
const ride = (startedAt: number, extra: Partial<AwardRide> = {}): AwardRide => ({
  id: `r${n++}`,
  startedAt,
  endedAt: startedAt + 3600_000,
  movingS: 3600,
  distanceM: 30_000,
  climbM: 300,
  kj: 700,
  tss: 60,
  kind: 'free',
  mmp: [],
  vi: 1.05,
  decouplingPct: null,
  avgCadence: 88,
  ...extra,
})

const input = (rides: AwardRide[], extra: Partial<AwardInput> = {}): AwardInput => ({ now: MON + 30 * DAY, rides, ftp: [], weightKg: 75, offsetMin: 0, ...extra })
const find = (s: ReturnType<typeof evaluateAwards>, id: string) => s.find((x) => x.def.id === id)!

describe('the catalogue', () => {
  it('has unique ids, known motifs, and rising tiers', () => {
    const ids = AWARDS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const a of AWARDS) {
      expect(MEDAL_MOTIFS).toContain(a.motif)
      if (a.tiers) {
        expect(a.tiers.length).toBeGreaterThan(1)
        expect(a.tiers.length).toBeLessThanOrEqual(4)
        expect([...a.tiers].sort((x, y) => x - y)).toEqual([...a.tiers])
        expect(a.unit).toBeDefined()
      }
      if (a.secret) expect(a.hint).toBeTruthy()
    }
  })

  it('resolves made-up ids, and nothing for ids it doesn’t know', () => {
    expect(awardDef(journeyAwardId('golden-gate'), 'Golden Gate')?.title).toBe('Golden Gate')
    expect(awardDef(challengeAwardId('2026-12', 'climb'))?.title).toBe('Everest, Dec 2026')
    expect(awardDef('challenge:2026-13:climb')).toBeNull()
    expect(awardDef('from-a-newer-app')).toBeNull()
  })

  it('names steps that have names, and draws single awards in gold', () => {
    const climbing = awardDef('climbing')!
    expect(awardTitle(climbing, 2)).toBe('Everest')
    expect(awardTitle(climbing, 1)).toBe('Climber')
    expect(medalTier(awardDef('brick')!, 1)).toBe(3)
    expect(medalTier(climbing, 4)).toBe(4)
  })
})

describe('evaluateAwards', () => {
  it('earns nothing with no rides, and shows the way to the first step', () => {
    const s = evaluateAwards(input([]))
    expect(earnedAwards(s)).toEqual([])
    expect(find(s, 'distance').progress).toEqual({ value: 0, target: 100_000 })
  })

  it('dates each tier of a running total by the ride that crossed it', () => {
    const rides = Array.from({ length: 40 }, (_, i) => ride(MON + i * DAY, { distanceM: 30_000 }))
    const s = find(evaluateAwards(input(rides)), 'distance')
    expect(s.tier).toBe(2) // 1,200 km
    expect(s.steps[0]).toBe(rides[3]!.startedAt) // 120 km on the fourth ride
    expect(s.steps[1]).toBe(rides[33]!.startedAt) // 1,020 km on the 34th
    expect(s.progress).toEqual({ value: 1_200_000, target: 10_000_000 })
  })

  it('counts weeks and Mondays in a row in the rider’s own time', () => {
    const mondays = Array.from({ length: 5 }, (_, i) => ride(MON + i * 7 * DAY))
    const s = evaluateAwards(input(mondays))
    expect(find(s, 'mondays').tier).toBe(1) // four or more
    expect(find(s, 'week-streak').tier).toBe(1)
    // 23:30 UTC on a Sunday is already Monday in Berlin (+60)
    const late = Array.from({ length: 4 }, (_, i) => ride(MON - 10.5 * 3600_000 + i * 7 * DAY, { utcOffsetMin: 60 }))
    expect(find(evaluateAwards(input(late)), 'mondays').tier).toBe(1)
    expect(find(evaluateAwards(input(late.map((r) => ({ ...r, utcOffsetMin: 0 })))), 'mondays').tier).toBe(0)
  })

  it('breaks a streak on a missed week', () => {
    const rides = [0, 1, 2, 4, 5, 6].map((w) => ride(MON + w * 7 * DAY))
    expect(find(evaluateAwards(input(rides)), 'week-streak').progress).toEqual({ value: 3, target: 4 })
  })

  it('awards a journey once, by its first finish, and leaves imported routes out', () => {
    const s = evaluateAwards(
      input([ride(MON)], {
        journeys: [
          { courseId: 'golden-gate', name: 'Golden Gate', kind: 'drop', finishedAt: MON + 2 * DAY, stamps: [{ key: 'a', at: MON + DAY, summit: false }] },
          { courseId: 'golden-gate', name: 'Golden Gate', kind: 'drop', finishedAt: MON + 9 * DAY, stamps: [{ key: 'a', at: MON + 8 * DAY, summit: false }] },
          { courseId: 'route:abc', name: 'Home loop', kind: 'route', finishedAt: MON, stamps: [{ key: 'x', at: MON, summit: true }] },
        ],
      }),
    )
    const earned = earnedAwards(s)
    expect(earned.find((e) => e.id === 'journey:golden-gate')).toEqual({ id: 'journey:golden-gate', tier: 1, at: MON + 2 * DAY, label: 'Golden Gate' })
    expect(earned.some((e) => e.id.includes('route:'))).toBe(false)
    expect(find(s, 'stamps').progress).toEqual({ value: 1, target: 10 })
    expect(find(s, 'summits').tier).toBe(0)
  })

  it('counts Sir Loin only on rides of 20 minutes or more, and finds the secrets', () => {
    const s = evaluateAwards(
      input([
        ride(MON, { extras: { hog: { gapM: -40, lead: 'you', waited: false, seconds: 600 } } }),
        ride(MON + DAY, { extras: { hog: { gapM: -40, lead: 'you', waited: true, seconds: 1800 } } }),
        ride(MON + 2 * DAY, { extras: { hog: { gapM: 3, lead: 'hog', waited: false, seconds: 1800 } } }),
      ]),
    )
    expect(find(s, 'sir-loin').tier).toBe(1)
    expect(find(s, 'sir-loin').at).toBe(MON + DAY)
    expect(find(s, 'lunch-break').at).toBe(MON + DAY)
    expect(find(s, 'dead-heat').at).toBe(MON + 2 * DAY)
  })

  it('gives a month’s challenge medals and the triple crown', () => {
    const rides = Array.from({ length: 20 }, (_, i) => ride(Date.UTC(2026, 10, 1 + i, 9), { distanceM: 26_000, movingS: 3700, climbM: 450 }))
    const earned = earnedAwards(evaluateAwards(input(rides)))
    expect(earned.map((e) => e.id)).toEqual(expect.arrayContaining(['challenge:2026-11:distance', 'challenge:2026-11:time', 'challenge:2026-11:climb', 'triple-crown']))
  })

  it('dates social steps by when they were first seen, and says which are new', () => {
    const social = { kudosGiven: 120, kudosReceived: 0, recruits: 1, duelsWon: 0, hillsHeld: 0 }
    const s = evaluateAwards(input([], { social, seen: { 'kudos-cannon#1': MON } }))
    const k = find(s, 'kudos-cannon')
    expect(k.tier).toBe(2)
    expect(k.steps).toEqual([MON, MON + 30 * DAY, null, null])
    expect(newlySeen(s, { 'kudos-cannon#1': MON }, 5)).toEqual({ 'kudos-cannon#2': 5, 'recruiter#1': 5 })
  })

  it('finds odd-hour rides and a ride through midnight', () => {
    const xmas = Date.UTC(2026, 11, 25, 23, 30)
    const s = evaluateAwards(input([ride(xmas, { endedAt: xmas + 3600_000 })]))
    expect(find(s, 'christmas').tier).toBe(1)
    expect(find(s, 'night-owl').tier).toBe(1)
    expect(find(s, 'midnight').tier).toBe(1)
    expect(find(s, 'early-bird').tier).toBe(0)
  })

  it('measures FTP gain from the first FTP, and W/kg by the weight then', () => {
    const s = evaluateAwards(
      input([], {
        ftp: [
          { date: MON, ftpW: 200, weightKg: 80 },
          { date: MON + 10 * DAY, ftpW: 225, weightKg: 75 },
        ],
      }),
    )
    expect(find(s, 'ftp-gain').tier).toBe(2) // +12.5 %
    expect(find(s, 'ftp-up').at).toBe(MON + 10 * DAY)
    expect(find(s, 'wkg').tier).toBe(1) // 3.0
  })

  it('keeps a plan: nine in ten of eight or more in four weeks, and a whole plan', () => {
    const planned = Array.from({ length: 10 }, (_, i) => ({ at: MON + i * 2 * DAY, done: i !== 3, planId: 'p' }))
    const s = evaluateAwards(input([], { planned, now: MON + 40 * DAY }))
    expect(find(s, 'plan-keeper').tier).toBe(1)
    expect(find(s, 'calendar-slayer').at).toBe(MON + 18 * DAY)
    const unfinished = evaluateAwards(input([], { planned, now: MON + 10 * DAY }))
    expect(find(unfinished, 'calendar-slayer').tier).toBe(0)
  })

  it('makes a brick of a ride and a run on one day, and a tri week', () => {
    const s = evaluateAwards(
      input([ride(MON)], {
        activities: [
          { startedAt: MON + 3 * 3600_000, group: 'run', distanceM: 5000, movingS: 1500 },
          { startedAt: MON + 2 * DAY, group: 'swim', distanceM: 1500, movingS: 1800 },
        ],
      }),
    )
    expect(find(s, 'brick').at).toBe(MON + 3 * 3600_000)
    expect(find(s, 'tri-week').at).toBe(MON + 2 * DAY)
  })

  describe('across a change of the clocks', () => {
    // New York: UTC−4 in summer (EDT), UTC−5 in winter (EST); the trophy case is worked out in December
    const EST = -300
    const EDT = -240

    it('reads each ride at its own offset, not today’s', () => {
      // 06:15 EDT on Wed 15 July 2026 is 10:15 UTC; at today's EST offset it would look like 05:15
      const july = Date.UTC(2026, 6, 15, 10, 15)
      const s = evaluateAwards(input([ride(july, { utcOffsetMin: EDT })], { offsetMin: EST }))
      expect(find(s, 'early-bird').tier).toBe(0)
      // without its own offset the ride is read at the input's, which is the old mistake
      expect(find(evaluateAwards(input([ride(july)], { offsetMin: EST })), 'early-bird').tier).toBe(1)
      // 05:30 EDT is an early start whatever today's offset says
      const early = Date.UTC(2026, 6, 16, 9, 30)
      expect(find(evaluateAwards(input([ride(early, { utcOffsetMin: EDT })], { offsetMin: EST })), 'early-bird').tier).toBe(1)
    })

    it('puts a summer run on its own day for a brick, and in its own week for a tri week', () => {
      // a ride at 19:00 EDT on Sun 12 July (23:00 UTC), a run at 23:30 EDT the same Sunday (03:30 UTC Monday),
      // and a swim on Thursday 9 July: all one local week, the run and ride one local day
      const ride1 = Date.UTC(2026, 6, 12, 23)
      const run = Date.UTC(2026, 6, 13, 3, 30)
      const swim = Date.UTC(2026, 6, 9, 16)
      const activities = [
        { startedAt: run, group: 'run' as const, distanceM: 5000, movingS: 1500, utcOffsetMin: EDT },
        { startedAt: swim, group: 'swim' as const, distanceM: 1500, movingS: 1800, utcOffsetMin: EDT },
      ]
      const s = evaluateAwards(input([ride(ride1, { utcOffsetMin: EDT })], { offsetMin: EST, activities }))
      expect(find(s, 'brick').at).toBe(run)
      expect(find(s, 'tri-week').at).toBe(run)
      // read at winter's offset the run would fall on Sunday 22:30 too, but a run at 00:30 EDT Monday is another day and week
      const monday = Date.UTC(2026, 6, 13, 4, 30)
      const apart = evaluateAwards(input([ride(ride1, { utcOffsetMin: EDT })], { offsetMin: EST, activities: [{ ...activities[0]!, startedAt: monday }, activities[1]!] }))
      expect(find(apart, 'brick').tier).toBe(0)
      expect(find(apart, 'tri-week').tier).toBe(0)
      // the same run read at winter's offset (no offset of its own) lands back on Sunday: the old mistake
      const old = evaluateAwards(input([ride(ride1, { utcOffsetMin: EDT })], { offsetMin: EST, activities: [{ startedAt: monday, group: 'run', distanceM: 5000, movingS: 1500 }, activities[1]!] }))
      expect(find(old, 'brick').tier).toBe(1)
    })
  })
})
