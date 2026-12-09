// CrankHog Wrapped: a rider's year in review, worked out from their own
// History. The page shows the rider's own; the profile card carries the summary
// so friends see it on their profile too.
import { mergeMmp } from '../metrics/mmp'
import { activityGroup, type SportGroup } from '../sport/group'
import { distanceUnit, elevationUnit, formatLongDistance, displayElevation, type UnitSystem } from '../units'

/** A year in review. Every number is the rider's own, from real (not simulated) rides. */
export interface WrappedSummary {
  year: number
  rides: number
  distanceM: number
  climbM: number
  movingS: number
  kj: number
  /** The month (0 = January) with the most distance. */
  topMonth: { month: number; distanceM: number } | null
  longest: { name: string; distanceM: number; movingS: number; at: number } | null
  biggestClimb: { name: string; climbM: number; at: number } | null
  /** The year's best power at 5 s, 1 min, 5 min and 20 min. */
  bestPower: { s: number; w: number }[]
  /** FTP at the start and the end of the year. */
  ftp: { from: number | null; to: number | null }
  /** The longest run of days in a row with a ride. */
  streakDays: number
  /** 0 = Sunday … 6 = Saturday: the day of the week ridden most. */
  favouriteDay: number | null
  /** 0–23, local: the hour rides most often started. */
  favouriteHour: number | null
  journeysFinished: string[]
  /** Awards earned this year (core/awards). */
  awards: number
  /** The coach ridden with, by name. */
  coach: string | null
  /** Runs, swims and other sports, in hours. */
  otherSports: { run: number; swim: number; other: number }
  /** Days with at least one ride. Missing from summaries made before it was added. */
  activeDays?: number
  /** Distance per month, January first (12 entries). Missing from older summaries. */
  monthDistanceM?: number[]
}

/** What Wrapped needs of a ride (a RideSummary will do). */
export interface WrappedRide {
  name: string
  simulated: boolean
  startedAt: number
  movingS: number
  distanceM: number
  elevationGainM: number | null
  kj: number
  mmp: readonly { durationS: number; watts: number }[]
  /** Minutes east of UTC at the ride's start; else the input's offset. */
  utcOffsetMin?: number
}

/** A run, swim or other sport (the renderer's OtherActivity will do). */
export interface WrappedActivity {
  startedAt: number
  movingS: number
  sport: string
  subSport?: string | null
  group?: SportGroup | null
  utcOffsetMin?: number
}

export interface WrappedInput {
  rides: readonly WrappedRide[]
  activities?: readonly WrappedActivity[]
  /** FTP history: when each value took effect. */
  ftp?: readonly { date: number; ftpW: number }[]
  journeys?: readonly { name: string; finishedAt: number | null }[]
  coach?: string | null
  awards?: number
  /** Minutes east of UTC, for anything that doesn't carry its own offset. Defaults to the host's at that moment. */
  utcOffsetMin?: number
}

/** The durations bestPower reports, in seconds. */
export const WRAPPED_POWER_DURATIONS: readonly number[] = [5, 60, 300, 1200]

const DAY = 86_400_000
const MIN = 60_000

export function computeWrapped(input: WrappedInput, year: number): WrappedSummary {
  const offset = (t: number, own?: number) => own ?? input.utcOffsetMin ?? -new Date(t).getTimezoneOffset()
  /** The rider's wall clock at t, read with the getUTC* methods. */
  const local = (t: number, own?: number) => new Date(t + offset(t, own) * MIN)
  const inYear = (t: number, own?: number) => local(t, own).getUTCFullYear() === year

  const rides = input.rides.filter((r) => !r.simulated && inYear(r.startedAt, r.utcOffsetMin)).sort((a, b) => a.startedAt - b.startedAt)

  const months = new Array<number>(12).fill(0)
  const monthTime = new Array<number>(12).fill(0)
  const dayCount = new Array<number>(7).fill(0)
  const dayTime = new Array<number>(7).fill(0)
  const hourCount = new Array<number>(24).fill(0)
  const hourTime = new Array<number>(24).fill(0)
  const days = new Set<number>()
  let distanceM = 0
  let climbM = 0
  let movingS = 0
  let kj = 0
  let longest: WrappedSummary['longest'] = null
  let biggestClimb: WrappedSummary['biggestClimb'] = null
  let curve: { durationS: number; watts: number }[] = []

  for (const r of rides) {
    const at = local(r.startedAt, r.utcOffsetMin)
    const climb = r.elevationGainM ?? 0
    distanceM += r.distanceM
    climbM += climb
    movingS += r.movingS
    kj += r.kj
    months[at.getUTCMonth()]! += r.distanceM
    monthTime[at.getUTCMonth()]! += r.movingS
    dayCount[at.getUTCDay()]! += 1
    dayTime[at.getUTCDay()]! += r.movingS
    hourCount[at.getUTCHours()]! += 1
    hourTime[at.getUTCHours()]! += r.movingS
    days.add(Math.floor((r.startedAt + offset(r.startedAt, r.utcOffsetMin) * MIN) / DAY))
    if (!longest || r.distanceM > longest.distanceM || (r.distanceM === longest.distanceM && r.movingS > longest.movingS)) {
      longest = { name: r.name, distanceM: Math.round(r.distanceM), movingS: Math.round(r.movingS), at: r.startedAt }
    }
    if (climb > 0 && (!biggestClimb || climb > biggestClimb.climbM)) biggestClimb = { name: r.name, climbM: Math.round(climb), at: r.startedAt }
    curve = mergeMmp(curve, r.mmp)
  }

  const bestPower = WRAPPED_POWER_DURATIONS.flatMap((s) => {
    const w = curve.find((p) => p.durationS === s)?.watts ?? 0
    return w > 0 ? [{ s, w: Math.round(w) }] : []
  })

  const topMonthIndex = rides.length > 0 ? mostOf(months, monthTime) : null

  return {
    year,
    rides: rides.length,
    distanceM: Math.round(distanceM),
    climbM: Math.round(climbM),
    movingS: Math.round(movingS),
    kj: Math.round(kj),
    topMonth: topMonthIndex === null ? null : { month: topMonthIndex, distanceM: Math.round(months[topMonthIndex]!) },
    longest,
    biggestClimb,
    bestPower,
    ftp: ftpAcrossYear(input.ftp ?? [], (t) => local(t).getUTCFullYear(), year),
    streakDays: longestRun([...days].sort((a, b) => a - b)),
    favouriteDay: rides.length > 0 ? mostOf(dayCount, dayTime) : null,
    favouriteHour: rides.length > 0 ? mostOf(hourCount, hourTime) : null,
    journeysFinished: (input.journeys ?? [])
      .filter((j): j is { name: string; finishedAt: number } => j.finishedAt !== null && inYear(j.finishedAt))
      .sort((a, b) => a.finishedAt - b.finishedAt)
      .map((j) => j.name),
    awards: Math.max(0, Math.round(input.awards ?? 0)),
    coach: input.coach ?? null,
    otherSports: otherSportHours((input.activities ?? []).filter((a) => inYear(a.startedAt, a.utcOffsetMin))),
    activeDays: days.size,
    monthDistanceM: months.map(Math.round),
  }
}

/** The index with the highest count; ties go to more time, then the earlier index. */
function mostOf(count: readonly number[], time: readonly number[]): number {
  let best = 0
  for (let i = 1; i < count.length; i++) {
    if (count[i]! > count[best]! || (count[i] === count[best] && time[i]! > time[best]!)) best = i
  }
  return best
}

function longestRun(sortedDays: readonly number[]): number {
  let best = 0
  let run = 0
  for (let i = 0; i < sortedDays.length; i++) {
    run = i > 0 && sortedDays[i] === sortedDays[i - 1]! + 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  return best
}

/** The FTP in effect as the year began (else the first one set during it) and the one in effect as it ended. */
function ftpAcrossYear(entries: readonly { date: number; ftpW: number }[], yearOf: (t: number) => number, year: number): WrappedSummary['ftp'] {
  const sorted = [...entries].sort((a, b) => a.date - b.date)
  const before = sorted.filter((f) => yearOf(f.date) < year)
  const during = sorted.filter((f) => yearOf(f.date) === year)
  const from = before.at(-1) ?? during[0] ?? null
  const to = during.at(-1) ?? before.at(-1) ?? null
  return { from: from ? Math.round(from.ftpW) : null, to: to ? Math.round(to.ftpW) : null }
}

function otherSportHours(activities: readonly WrappedActivity[]): WrappedSummary['otherSports'] {
  const s = { run: 0, swim: 0, other: 0 }
  for (const a of activities) {
    const g = activityGroup(a)
    // an outdoor ride synced from intervals.icu isn't another sport
    if (g !== 'ride') s[g] += a.movingS
  }
  const h = (sec: number) => Math.round((sec / 3600) * 10) / 10
  return { run: h(s.run), swim: h(s.swim), other: h(s.other) }
}

/**
 * The year Wrapped is offered for at `now`: from December 1 through January
 * 14, in the rider's local time. In January it's last year's. Otherwise null.
 */
export function wrappedYearAt(now: number, utcOffsetMin: number): number | null {
  const d = new Date(now + utcOffsetMin * MIN)
  if (d.getUTCMonth() === 11) return d.getUTCFullYear()
  if (d.getUTCMonth() === 0 && d.getUTCDate() <= 14) return d.getUTCFullYear() - 1
  return null
}

export const MONTH_NAMES: readonly string[] = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const DAY_NAMES: readonly string[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** 0 → "12 am", 6 → "6 am", 12 → "12 pm", 18 → "6 pm". */
export function hourLabel(h: number): string {
  const n = ((Math.round(h) % 24) + 24) % 24
  return `${n % 12 === 0 ? 12 : n % 12} ${n < 12 ? 'am' : 'pm'}`
}

// The yardsticks. Each is a published figure, so the comparisons stay true.
/** Land's End to John o' Groats by the shortest road route: 874 mi. */
export const LEJOG_M = 1_407_000
/** US Route 66 as built, Chicago to Santa Monica: 2,448 mi. */
export const ROUTE_66_M = 3_940_000
/** Earth's circumference at the equator: 24,901 mi. */
export const EQUATOR_M = 40_075_000
/** Everest above sea level (the 2020 China–Nepal survey): 29,032 ft. */
export const EVEREST_M = 8_849
/** The Eiffel Tower to the tip of its antenna (since 2022): 1,083 ft. */
export const EIFFEL_M = 330
/** A whole margherita pizza, roughly. Toppings vary; so do pizzas. */
export const PIZZA_KCAL = 1_100

/** 48213 → "48,213". */
export function groupThousands(n: number): string {
  const [int, frac] = String(n).split('.')
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return frac ? `${grouped}.${frac}` : grouped
}

/** A share under one, as a whole percentage that never rounds to 0 % or 100 %. */
const pct = (r: number) => `${Math.min(99, Math.max(1, Math.round(r * 100)))} %`
const times = (r: number) => `${r.toFixed(1)} ×`
const refDistance = (m: number, u: UnitSystem) => `${groupThousands(Number(formatLongDistance(m, u, 0)))} ${distanceUnit(u)}`
const refHeight = (m: number, u: UnitSystem) => `${groupThousands(Math.round(displayElevation(m, u)))} ${elevationUnit(u)}`

/** The year's distance against a famous one, or null when there's nothing to compare. */
export function distanceComparison(m: number, u: UnitSystem): string | null {
  if (!(m > 0) || m / LEJOG_M < 0.005) return null
  if (m < LEJOG_M) return `${pct(m / LEJOG_M)} of the way from Land’s End to John o’ Groats (${refDistance(LEJOG_M, u)}).`
  if (m < ROUTE_66_M) return `${times(m / LEJOG_M)} Land’s End to John o’ Groats (${refDistance(LEJOG_M, u)}).`
  if (m < 10_000_000) return `${times(m / ROUTE_66_M)} Route 66, Chicago to Santa Monica (${refDistance(ROUTE_66_M, u)}).`
  if (m < EQUATOR_M) return `${pct(m / EQUATOR_M)} of the way round the equator (${refDistance(EQUATOR_M, u)}).`
  return `${times(m / EQUATOR_M)} round the equator (${refDistance(EQUATOR_M, u)}).`
}

/** The year's climbing in Eiffel Towers or Everests, or null with none. */
export function climbComparison(m: number, u: UnitSystem): string | null {
  if (!(m > 0)) return null
  if (m < EVEREST_M / 10) {
    return m < EIFFEL_M ? `${pct(m / EIFFEL_M)} of the Eiffel Tower (${refHeight(EIFFEL_M, u)}).` : `${times(m / EIFFEL_M)} the Eiffel Tower (${refHeight(EIFFEL_M, u)}).`
  }
  return m < EVEREST_M ? `${pct(m / EVEREST_M)} of Everest from sea level (${refHeight(EVEREST_M, u)}).` : `${times(m / EVEREST_M)} Everest from sea level (${refHeight(EVEREST_M, u)}).`
}

/**
 * The year's work as food. On a bike a kJ of work costs you about a kcal
 * (you're roughly 24 % efficient, and a kcal is 4.18 kJ), so kJ stand in for
 * kcal burned.
 */
export function workComparison(kj: number): string | null {
  if (!(kj > 0)) return null
  const pizzas = kj / PIZZA_KCAL
  const food = pizzas < 1 ? `${pct(pizzas)} of a margherita pizza` : `${pizzas < 10 ? pizzas.toFixed(1) : groupThousands(Math.round(pizzas))} margherita pizzas`
  return `About ${groupThousands(Math.round(kj))} kcal burned, or ${food} at roughly ${groupThousands(PIZZA_KCAL)} kcal each.`
}

/** Moving time in whole days, once there's a day of it. */
export function timeComparison(movingS: number): string | null {
  if (!(movingS >= 86_400)) return null
  return `${(movingS / 86_400).toFixed(1)} days, end to end.`
}

/** A total distance as a big number and its unit: "4,812" km, or "48.3" km under 100. */
export function bigDistance(m: number, u: UnitSystem): { value: string; unit: string } {
  const whole = Number(formatLongDistance(m, u, 0))
  return { value: whole < 100 ? formatLongDistance(m, u, 1) : groupThousands(whole), unit: distanceUnit(u) }
}

/** A total climb as a big number and its unit: "38,210" m. */
export function bigClimb(m: number, u: UnitSystem): { value: string; unit: string } {
  return { value: groupThousands(Math.round(displayElevation(m, u))), unit: elevationUnit(u) }
}

/** Moving time in hours: whole from 10 h, one decimal below. */
export function bigHours(movingS: number): string {
  const h = movingS / 3600
  return h >= 10 ? groupThousands(Math.round(h)) : String(Math.round(h * 10) / 10)
}
