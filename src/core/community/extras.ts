// What a ride knows that only the ride itself could see: the journey it was
// on, Sir Loin's race, the bridges and climbs it crossed, and the coach's
// shout-out for a best. Kept on the ride (RideSummary.extras), counted by the
// awards, and shared with friends (minus anything about an imported route).
import { cleanText } from './filter'

/** A climb ridden from its foot to its top on a journey course (src/core/journeys/climbs.ts). */
export interface ClimbTime {
  courseId: string
  climbId: string
  /** Moving seconds from the foot to the top. */
  seconds: number
}

/** Sir Loin's race (src/core/mascot/race.ts) as the ride finished, when it ran on this ride. */
export interface HogResult {
  /** Positive: he finished ahead, in metres (the race caps the gap at ±450 m). */
  gapM: number
  lead: 'you' | 'hog' | 'level'
  /** He got so far up the road that he stopped to wait for you (lunch, a nap on the verge). */
  waited: boolean
  /** Moving seconds the race ran for. */
  seconds: number
}

/** The coach's line about a best set on this ride (opt-in, Settings → Community). */
export interface ShoutOut {
  coachId: string
  coachName: string
  text: string
  /** What it was for: 'curve:300' (a 5-minute best), 'ftp', 'award:distance'… */
  for: string
}

export type RideExtras = {
  /** The journey course the ride was on, and the stretch it rode (course metres). */
  journey?: { courseId: string; fromM: number; toM: number }
  hog?: HogResult
  /** Bridges crossed on a journey (the 3D view's, from OpenStreetMap). */
  bridges?: number
  climbs?: ClimbTime[]
  shoutout?: ShoutOut
}

/** Imported routes are the rider's own files: friends never learn which one, or where on it. */
const privateCourse = (courseId: string) => courseId.startsWith('route:')

/** What friends get of a ride's extras; null when there's nothing to share. */
export function sharedExtras(x: RideExtras | undefined, opts: { shoutout: boolean }): RideExtras | null {
  if (!x) return null
  const out: RideExtras = {}
  if (x.journey && !privateCourse(x.journey.courseId)) out.journey = { courseId: x.journey.courseId, fromM: Math.round(x.journey.fromM), toM: Math.round(x.journey.toM) }
  if (x.hog) out.hog = { gapM: Math.round(x.hog.gapM), lead: x.hog.lead, waited: x.hog.waited, seconds: Math.round(x.hog.seconds) }
  if (x.bridges) out.bridges = x.bridges
  const climbs = (x.climbs ?? []).filter((c) => !privateCourse(c.courseId)).slice(0, 20)
  if (climbs.length > 0) out.climbs = climbs.map((c) => ({ courseId: c.courseId, climbId: c.climbId.slice(0, 80), seconds: Math.round(c.seconds) }))
  // the coach's name can be a custom coach's, which the rider wrote; the line is AI's: both are masked like anything a rider writes
  if (opts.shoutout && x.shoutout) out.shoutout = { ...x.shoutout, text: cleanText(x.shoutout.text.slice(0, 280)), coachName: cleanText(x.shoutout.coachName.slice(0, 60)) }
  return Object.keys(out).length > 0 ? out : null
}
