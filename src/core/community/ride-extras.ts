// Counting a ride's extras (extras.ts) as it goes: where on a journey course
// it rode, the bridges it crossed and the climbs it rode from foot to top, and
// how Sir Loin's race went. Pure and fed by the page (runtime/ride-extras.ts),
// which reads the ride's ticks from the store; nothing here runs in the tick
// beyond a comparison per bridge and climb.
import type { Bridge } from '../journeys/course'
import type { Climb } from '../journeys/climbs'
import { HOG_RACE_START, HOG_WAIT_M, hogMood, type HogRaceState } from '../mascot/race'
import type { ClimbTime, HogResult, RideExtras } from './extras'

/** A ride shorter than this along the course didn't really go anywhere on it (as the journey's own record says). */
export const MIN_JOURNEY_M = 100

export interface TallyCourse {
  id: string
  lengthM: number
  bridges: readonly Pick<Bridge, 'fromM' | 'toM'>[]
  /** The climbs to time: none when the ride isn't on the course's real terrain (a flat ride up a pass is no climb). */
  climbs: readonly Pick<Climb, 'id' | 'fromM' | 'toM'>[]
}

/**
 * Where a ride goes on a journey course. Forward is up the course; past the
 * end the dot rides back, and past the start again it turns again
 * (layer.ts `foldPosition`), so each turn is ridden to the end it turned at.
 *
 * A bridge counts each time the rider rides past its far end, having been at or
 * before its near end since it last counted (or since the start). A climb is
 * timed in moving seconds from passing its foot to passing its top in one go:
 * riding back below the foot calls it off, and a ride that ends on the way up
 * doesn't count. A climb ridden more than once keeps its best time.
 */
export class CourseTally {
  private pos: number
  private reversed = false
  private furthest: number
  private rideM = 0
  private bridgesCrossed = 0
  private readonly armed: boolean[]
  private readonly startedAt: (number | null)[]
  private readonly best = new Map<string, number>()

  constructor(
    private readonly course: TallyCourse,
    private readonly startM: number,
  ) {
    this.pos = startM
    this.furthest = startM
    this.armed = course.bridges.map((b) => startM <= b.fromM)
    this.startedAt = course.climbs.map(() => null)
  }

  /** The dot now: where on the course, whether it's riding back, how far the ride has gone, and the ride's moving seconds. */
  update(positionM: number, reversed: boolean, rideM: number, movingS: number): void {
    if (!Number.isFinite(positionM)) return
    if (Number.isFinite(rideM)) this.rideM = Math.max(this.rideM, rideM)
    if (reversed !== this.reversed) {
      // it turned since the last tick: at the far end going back, at the start coming forward again
      this.move(reversed ? this.course.lengthM : 0, movingS)
      this.reversed = reversed
    }
    this.move(positionM, movingS)
  }

  private move(to: number, movingS: number): void {
    const from = this.pos
    if (to === from) return
    this.pos = to
    this.furthest = Math.max(this.furthest, to)
    const { bridges, climbs } = this.course
    if (to > from) {
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i]!
        if (this.armed[i] && from < b.toM && b.toM <= to) {
          this.bridgesCrossed++
          this.armed[i] = false
        }
      }
      for (let i = 0; i < climbs.length; i++) {
        const c = climbs[i]!
        if (this.startedAt[i] === null && from <= c.fromM && c.fromM <= to) this.startedAt[i] = movingS
        const start = this.startedAt[i]
        if (start !== null && start !== undefined && from < c.toM && c.toM <= to) {
          const s = movingS - start
          const prev = this.best.get(c.id)
          if (s > 0 && (prev === undefined || s < prev)) this.best.set(c.id, s)
          this.startedAt[i] = null
        }
      }
    }
    for (let i = 0; i < bridges.length; i++) if (to <= bridges[i]!.fromM) this.armed[i] = true
    for (let i = 0; i < climbs.length; i++) if (to < climbs[i]!.fromM) this.startedAt[i] = null
  }

  /** The journey's part of the extras. */
  result(): Pick<RideExtras, 'journey' | 'bridges' | 'climbs'> {
    const out: Pick<RideExtras, 'journey' | 'bridges' | 'climbs'> = {}
    if (this.rideM >= MIN_JOURNEY_M) out.journey = { courseId: this.course.id, fromM: this.startM, toM: Math.min(this.course.lengthM, Math.max(this.startM, this.furthest)) }
    if (this.bridgesCrossed > 0) out.bridges = this.bridgesCrossed
    const climbs: ClimbTime[] = []
    for (const c of this.course.climbs) {
      const s = this.best.get(c.id)
      if (s !== undefined) climbs.push({ courseId: this.course.id, climbId: c.id, seconds: Math.round(s) })
    }
    if (climbs.length > 0) out.climbs = climbs
    return out
  }
}

/**
 * Sir Loin's race, sampled from wherever the ride can see it. The race is one
 * for the whole app and only moves while a view that shows him runs, so it
 * counts only once it has moved on from where it stood when the ride started
 * (a new ride starts it over from HOG_RACE_START). He waited for you if he was
 * ever more than HOG_WAIT_M up the road: past that he sits up (race.ts), and
 * naps or has lunch on the verge (stunts.ts).
 */
export class HogTally {
  private last: HogRaceState
  private final: HogRaceState | null = null
  private waited = false
  private seconds = 0
  private lastSecond = Number.NaN

  constructor(private readonly initial: HogRaceState) {
    this.last = initial
  }

  sample(state: HogRaceState, movingS: number): void {
    if (state === this.last) return
    this.last = state
    if (state === this.initial || state === HOG_RACE_START) return
    this.final = state
    if (state.gapM > HOG_WAIT_M) this.waited = true
    // the moving seconds it moved in
    const second = Math.floor(movingS)
    if (second !== this.lastSecond) {
      this.lastSecond = second
      this.seconds++
    }
  }

  /** How the race stood at the end, or null when it didn't run this ride. */
  result(): HogResult | null {
    if (!this.final || this.seconds === 0) return null
    const mood = hogMood(this.final.gapM)
    return { gapM: this.final.gapM, lead: mood === 'hog-ahead' ? 'hog' : mood === 'you-ahead' ? 'you' : 'level', waited: this.waited, seconds: this.seconds }
  }
}

/** Only the keys with something in them; undefined when there's nothing at all, so a ride without extras keeps none. */
export function compactExtras(x: RideExtras): RideExtras | undefined {
  const out: RideExtras = {}
  if (x.journey) out.journey = x.journey
  if (x.hog) out.hog = x.hog
  if (x.bridges) out.bridges = x.bridges
  if (x.climbs && x.climbs.length > 0) out.climbs = x.climbs
  if (x.shoutout) out.shoutout = x.shoutout
  return Object.keys(out).length > 0 ? out : undefined
}
