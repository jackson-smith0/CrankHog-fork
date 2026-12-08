// The real road under the ride on screen, for the Pixel Road to draw: a route's
// profile, a journey's course, or the grade a SIM ride is set to. It follows
// what the grade box shows (on a journey, shownGrade), so the drawn road never
// climbs where the box says it falls. A ride with no grade at all (ERG or
// Level, away from a journey's real terrain) gets the seed's hills.
import { shownGrade } from '@core/journeys/shown-grade'
import { journeyRise, ProfileClimb, routeRise, steadyRise, type Rise } from '@core/pixel-road'
import { isRouteTick } from '@core/ride/route-plan'
import type { ProfilePoint } from '@core/routes/model'
import { activeRoutePlan } from '../../routes/active'
import { liveStore } from '../../stores/live'
import { rideStore } from '../../stores/ride'

const climbs = new WeakMap<readonly ProfilePoint[], ProfileClimb>()

/** Each profile's climb is worked out once, not every frame. */
function climbOf(profile: readonly ProfilePoint[]): ProfileClimb {
  let c = climbs.get(profile)
  if (!c) {
    c = new ProfileClimb(profile)
    climbs.set(profile, c)
  }
  return c
}

/**
 * How the ride's real road climbs from the camera, which is `cameraM` along the ride, or null when the ride has no
 * grade and the Pixel Road may draw its own hills.
 */
export function rideRise(cameraM: number): Rise | null {
  const { plan, snapshot, rideId, journeyCourse } = rideStore.getState()
  const trainer = liveStore.getState().trainer.rawGradePct
  // the camera eases after the ride's distance: the road is read from where the camera is
  const lead = snapshot ? cameraM - snapshot.distanceM : 0
  if (isRouteTick(plan)) {
    const profile = activeRoutePlan(rideId)?.route.profile
    if (profile && profile.length > 1) return routeRise(climbOf(profile), { atM: plan.route.riddenM + lead, lapM: plan.route.lengthM, totalM: plan.route.totalM })
  } else if (plan?.journey && journeyCourse) {
    // a journey on real terrain is drawn as its course while the rider rides it; on scenery, flat terrain or a slope
    // of the trainer's own (a workout's road, Slope mode), the road is the grade the box shows, the same as the 3D view's
    const j = plan.journey
    const shown = shownGrade(j, trainer)
    if (shown.road) return journeyRise(climbOf(journeyCourse.route.profile), { travelM: j.startM + j.rideM + lead, lengthM: j.lengthM })
    return shown.gradePct === null ? null : steadyRise(shown.gradePct)
  }
  const g = plan?.grade ?? trainer
  return g === null || g === undefined ? null : steadyRise(g)
}
