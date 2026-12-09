// A still of the Pixel Road where a ride ended, for a friend's ride in the
// Community feed. The world is a pure function of the ride id's seed and the
// distance, so any app can draw any ride's frame and no picture ever goes up.
// Pure: the caller passes the viewer's time zone and the screen's scale, then
// blits the strip of rows this picks.
import { biomeAt, createWorld } from './biomes'
import { nightAmount, placeForZone } from './daylight'
import type { CastInput, SceneInput } from './frame'
import { ART_H, ART_W_MAX, ART_W_MIN, LANE, ROAD_BASE } from './layout'
import { clamp, seedFromId } from './noise'
import { hillsRoad, PX_PER_M } from './road'
import { standingNext } from './sprites'
import { weatherNow, weatherTimeline } from './weather'

export interface SnapshotRide {
  rideId: string
  /** How far the ride went, m: where the camera stands. */
  distanceM: number
  /** Moving time, s: where the ride's weather had got to. */
  movingS: number
  /** When the ride ended, epoch ms: day or night. */
  endedAt: number
  /** Sir Loin rides beside the rider. */
  hog?: boolean
}

/** The viewer's own time zone, the way the live view finds its place: the zone's name and Date.getTimezoneOffset at the moment. */
export interface ViewerZone {
  timeZone: string | undefined
  offsetMin: number
}

export interface SnapshotLayout {
  artW: number
  /** Where the rider rides, art px from the left. */
  riderX: number
  /** CSS pixels per art pixel: a whole number of device pixels, except on strips past the art's width limits. */
  cssPerArt: number
  /** The canvas's width, CSS px: the strip's, or up to one art pixel wider and centred. */
  canvasCssW: number
  /** Where the canvas's left edge sits in the strip, CSS px (zero or a little negative). */
  offsetX: number
  /** How many of the frame's rows the strip shows. */
  rows: number
}

/** Past any real ride: keeps a corrupt number from building the world out forever. */
const MAX_M = 2_000_000
const MAX_S = 7 * 86_400
/** Sir Loin a bike length ahead in the far lane, with a little road between his back wheel and the rider's front one. */
export const HOG_BESIDE_PX = 46
/** The pedals mid-stroke, and Sir Loin's out of step with the rider's. */
const RIDER_CRANK = 0.6
const HOG_CRANK = 2.2
/** The tallest a rider stands above where their wheels touch, art px (Sir Loin's cap, standing, tilted). */
const CAST_ROWS = 46
/** At most this much road and ground shows under the rider's wheels; the rest of the strip goes to the scene above. */
const GROUND_ROWS = 14

const sane = (v: number, max: number): number => (Number.isFinite(v) ? clamp(v, 0, max) : 0)

/**
 * Lays a still out for a strip `cssW` by `cssH` CSS px on a screen with `dpr` device pixels per CSS pixel. Like the
 * live view, every art pixel is the same whole number of device pixels and never much under one CSS pixel; unlike
 * it, it doesn't scale up to fill a tall panel, so a short strip shows as much of the scene as it can.
 */
export function snapshotLayout(cssW: number, cssH: number, dpr: number): SnapshotLayout {
  const w = Number.isFinite(cssW) ? Math.max(1, cssW) : 1
  const h = Number.isFinite(cssH) ? Math.max(1, cssH) : 1
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1
  const k = Math.max(Math.ceil(d * 0.95), Math.ceil((d * w) / ART_W_MAX), 1)
  const exact = k / d
  const fit = Math.ceil(w / exact)
  const artW = clamp(fit, ART_W_MIN, ART_W_MAX)
  const cssPerArt = artW === fit ? exact : w / artW
  const canvasCssW = artW * cssPerArt
  return {
    artW,
    riderX: Math.round(clamp(artW * 0.32, 96, 260)),
    cssPerArt,
    canvasCssW,
    offsetX: (w - canvasCssW) / 2,
    rows: clamp(Math.ceil(h / cssPerArt), 1, ART_H),
  }
}

/** How much it was night where the viewer is when the ride ended, 0 by day to 1; day when anything is missing. */
export function snapshotNight(endedAt: number, viewer: ViewerZone): number {
  if (!Number.isFinite(endedAt)) return 0
  const n = nightAmount(endedAt, placeForZone(viewer.timeZone, Number.isFinite(viewer.offsetMin) ? viewer.offsetMin : 0))
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0
}

/**
 * The scene at the end of a ride, and `top`, the first of the frame's rows the strip shows: the band around the
 * riders, with a little road and ground under the wheels. The rider, and Sir Loin when asked for; never the coach.
 * No distance boards (they'd need the viewer's units and rarely fall in shot) and the seed's hills, as a friend's
 * ride brings no grade.
 */
export function snapshotScene(ride: SnapshotRide, layout: SnapshotLayout, viewer: ViewerZone): { scene: SceneInput; top: number } {
  const seed = seedFromId(typeof ride.rideId === 'string' ? ride.rideId : '')
  const world = createWorld(seed)
  const road = hillsRoad(world)
  const cameraM = sane(ride.distanceM, MAX_M)
  const weather = weatherNow(weatherTimeline(seed), sane(ride.movingS, MAX_S), biomeAt(world, cameraM))

  const cast: CastInput[] = []
  // where each rider's wheels touch the road, art px down the frame
  let wheels = 0
  let heads: number = ART_H
  const add = (kind: 'rider' | 'hog', x: number, crankRad: number) => {
    const m = cameraM + (x - layout.riderX) / PX_PER_M
    cast.push({ kind, x, crankRad, wheelM: m, standing: standingNext(false, road.poseGradePct(m)) })
    const y = Math.round(ROAD_BASE - road.height(m) + LANE[kind])
    wheels = Math.max(wheels, y)
    heads = Math.min(heads, y - CAST_ROWS)
  }
  // the far lane first, so the rider is in front
  if (ride.hog) add('hog', layout.riderX + HOG_BESIDE_PX, HOG_CRANK)
  add('rider', layout.riderX, RIDER_CRANK)

  // a little road and ground under the wheels and the rest above, lowered as far as it takes to keep the riders
  // whole, but never so far that their wheels leave the strip
  const rows = layout.rows
  const top = clamp(Math.max(wheels + 4 - rows, Math.min(wheels + GROUND_ROWS - rows, heads - 1)), 0, ART_H - rows)

  return {
    scene: {
      world,
      artW: layout.artW,
      riderX: layout.riderX,
      cameraM,
      animS: 0,
      weather,
      night: snapshotNight(ride.endedAt, viewer),
      cast,
      boards: null,
      road,
    },
    top,
  }
}
