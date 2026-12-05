// The Pixel Road's camera follows the ride's real distance, so the distance
// boards are true. Between the ride's updates (about once a second) it carries
// on at the rider's speed, eases back onto the real distance, and never runs
// backwards.

/**
 * A gap larger than this is a new ride or a reset (behind), or a scene that was held still or out of sight (ahead):
 * the camera goes straight there rather than racing the whole way.
 */
const RESET_M = 50

export function followCamera(prevM: number, targetM: number | null, speedMps: number, dtS: number): number {
  const dt = Math.min(Math.max(dtS, 0), 0.5)
  if (targetM !== null && Math.abs(targetM - prevM) > RESET_M) return targetM
  let next = prevM + Math.max(0, speedMps) * dt
  if (targetM !== null) next += (targetM - next) * Math.min(1, dt * 2)
  return Math.max(prevM, next)
}
