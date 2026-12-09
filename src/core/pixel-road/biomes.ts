// The five biomes and how a ride strings them together. The world is lazy and
// pure: segment i of a seed always has the same biome and length, so the
// scenery at any distance can be worked out without walking the whole ride.
import { hash, smooth } from './noise'

export type BiomeId = 'meadow' | 'mountains' | 'canyon' | 'coast' | 'city'
export const BIOME_IDS: readonly BiomeId[] = ['meadow', 'mountains', 'canyon', 'coast', 'city']

export type CloudStyle = 'puffy' | 'thin' | 'streak'

export interface BiomeSpec {
  name: string
  /** Hill amplitude of the drawn road, art px. */
  hill: number
  clouds: CloudStyle
  cloudDensity: number
  /** Where the sun sits by day: x, y and radius in art px (x is measured from the right on wide screens). */
  sun: readonly [x: number, y: number, r: number]
}

export const BIOMES: Readonly<Record<BiomeId, BiomeSpec>> = {
  meadow: { name: 'Meadow', hill: 14, clouds: 'puffy', cloudDensity: 0.55, sun: [66, 42, 9] },
  mountains: { name: 'Mountains', hill: 17, clouds: 'puffy', cloudDensity: 0.35, sun: [322, 42, 7] },
  canyon: { name: 'Canyon', hill: 8, clouds: 'thin', cloudDensity: 0.25, sun: [86, 50, 15] },
  coast: { name: 'Coast', hill: 11, clouds: 'streak', cloudDensity: 0.5, sun: [148, 108, 22] },
  city: { name: 'City', hill: 6, clouds: 'puffy', cloudDensity: 0.3, sun: [84, 42, 9] },
}

/** Each biome lasts 3 to 6 km. */
export const SEGMENT_MIN_M = 3000
export const SEGMENT_SPAN_M = 3000
/** The last stretch of each biome blends into the next. */
export const BLEND_M = 400

export interface Segment {
  index: number
  biome: BiomeId
  startM: number
  lengthM: number
}

export interface World {
  seed: number
  /** The segment that holds this distance (clamped to 0 for negative distances). */
  segmentAt(m: number): Segment
  segment(index: number): Segment
}

/** Two biomes and how far through the blend between them: t is 0 inside a biome and rises to 1 at its end. */
export interface BiomeMix {
  a: BiomeId
  b: BiomeId
  t: number
}

/**
 * A world from a seed. Biomes come out of a shuffled bag of all five, so each
 * shows up within any run of nine segments and none follows itself.
 */
export function createWorld(seed: number): World {
  const segs: Segment[] = []
  const order: BiomeId[] = []
  const fillBag = (bag: number) => {
    const ids = [...BIOME_IDS]
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(hash(bag * 31 + i, seed) * (i + 1))
      const t = ids[i]!
      ids[i] = ids[j]!
      ids[j] = t
    }
    if (order.length > 0 && ids[0] === order[order.length - 1]) {
      const t = ids[0]!
      ids[0] = ids[1]!
      ids[1] = t
    }
    order.push(...ids)
  }
  const segment = (index: number): Segment => {
    while (segs.length <= index) {
      const i = segs.length
      while (order.length <= i) fillBag(Math.floor(order.length / BIOME_IDS.length))
      const prev = segs[i - 1]
      segs.push({
        index: i,
        biome: order[i]!,
        startM: prev ? prev.startM + prev.lengthM : 0,
        lengthM: SEGMENT_MIN_M + Math.round(hash(i, seed ^ 0x5eed) * SEGMENT_SPAN_M),
      })
    }
    return segs[index]!
  }
  // where the last lookup landed: a rider only moves forward, so the next answer is this segment or the next one
  let last = 0
  return {
    seed,
    segment,
    segmentAt(m: number) {
      const d = Math.max(0, m)
      let i = last
      while (i > 0 && segment(i).startM > d) i--
      while (segment(i).startM + segment(i).lengthM <= d) i++
      last = i
      return segment(i)
    },
  }
}

/** The biome at a distance, and the blend into the next one near its end. */
export function biomeAt(world: World, m: number): BiomeMix {
  const s = world.segmentAt(m)
  const into = Math.max(0, m) - s.startM
  const blendFrom = s.lengthM - BLEND_M
  if (into < blendFrom) return { a: s.biome, b: s.biome, t: 0 }
  return { a: s.biome, b: world.segment(s.index + 1).biome, t: smooth((into - blendFrom) / BLEND_M) }
}

/** How much of a mix is one biome, 0..1. */
export function weightOf(mix: BiomeMix, id: BiomeId): number {
  return (mix.a === id ? 1 - mix.t : 0) + (mix.b === id ? mix.t : 0)
}
