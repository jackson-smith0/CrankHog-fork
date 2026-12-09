// What a ride sees that only the ride could: the stretch of its journey course
// it rode, the bridges and climbs it crossed, and Sir Loin's race. Started with
// the ride and read as it finishes, before the store moves on to the next one.
// It watches the ride store (each tick's journey position) and samples the hog
// race from there: a few comparisons per change, never work in the tick of its
// own. The counting is core/community/ride-extras.ts.
import type { RideExtras } from '@core/community/extras'
import { CourseTally, HogTally, compactExtras } from '@core/community/ride-extras'
import { climbsOf, type Climb } from '@core/journeys/climbs'
import type { JourneyCourse } from '@core/journeys/course'
import type { PlanTick } from '@core/ride/plan'
import { hogRaceState } from '../brand/hog/useHogRace'
import type { RideJourney } from '../journeys/ride'
import { rideStore } from '../stores/ride'

// courses are cached by the catalogue, so a course's climbs are found once per app run
const climbCache = new WeakMap<JourneyCourse, Climb[]>()
function climbsFor(course: JourneyCourse): Climb[] {
  let hit = climbCache.get(course)
  if (!hit) {
    hit = climbsOf(course)
    climbCache.set(course, hit)
  }
  return hit
}

export interface RideExtrasTracker {
  /** Stops watching and hands back what the ride saw; undefined when it saw nothing worth keeping. Safe to call twice. */
  stop(): RideExtras | undefined
}

/**
 * Starts watching a ride that is about to start: call it before the store takes the new ride's id, so Sir Loin's
 * race is read as it stood before. A journey just for the view (Journeys off) records nothing about where it went,
 * and climbs are timed only on the course's real terrain.
 */
export function trackRideExtras(o: { journey: RideJourney | null; movingS: () => number }): RideExtrasTracker {
  const j = o.journey && !o.journey.scenery ? o.journey : null
  const course = j?.course ?? null
  const tally = j
    ? new CourseTally({ id: j.course.id, lengthM: j.course.lengthM, bridges: j.course.bridges, climbs: j.layer.opts.terrain === 'real' ? climbsFor(j.course) : [] }, j.layer.opts.startM)
    : null
  const hog = new HogTally(hogRaceState())
  let lastPlan: PlanTick | null = null
  let result: RideExtras | undefined
  let stopped = false

  // this runs on every store change during the ride: a mistake here loses the extras, never the ride
  let failed = false
  const off = rideStore.subscribe((s) => {
    if (failed) return
    try {
      hog.sample(hogRaceState(), o.movingS())
      if (!tally || s.plan === lastPlan) return
      lastPlan = s.plan
      const at = s.plan?.journey
      if (!at || at.courseId !== course?.id || at.scenery) return
      tally.update(at.positionM, at.reversed, at.rideM, o.movingS())
    } catch (e) {
      failed = true
      console.warn('crankhog: ride extras stopped', e)
    }
  })

  return {
    stop() {
      if (stopped) return result
      stopped = true
      off()
      if (failed) return undefined
      try {
        hog.sample(hogRaceState(), o.movingS())
        const h = hog.result()
        result = compactExtras({ ...tally?.result(), ...(h ? { hog: h } : {}) })
      } catch (e) {
        console.warn('crankhog: ride extras lost', e)
        result = undefined
      }
      return result
    },
  }
}
