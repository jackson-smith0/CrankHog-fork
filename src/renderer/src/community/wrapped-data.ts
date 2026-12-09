// CrankHog Wrapped's data: the rider's year, read from this device's
// database and worked out in core (src/core/community/wrapped.ts).
import { computeWrapped, wrappedYearAt, type WrappedSummary } from '@core/community/wrapped'
import { coachPackOrNull } from '../coach/custom'
import { db } from '../db/db'
import { settingsStore } from '../stores/settings'

const DAY = 86_400_000
/** The host's offset at t, in minutes east of UTC (so DST is right for each ride). */
const offsetAt = (t: number) => -new Date(t).getTimezoneOffset()

/** The year to offer Wrapped for: December 1 through January 14 (in January, last year's), else null. */
export function wrappedYear(now: number): number | null {
  return wrappedYearAt(now, offsetAt(now))
}

/**
 * The rider's year in review. `awardsThisYear` comes from the awards, when the caller has them. For the profile
 * card (`forFriends`), journeys on imported routes are left out: friends never learn a route's name.
 */
export async function loadWrapped(year: number, awardsThisYear = 0, opts: { forFriends?: boolean } = {}): Promise<WrappedSummary> {
  // a day either side of the local year covers every time zone; core trims to the year
  const from = new Date(year, 0, 1).getTime() - DAY
  const to = new Date(year + 1, 0, 1).getTime() + DAY
  const d = db()
  const [rides, activities, ftp, journeys] = await Promise.all([
    d.rides.where('startedAt').between(from, to).toArray(),
    d.activities.where('startedAt').between(from, to).toArray(),
    d.ftpHistory.toArray(),
    d.journeys.toArray(),
  ])
  const coach = settingsStore.getState().coach
  return computeWrapped(
    {
      rides: rides.map((r) => ({ ...r, utcOffsetMin: offsetAt(r.startedAt) })),
      activities: activities.map((a) => ({ ...a, utcOffsetMin: offsetAt(a.startedAt) })),
      ftp,
      journeys: opts.forFriends ? journeys.filter((j) => j.kind !== 'route') : journeys,
      coach: coach.enabled ? (coachPackOrNull(coach.personaId)?.meta.name ?? null) : null,
      awards: awardsThisYear,
    },
    year,
  )
}

/** Awards (each tier counts) first reached in a year, from the trophy case (core/awards). */
export async function awardsEarnedIn(year: number): Promise<number> {
  const { evaluateAwards } = await import('@core/awards/evaluate')
  const { awardInput } = await import('./awards-data')
  const statuses = evaluateAwards(await awardInput(null))
  return statuses.reduce((n, s) => n + s.steps.filter((at) => at !== null && new Date(at).getFullYear() === year).length, 0)
}
