// The drawn road. On a ride with no real grade it rolls for looks only: the
// trainer never feels these hills, and the slope only tilts the riders and
// stands them up on the steep bits. A ride with a real grade (a route, a
// journey, a SIM ride) draws that instead (reliefRoad), so the road never says
// one thing and the grade box another.
import { BIOMES, biomeAt, weightOf, type World } from './biomes'
import { clamp, fbm, lerp, smooth } from './noise'

/** Art pixels per metre of road. */
export const PX_PER_M = 10
/** The road never strays further than this from its base line, art px (proved by a test). */
export const ROAD_HEIGHT_MAX = 20
/** The bridge deck's height, art px above the base line. */
const DECK = 6
/** Each city biome has one bridge this long, eased onto over this much road. */
const BRIDGE_M = 220
const BRIDGE_EASE_M = 26

/** Height of the road above its base line at a distance, art px (up is positive). */
export function roadHeight(world: World, m: number): number {
  const mix = biomeAt(world, m)
  const amp = lerp(BIOMES[mix.a].hill, BIOMES[mix.b].hill, mix.t)
  const wx = m * PX_PER_M
  const p1 = (world.seed % 997) / 97
  const p2 = (world.seed % 991) / 61
  const h = amp * (0.55 * Math.sin(wx / 230 + p1) + 0.3 * Math.sin(wx / 97 + p2) + 0.6 * (fbm(wx / 310, world.seed) - 0.5))
  const f = cityBridgeAt(world, m)
  return f > 0 ? lerp(h, DECK, f) : h
}

/** Slope of the seed's hills, art px per art px (positive is uphill). */
export function roadSlope(world: World, m: number): number {
  return (roadHeight(world, m + 0.6) - roadHeight(world, m - 0.6)) / (1.2 * PX_PER_M)
}

/** The drawn gradient in percent, with the usual side-view exaggeration. For the riders' pose only, never for the metrics. */
export function visualGradePct(world: World, m: number): number {
  return roadSlope(world, m) * 80
}

/** How far onto the city's bridge a distance is: 0 off it, 1 on the deck. */
export function cityBridgeAt(world: World, m: number): number {
  const s = world.segmentAt(m)
  if (s.biome !== 'city') return 0
  const mid = s.startM + s.lengthM * 0.45
  const b0 = mid - BRIDGE_M / 2
  const b1 = mid + BRIDGE_M / 2
  if (m <= b0 || m >= b1) return 0
  // stay clear of the blends, where the next biome takes over
  if (weightOf(biomeAt(world, m), 'city') < 1) return 0
  return smooth(clamp(Math.min(m - b0, b1 - m) / BRIDGE_EASE_M, 0, 1))
}

/**
 * The road as drawn: how high it is at each distance (art px above its base line), how far onto a bridge, and the
 * gradient the riders take it at, for their pose only.
 */
export interface RoadShape {
  height(m: number): number
  bridge(m: number): number
  poseGradePct(m: number): number
}

/** The seed's rolling hills and city bridges, for a ride with no real grade. */
export function hillsRoad(world: World): RoadShape {
  return { height: (m) => roadHeight(world, m), bridge: (m) => cityBridgeAt(world, m), poseGradePct: (m) => visualGradePct(world, m) }
}

/** A level road with no bridges. */
export const FLAT_ROAD: RoadShape = { height: () => 0, bridge: () => 0, poseGradePct: () => 0 }

/** Art px drawn per metre the real road climbs, near the rider. */
export const RELIEF_PX_PER_M = 8
/** The real road never strays further than this from its base line, art px. */
export const RELIEF_MAX = ROAD_HEIGHT_MAX - 2

/**
 * The ride's real road, from how much it climbs from where the camera is (`rise`, m, by metres ahead; see
 * relief.ts). Squeezed into the scene by tanh, which only ever rises: a climb further off flattens a little, but
 * never turns into a descent, and a descent never into a climb. No bridges, since a deck would lift the road off its
 * real grade, and the riders stand up by the real grade.
 */
export function reliefRoad(rise: (aheadM: number) => number, cameraM: number): RoadShape {
  return {
    height: (m) => RELIEF_MAX * Math.tanh((RELIEF_PX_PER_M * rise(m - cameraM)) / RELIEF_MAX),
    bridge: () => 0,
    poseGradePct: (m) => (rise(m - cameraM + 0.5) - rise(m - cameraM - 0.5)) * 100,
  }
}

/** Slope of a drawn road, art px per art px (positive is uphill). */
export function shapeSlope(road: RoadShape, m: number): number {
  return (road.height(m + 0.6) - road.height(m - 0.6)) / (1.2 * PX_PER_M)
}
