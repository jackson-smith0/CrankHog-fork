import { describe, expect, it } from 'vitest'
import { bigClimb, bigDistance, bigHours, climbComparison, computeWrapped, distanceComparison, groupThousands, hourLabel, timeComparison, workComparison, wrappedYearAt, type WrappedRide } from './wrapped'

const H = 3_600_000
const DAY = 24 * H

const ride = (startedAt: number, extra: Partial<WrappedRide> = {}): WrappedRide => ({
  name: 'Ride',
  simulated: false,
  startedAt,
  movingS: 3600,
  distanceM: 30_000,
  elevationGainM: 200,
  kj: 700,
  mmp: [],
  ...extra,
})

describe('computeWrapped', () => {
  it('draws the year in the rider’s local time, not UTC', () => {
    const ny = -300 // New York in winter, UTC−5
    const rides = [
      ride(Date.UTC(2026, 0, 1, 3), { name: 'Still 2025 in New York' }), // 31 Dec 2025, 22:00 local
      ride(Date.UTC(2026, 0, 1, 6), { name: 'First of 2026' }), // 1 Jan, 01:00 local
      ride(Date.UTC(2027, 0, 1, 3), { name: 'New Year’s Eve' }), // 31 Dec 2026, 22:00 local
      ride(Date.UTC(2027, 0, 1, 6), { name: 'Already 2027' }),
    ]
    const w = computeWrapped({ rides, utcOffsetMin: ny }, 2026)
    expect(w.rides).toBe(2)
    expect(w.topMonth?.month).toBe(0) // a tie on distance and time goes to the earlier month
    expect(w.favouriteHour).toBe(1) // tie: the earlier hour (1 am beats 10 pm)
    expect(w.monthDistanceM?.[11]).toBe(30_000)

    // the other way round: Sydney is ahead of UTC
    const syd = computeWrapped({ rides: [ride(Date.UTC(2025, 11, 31, 15))], utcOffsetMin: 600 }, 2026)
    expect(syd.rides).toBe(1)
    expect(syd.favouriteHour).toBe(1)
    expect(syd.favouriteDay).toBe(4) // Thursday 1 January 2026
  })

  it('prefers a ride’s own offset to the default', () => {
    const r = ride(Date.UTC(2026, 0, 1, 3), { utcOffsetMin: 60 }) // 04:00 on 1 Jan in Paris
    expect(computeWrapped({ rides: [r], utcOffsetMin: -300 }, 2026).rides).toBe(1)
  })

  it('ignores simulated rides', () => {
    const at = Date.UTC(2026, 5, 1, 12)
    const w = computeWrapped({ rides: [ride(at), ride(at + DAY, { simulated: true, distanceM: 999_000, mmp: [{ durationS: 5, watts: 2000 }] })], utcOffsetMin: 0 }, 2026)
    expect(w.rides).toBe(1)
    expect(w.distanceM).toBe(30_000)
    expect(w.longest?.distanceM).toBe(30_000)
    expect(w.bestPower).toEqual([])
    expect(w.streakDays).toBe(1)
  })

  it('counts a streak across the end of a month', () => {
    const d = (m: number, day: number) => Date.UTC(2026, m, day, 18)
    const rides = [d(0, 29), d(0, 30), d(0, 31), d(1, 1), d(1, 2), d(1, 4), d(1, 5)].map((t) => ride(t))
    rides.push(ride(d(1, 2) + 2 * H)) // two rides on one day count once
    const w = computeWrapped({ rides, utcOffsetMin: 0 }, 2026)
    expect(w.streakDays).toBe(5)
    expect(w.activeDays).toBe(7)
  })

  it('reads a streak by local day', () => {
    // 23:30 and 00:30 UTC on consecutive days are the same evening in New York
    const rides = [ride(Date.UTC(2026, 2, 10, 23, 30)), ride(Date.UTC(2026, 2, 11, 0, 30))]
    expect(computeWrapped({ rides, utcOffsetMin: 0 }, 2026).streakDays).toBe(2)
    expect(computeWrapped({ rides, utcOffsetMin: -300 }, 2026).streakDays).toBe(1)
  })

  it('says an empty year is empty', () => {
    const w = computeWrapped({ rides: [ride(Date.UTC(2025, 6, 1))], utcOffsetMin: 0, coach: 'Professional', awards: 0 }, 2026)
    expect(w).toMatchObject({
      year: 2026,
      rides: 0,
      distanceM: 0,
      climbM: 0,
      movingS: 0,
      kj: 0,
      topMonth: null,
      longest: null,
      biggestClimb: null,
      bestPower: [],
      streakDays: 0,
      favouriteDay: null,
      favouriteHour: null,
      journeysFinished: [],
      awards: 0,
      coach: 'Professional',
      otherSports: { run: 0, swim: 0, other: 0 },
      activeDays: 0,
    })
    expect(w.monthDistanceM).toEqual(new Array(12).fill(0))
  })

  it('adds up the year and picks out its best', () => {
    const t = (m: number, d: number, h = 18) => Date.UTC(2026, m, d, h)
    const rides = [
      ride(t(2, 3), { name: 'Tempo', distanceM: 40_000, elevationGainM: null, kj: 900, mmp: [{ durationS: 5, watts: 900 }, { durationS: 60, watts: 500 }, { durationS: 1200, watts: 280 }] }),
      ride(t(2, 10), { name: 'Alpe', distanceM: 25_000, elevationGainM: 1_100, movingS: 5400, kj: 1200, mmp: [{ durationS: 5, watts: 800 }, { durationS: 300, watts: 320.6 }, { durationS: 1200, watts: 291 }] }),
      ride(t(6, 8, 6), { name: 'Long one', distanceM: 120_000, movingS: 14_400, elevationGainM: 600, kj: 2500 }),
    ]
    const w = computeWrapped({ rides, utcOffsetMin: 0 }, 2026)
    expect(w.rides).toBe(3)
    expect(w.distanceM).toBe(185_000)
    expect(w.climbM).toBe(1_700)
    expect(w.movingS).toBe(3600 + 5400 + 14_400)
    expect(w.kj).toBe(4600)
    expect(w.topMonth).toEqual({ month: 6, distanceM: 120_000 })
    expect(w.longest).toEqual({ name: 'Long one', distanceM: 120_000, movingS: 14_400, at: t(6, 8, 6) })
    expect(w.biggestClimb).toEqual({ name: 'Alpe', climbM: 1_100, at: t(2, 10) })
    expect(w.bestPower).toEqual([
      { s: 5, w: 900 },
      { s: 60, w: 500 },
      { s: 300, w: 321 },
      { s: 1200, w: 291 },
    ])
    expect(w.favouriteDay).toBe(2) // two Tuesdays and a Wednesday
    expect(w.favouriteHour).toBe(18)
  })

  it('reads FTP as the year began and as it ended', () => {
    const rides = [ride(Date.UTC(2026, 4, 1))]
    const f = (y: number, m: number, ftpW: number) => ({ date: Date.UTC(y, m, 15), ftpW })
    expect(computeWrapped({ rides, ftp: [f(2026, 8, 250), f(2025, 10, 230), f(2026, 2, 240), f(2027, 0, 260)], utcOffsetMin: 0 }, 2026).ftp).toEqual({ from: 230, to: 250 })
    // nothing set before the year: from the first one set during it
    expect(computeWrapped({ rides, ftp: [f(2026, 2, 200), f(2026, 10, 215)], utcOffsetMin: 0 }, 2026).ftp).toEqual({ from: 200, to: 215 })
    // set years ago and left alone
    expect(computeWrapped({ rides, ftp: [f(2024, 2, 222)], utcOffsetMin: 0 }, 2026).ftp).toEqual({ from: 222, to: 222 })
    expect(computeWrapped({ rides, ftp: [f(2027, 2, 222)], utcOffsetMin: 0 }, 2026).ftp).toEqual({ from: null, to: null })
  })

  it('lists journeys finished in the year, and other sports in hours', () => {
    const w = computeWrapped(
      {
        rides: [ride(Date.UTC(2026, 4, 1))],
        journeys: [
          { name: 'Tour de France', finishedAt: Date.UTC(2026, 9, 1) },
          { name: 'Unfinished', finishedAt: null },
          { name: 'Last year', finishedAt: Date.UTC(2025, 9, 1) },
          { name: 'Giro', finishedAt: Date.UTC(2026, 4, 1) },
        ],
        activities: [
          { startedAt: Date.UTC(2026, 1, 1), movingS: 5400, sport: 'running', subSport: null },
          { startedAt: Date.UTC(2026, 1, 2), movingS: 1800, sport: 'swimming', subSport: 'lap_swimming' },
          { startedAt: Date.UTC(2026, 1, 3), movingS: 3600, sport: 'Squash', group: 'other' },
          { startedAt: Date.UTC(2026, 1, 4), movingS: 7200, sport: 'cycling', subSport: null }, // an outdoor ride, not another sport
          { startedAt: Date.UTC(2025, 1, 4), movingS: 7200, sport: 'running', subSport: null },
        ],
        awards: 4,
        coach: 'Drill Sergeant',
      },
      2026,
    )
    expect(w.journeysFinished).toEqual(['Giro', 'Tour de France'])
    expect(w.otherSports).toEqual({ run: 1.5, swim: 0.5, other: 1 })
    expect(w.awards).toBe(4)
    expect(w.coach).toBe('Drill Sergeant')
  })
})

describe('wrappedYearAt', () => {
  it('offers it from December 1 to January 14, local time', () => {
    expect(wrappedYearAt(Date.UTC(2026, 10, 30, 12), 0)).toBeNull()
    expect(wrappedYearAt(Date.UTC(2026, 11, 1, 0), 0)).toBe(2026)
    expect(wrappedYearAt(Date.UTC(2026, 11, 31, 23), 0)).toBe(2026)
    expect(wrappedYearAt(Date.UTC(2027, 0, 14, 23), 0)).toBe(2026)
    expect(wrappedYearAt(Date.UTC(2027, 0, 15, 0), 0)).toBeNull()
    // 30 November, 20:00 in New York is already 1 December in UTC
    expect(wrappedYearAt(Date.UTC(2026, 11, 1, 1), -300)).toBeNull()
    // 14 January, 23:00 UTC is the 15th in Sydney
    expect(wrappedYearAt(Date.UTC(2027, 0, 14, 23), 600)).toBeNull()
  })
})

describe('comparisons', () => {
  it('measures distance against famous routes, in the rider’s units', () => {
    expect(distanceComparison(0, 'metric')).toBeNull()
    expect(distanceComparison(500_000, 'metric')).toBe('36 % of the way from Land’s End to John o’ Groats (1,407 km).')
    expect(distanceComparison(500_000, 'imperial')).toBe('36 % of the way from Land’s End to John o’ Groats (874 mi).')
    expect(distanceComparison(3_000_000, 'metric')).toBe('2.1 × Land’s End to John o’ Groats (1,407 km).')
    expect(distanceComparison(8_000_000, 'imperial')).toBe('2.0 × Route 66, Chicago to Santa Monica (2,448 mi).')
    expect(distanceComparison(12_000_000, 'metric')).toBe('30 % of the way round the equator (40,075 km).')
    expect(distanceComparison(50_000_000, 'imperial')).toBe('1.2 × round the equator (24,901 mi).')
    expect(distanceComparison(1_400_000, 'metric')).toBe('99 % of the way from Land’s End to John o’ Groats (1,407 km).')
  })

  it('measures climbing in Eiffel Towers and Everests', () => {
    expect(climbComparison(0, 'metric')).toBeNull()
    expect(climbComparison(200, 'metric')).toBe('61 % of the Eiffel Tower (330 m).')
    expect(climbComparison(700, 'imperial')).toBe('2.1 × the Eiffel Tower (1,083 ft).')
    expect(climbComparison(4_000, 'metric')).toBe('45 % of Everest from sea level (8,849 m).')
    expect(climbComparison(38_000, 'imperial')).toBe('4.3 × Everest from sea level (29,032 ft).')
  })

  it('turns work into pizza, and time into days', () => {
    expect(workComparison(0)).toBeNull()
    expect(workComparison(550)).toBe('About 550 kcal burned, or 50 % of a margherita pizza at roughly 1,100 kcal each.')
    expect(workComparison(4_400)).toBe('About 4,400 kcal burned, or 4.0 margherita pizzas at roughly 1,100 kcal each.')
    expect(workComparison(48_213)).toBe('About 48,213 kcal burned, or 44 margherita pizzas at roughly 1,100 kcal each.')
    expect(timeComparison(80_000)).toBeNull()
    expect(timeComparison(182 * 3600)).toBe('7.6 days, end to end.')
  })

  it('formats hours and thousands', () => {
    expect([0, 6, 12, 18, 23].map(hourLabel)).toEqual(['12 am', '6 am', '12 pm', '6 pm', '11 pm'])
    expect(groupThousands(1234567)).toBe('1,234,567')
    expect(groupThousands(999)).toBe('999')
    expect(groupThousands(1234.5)).toBe('1,234.5')
  })
})

describe('big numbers', () => {
  it('shows totals in the rider’s units', () => {
    expect(bigDistance(4_812_300, 'metric')).toEqual({ value: '4,812', unit: 'km' })
    expect(bigDistance(48_260, 'metric')).toEqual({ value: '48.3', unit: 'km' })
    expect(bigDistance(160_934.4, 'imperial')).toEqual({ value: '100', unit: 'mi' })
    expect(bigClimb(38_210, 'metric')).toEqual({ value: '38,210', unit: 'm' })
    expect(bigClimb(1000, 'imperial')).toEqual({ value: '3,281', unit: 'ft' })
    expect(bigHours(182.4 * 3600)).toBe('182')
    expect(bigHours(5400)).toBe('1.5')
    expect(bigHours(0)).toBe('0')
  })
})
