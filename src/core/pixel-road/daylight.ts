// Day or night on the Pixel Road follows the rider's own clock: after today's
// sunset and before sunrise where they are, every biome is under the moon.
// "Where they are" is the main city of their time zone, so nothing asks for a
// location. Core never reads the clock: callers pass the time in.
import { clamp, mod, smooth } from './noise'
import { ZONES } from './zones'

export interface Place {
  lat: number
  lon: number
}

export type SunTimes = { riseMs: number; setMs: number } | { polar: 'day' | 'night' }

const RAD = Math.PI / 180

/**
 * Sunrise and sunset for the solar day around a moment (the sunrise equation,
 * NOAA's simplified form, with the usual -0.833° for refraction and the
 * sun's disc). Good to a minute or two away from the poles.
 */
export function sunTimes(atMs: number, place: Place): SunTimes {
  const J = atMs / 86400000 + 2440587.5
  const n = Math.round(J - 2451545 + 0.0008 + place.lon / 360)
  const Js = n - place.lon / 360
  const M = mod(357.5291 + 0.98560028 * Js, 360)
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD)
  const lambda = mod(M + C + 282.9372, 360)
  const transit = 2451545 + Js + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD)
  const dec = Math.asin(Math.sin(lambda * RAD) * Math.sin(23.44 * RAD))
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(place.lat * RAD) * Math.sin(dec)) / (Math.cos(place.lat * RAD) * Math.cos(dec))
  if (cosW > 1) return { polar: 'night' }
  if (cosW < -1) return { polar: 'day' }
  const w = Math.acos(cosW) / RAD / 360
  const toMs = (j: number) => (j - 2440587.5) * 86400000
  return { riseMs: toMs(transit - w), setMs: toMs(transit + w) }
}

/** The time either side of sunrise and sunset over which the scene fades, s. */
export const DUSK_S = 120

/** How much it is night, 0 (day) to 1 (night), easing over DUSK_S around sunrise and sunset. */
export function nightAmount(atMs: number, place: Place, fadeS = DUSK_S): number {
  const s = sunTimes(atMs, place)
  if ('polar' in s) return s.polar === 'night' ? 1 : 0
  const up = smooth(clamp((atMs - s.riseMs) / 1000 / fadeS + 0.5, 0, 1))
  const down = smooth(clamp((atMs - s.setMs) / 1000 / fadeS + 0.5, 0, 1))
  return 1 - up * (1 - down)
}

/**
 * The place a time zone stands for: its main city from the tz database, or,
 * for a zone it doesn't know, mid-latitude at the longitude its UTC offset
 * implies (offsetMin as Date.getTimezoneOffset gives it: minutes behind UTC).
 */
export function placeForZone(timeZone: string | undefined, offsetMin: number): Place {
  const z = timeZone ? ZONES[timeZone] : undefined
  if (z) return { lat: z[0], lon: z[1] }
  return { lat: 45, lon: clamp(-offsetMin / 4, -180, 180) }
}
