import { challengesFor } from '../community/boards'
import { CATALOG, itemById } from './catalog'
import { type SLOTS } from './look'
import { DEFAULT_OUTFIT, type Outfit } from './outfit'
import type { Unlock } from './unlock'

// What a rider has earned, worked out from their rides every time (nothing is
// stored but the secrets they've found). Simulated rides never count. Times
// are the rider's own: a day or a month is the local one where the ride began.

export interface UnlockRide {
  id: string
  startedAt: number
  movingS: number
  distanceM: number
  climbM: number | null
  kind: string
  simulated: boolean
  /** Minutes east of UTC where the ride began. */
  utcOffsetMin: number
}

export interface UnlockInput {
  rides: readonly UnlockRide[]
  /** Ids of the achievements earned (core/metrics/achievements). */
  achievements: ReadonlySet<string>
  /** Journeys ridden to the end. */
  journeysFinished: number
  /** Secrets found, like 'spqr'. */
  secrets: readonly string[]
}

export interface Progress {
  value: number
  target: number
}

export interface Unlocks {
  unlocked: ReadonlySet<string>
  /** How far along a locked item is, where that can be counted. */
  progress: Readonly<Record<string, Progress>>
}

const DAY = 86_400_000
const H = 3600

const localDay = (r: UnlockRide): number => Math.floor((r.startedAt + r.utcOffsetMin * 60_000) / DAY)
const localMonth = (r: UnlockRide): string => {
  const d = new Date(r.startedAt + r.utcOffsetMin * 60_000)
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}`
}

const goal = (kind: 'distance' | 'time' | 'climb'): number => challengesFor('2000-01').find((c) => c.kind === kind)!.goal

/** The best month's total for one monthly goal, in its own units (km, h or m). */
function bestMonth(rides: readonly UnlockRide[], kind: 'distance' | 'time' | 'climb'): number {
  const sums = new Map<string, number>()
  for (const r of rides) {
    const v = kind === 'distance' ? r.distanceM / 1000 : kind === 'time' ? r.movingS / H : (r.climbM ?? 0)
    sums.set(localMonth(r), (sums.get(localMonth(r)) ?? 0) + v)
  }
  return Math.max(0, ...sums.values())
}

/** The longest run of consecutive days with a ride. */
function bestStreak(rides: readonly UnlockRide[]): number {
  const days = [...new Set(rides.map(localDay))].sort((a, b) => a - b)
  let best = 0
  let run = 0
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] === days[i - 1]! + 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  return best
}

export function computeUnlocks(input: UnlockInput): Unlocks {
  const rides = input.rides.filter((r) => !r.simulated)
  const totals = {
    rides: rides.length,
    hours: rides.reduce((s, r) => s + r.movingS, 0) / H,
    km: rides.reduce((s, r) => s + r.distanceM, 0) / 1000,
  }
  const month = { distance: bestMonth(rides, 'distance'), time: bestMonth(rides, 'time'), climb: bestMonth(rides, 'climb') }
  const solo = {
    journey: input.journeysFinished,
    'workout-2h': Math.max(0, ...rides.filter((r) => r.kind === 'workout').map((r) => r.movingS / H)),
    'climb-2000': Math.max(0, ...rides.map((r) => r.climbM ?? 0)),
    'streak-7': bestStreak(rides),
  }
  const SOLO_TARGET = { journey: 1, 'workout-2h': 2, 'climb-2000': 2000, 'streak-7': 7 } as const

  /** Where an item stands: open, or how far along (null when it can't be counted). */
  const standing = (u: Unlock): { open: boolean; progress: Progress | null } => {
    const at = (value: number, target: number) => ({ open: value >= target, progress: { value: Math.floor(value * 10) / 10, target } })
    switch (u.kind) {
      case 'free':
        return { open: true, progress: null }
      case 'rides':
        return at(totals.rides, u.count)
      case 'hours':
        return at(totals.hours, u.hours)
      case 'distance':
        return at(totals.km, u.km)
      case 'achievement':
        return { open: u.ids.every((id) => input.achievements.has(id)), progress: null }
      case 'month-goal': {
        const target = u.goal === 'distance' ? goal('distance') / 1000 : u.goal === 'time' ? goal('time') / H : goal('climb')
        return at(month[u.goal], target)
      }
      case 'solo':
        return at(solo[u.id], SOLO_TARGET[u.id])
      case 'secret':
        return { open: input.secrets.includes(u.id), progress: null }
    }
  }

  const unlocked = new Set<string>()
  const progress: Record<string, Progress> = {}
  for (const item of CATALOG) {
    const s = standing(item.unlock)
    if (s.open) unlocked.add(item.id)
    else if (s.progress) progress[item.id] = s.progress
  }
  return { unlocked, progress }
}

/** What the rider actually wears: their choice where it's open and in the right slot, else that slot's default. */
export function wornOutfit(chosen: Partial<Outfit>, unlocked: ReadonlySet<string>): Outfit {
  const pick = (slot: (typeof SLOTS)[number]): string => {
    const id = chosen[slot]
    return id && itemById(id)?.slot === slot && unlocked.has(id) ? id : DEFAULT_OUTFIT[slot]
  }
  return { helmet: pick('helmet'), jersey: pick('jersey'), pants: pick('pants'), bike: pick('bike') }
}

/** The items open in `after` and not in `before`, in catalogue order. */
export function newlyUnlocked(before: Unlocks, after: Unlocks): string[] {
  return CATALOG.filter((i) => after.unlocked.has(i.id) && !before.unlocked.has(i.id)).map((i) => i.id)
}
