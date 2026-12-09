// The real road under a ride, for the Pixel Road to draw instead of the seed's
// hills: how much it climbs from where the camera is to any point on screen.
// Heights come from the profile's grade, integrated, not its smoothed
// elevation: the two can disagree a little, and the grade is what the metric box
// shows and the trainer feels, so a climb there is a climb here at every point.
import { foldPosition } from '../journeys/layer'
import { profileIndex } from '../routes/lookup'
import type { ProfilePoint } from '../routes/model'

/** How much the real road climbs from the camera to a point `aheadM` metres along the ride (negative is behind), m. */
export type Rise = (aheadM: number) => number

/** Metres climbed by grade from a profile's start, anywhere along it. */
export class ProfileClimb {
  private readonly cum: Float64Array

  constructor(private readonly profile: readonly ProfilePoint[]) {
    this.cum = new Float64Array(profile.length)
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1]!
      const b = profile[i]!
      // the grade is linear between points, so each stretch is a trapezoid
      this.cum[i] = this.cum[i - 1]! + (((a.gradePct + b.gradePct) / 2) * (b.distM - a.distM)) / 100
    }
  }

  /** Climbed from the start to `distM`, m: level before the start and past the end. */
  at(distM: number): number {
    const p = this.profile
    const n = p.length
    if (n < 2 || !(distM > p[0]!.distM)) return 0
    if (distM >= p[n - 1]!.distM) return this.cum[n - 1]!
    const i = profileIndex(p, distM)
    const a = p[i]!
    const b = p[i + 1]!
    const span = b.distM - a.distM
    const d = distM - a.distM
    const climbed = span > 0 ? a.gradePct * d + ((b.gradePct - a.gradePct) * d * d) / (2 * span) : 0
    return this.cum[i]! + climbed / 100
  }
}

/**
 * A route, lap after lap: `atM` is how far into the whole ride (every lap) the camera is. Each lap climbs on from where
 * the last one finished, as the grade does, and the road is level past the finish (the trainer is too) and behind the
 * start.
 */
export function routeRise(climb: ProfileClimb, o: { atM: number; lapM: number; totalM: number }): Rise {
  if (!(o.lapM > 0)) return () => 0
  const perLap = climb.at(o.lapM)
  const lastLap = Math.max(0, Math.ceil(o.totalM / o.lapM) - 1)
  const along = (x: number) => {
    const X = Math.min(Math.max(x, 0), o.totalM)
    const n = Math.min(Math.floor(X / o.lapM), lastLap)
    return n * perLap + climb.at(X - n * o.lapM)
  }
  const here = along(o.atM)
  return (d) => along(o.atM + d) - here
}

/**
 * A journey: on to the end, then back the way it came, as the ride goes (foldPosition). `travelM` is how far the
 * camera has come along the course, there and back, from its start.
 */
export function journeyRise(climb: ProfileClimb, o: { travelM: number; lengthM: number }): Rise {
  const along = (t: number) => climb.at(foldPosition(Math.max(0, t), o.lengthM).positionM)
  const here = along(o.travelM)
  return (d) => along(o.travelM + d) - here
}

/** A road at one steady grade, %: a SIM ride with no road ahead to read. */
export function steadyRise(gradePct: number): Rise {
  return (d) => (d * gradePct) / 100
}
