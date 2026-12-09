// Racing a friend's shared ride: their effort as distance over moving time
// (the RoutePlayer's GhostSample), from the speed chart they share (one value
// a moving second; shared charts leave distance out) or, without charts, at
// their ride's average pace. The gap is worked out against the rider's own
// distance and moving time, so the race holds still while either of you stops.
import { ghostFromDistances, ghostTimeAt } from '../ride/route-ghost'
import type { GhostSample } from '../routes/player'

export type { GhostSample }

/** Faster than this for a second is a sensor glitch, not a bike (160 km/h): that second holds position. */
const MAX_MPS = 45

/**
 * A ghost from a speed chart, m/s, one value per moving second: each second
 * moves it on by that second's speed. A missing (NaN), negative or impossible
 * speed holds it where it is, so it never goes backwards or leaps ahead.
 */
export function ghostFromSpeed(speedMps: ArrayLike<number>): GhostSample[] {
  const dist = new Float64Array(speedMps.length)
  let d = 0
  for (let k = 0; k < speedMps.length; k++) {
    const v = speedMps[k]!
    if (Number.isFinite(v) && v > 0 && v <= MAX_MPS) d += v
    dist[k] = d
  }
  return ghostFromDistances(dist)
}

/** A ghost riding the ride's whole distance at its average pace; none when there's no distance or time to go on. */
export function ghostFromAverage(distanceM: number, movingS: number): GhostSample[] {
  if (!(distanceM > 0) || !(movingS > 0) || !Number.isFinite(distanceM) || !Number.isFinite(movingS)) return []
  return [
    { tS: 0, distM: 0 },
    { tS: movingS, distM: distanceM },
  ]
}

/** Whether a ghost goes anywhere: at least two samples and some distance between them. */
export function ghostRaceable(samples: readonly GhostSample[]): boolean {
  return samples.length >= 2 && samples[samples.length - 1]!.distM > samples[0]!.distM
}

/** Where the ghost is after `tS` moving seconds, m: held at its start before it and at its finish after. */
export function ghostDistAt(samples: readonly GhostSample[], tS: number): number {
  const n = samples.length
  if (n === 0) return 0
  if (!(tS > samples[0]!.tS)) return samples[0]!.distM
  if (tS >= samples[n - 1]!.tS) return samples[n - 1]!.distM
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (samples[mid]!.tS <= tS) lo = mid
    else hi = mid
  }
  const a = samples[lo]!
  const b = samples[hi]!
  return b.tS > a.tS ? a.distM + ((b.distM - a.distM) * (tS - a.tS)) / (b.tS - a.tS) : b.distM
}

export interface GhostGap {
  /** Metres between you: positive is the ghost ahead. */
  gapM: number
  /**
   * The same in time: positive is how long ago the ghost was where you are now, negative how long until it gets
   * there. Null once you're past the end of its ride (it never got where you are).
   */
  gapS: number | null
  /** The ghost's ride is over: it stands at its finish. */
  finished: boolean
}

/** The race after `elapsedS` of your moving time, with you `myDistM` along. */
export function ghostGap(samples: readonly GhostSample[], myDistM: number, elapsedS: number): GhostGap {
  if (samples.length === 0) return { gapM: 0, gapS: null, finished: true }
  const reached = ghostTimeAt(samples, myDistM)
  return {
    gapM: ghostDistAt(samples, elapsedS) - myDistM,
    gapS: reached === null ? null : elapsedS - reached,
    finished: elapsedS >= samples[samples.length - 1]!.tS,
  }
}
