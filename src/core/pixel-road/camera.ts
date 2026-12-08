// The Pixel Road's camera follows the ride's real distance, so the distance
// boards are true. That distance arrives about once a second, so the camera
// aims at where the rider is by now (the last reading plus their speed since),
// carries on at the rider's speed between readings, eases onto that aim, and
// never runs backwards. Aiming at the reading itself would pull it back after
// every surge: the road would lurch forward each second and nearly stop before
// the next.

/**
 * A gap larger than this is a new ride or a reset (behind), or a scene that was held still or out of sight (ahead):
 * the camera goes straight there rather than racing the whole way.
 */
const RESET_M = 50
/** The longest a reading is carried forward, s: a ride whose distance stops coming shouldn't run away. */
const MAX_CARRY_S = 2

/**
 * The camera's next position, m. `targetM` is the ride's distance as last read (null for none), `targetAgeS` how long
 * ago it was read, and `speedMps` the rider's speed now.
 */
export function followCamera(prevM: number, targetM: number | null, speedMps: number, dtS: number, targetAgeS = 0): number {
  const dt = Math.min(Math.max(dtS, 0), 0.5)
  const v = Math.max(0, speedMps)
  const aim = targetM === null ? null : targetM + v * Math.min(Math.max(targetAgeS, 0), MAX_CARRY_S)
  if (aim !== null && Math.abs(aim - prevM) > RESET_M) return aim
  let next = prevM + v * dt
  if (aim !== null) next += (aim - next) * Math.min(1, dt * 2)
  return Math.max(prevM, next)
}
