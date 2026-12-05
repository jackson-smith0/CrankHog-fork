// The real road under the ride on screen, for the Pixel Road to draw: a route's
// profile, a journey's course, or the grade a SIM ride is set to. It follows
// what the grade box shows, so the drawn road never climbs where the box says
// it falls. A ride with no grade at all (ERG, resistance) gets the seed's hills.
import { JourneyLayer } from '@core/journeys/layer'
import { journeyRise, ProfileClimb, routeRise, steadyRise, type Rise } from '@core/pixel-road'
import { isRouteTick } from '@core/ride/route-plan'
import type { ProfilePoint } from '@core/routes/model'
import { activeRoutePlan } from '../../routes/active'
import { getRuntime } from '../../runtime/composition'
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

/** The running ride's journey layer, if it rides one. */
function journeyLayer(rideId: string | null): JourneyLayer | null {
  if (!rideId) return null
  const session = getRuntime().rides.session
  const layer = session?.rideId === rideId ? session.options.layer : null
  return layer instanceof JourneyLayer ? layer : null
}

/**
 * How the ride's real road climbs from the camera, which is `cameraM` along the ride, or null when the ride has no
 * grade and the Pixel Road may draw its own hills.
 */
export function rideRise(cameraM: number): Rise | null {
  const { plan, snapshot, rideId, journeyCourse } = rideStore.getState()
  // the camera eases after the ride's distance: the road is read from where the camera is
  const lead = snapshot ? cameraM - snapshot.distanceM : 0
  if (isRouteTick(plan)) {
    const profile = activeRoutePlan(rideId)?.route.profile
    if (profile && profile.length > 1) return routeRise(climbOf(profile), { atM: plan.route.riddenM + lead, lapM: plan.route.lengthM, totalM: plan.route.totalM })
  } else if (plan?.journey && journeyCourse) {
    const j = plan.journey
    const layer = journeyLayer(rideId)
    // a journey on real terrain, whose grade is the one in the box; flat terrain and Journeys off ride a flat road,
    // and fall to the ride's own grade below
    if (layer && layer.opts.terrain === 'real' && !layer.opts.scenery && (plan.grade ?? j.gradePct) === j.gradePct) {
      return journeyRise(climbOf(journeyCourse.route.profile), { travelM: j.startM + j.rideM + lead, lengthM: j.lengthM })
    }
  }
  const g = plan?.grade ?? liveStore.getState().trainer.rawGradePct
  return g === null || g === undefined ? null : steadyRise(g)
}
