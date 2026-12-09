import { itemById } from './catalog'
import { ACCENT, SLOTS, type Look, type Slot } from './look'

/** What the rider has on: an item id per slot. */
export type Outfit = Record<Slot, string>

/**
 * Today's rider, as the Pixel Road draws them: white road helmet, plain jersey in the accent (the renderers pass
 * Stayer Blue), navy bibs, the pale road bike.
 */
export const DEFAULT_OUTFIT: Outfit = {
  helmet: 'helmet.road-white',
  jersey: 'jersey.plain',
  pants: 'pants.bibs-navy',
  bike: 'bike.road',
}

const swapAccent = <T>(v: T, accent: string): T => {
  if (v === ACCENT) return accent as T
  if (Array.isArray(v)) return v.map((x: unknown) => swapAccent(x, accent)) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swapAccent(x, accent)])) as T
  return v
}

/**
 * The look for an outfit, with the theme accent filled in. A missing id, one
 * no longer in the catalogue, or one from another slot wears that slot's default.
 */
export function resolveLook(outfit: Partial<Outfit>, accent: string): Look {
  const pick = <S extends Slot>(slot: S): Look[S] => {
    const chosen = itemById(outfit[slot] ?? '')
    const item = chosen?.slot === slot ? chosen : itemById(DEFAULT_OUTFIT[slot])!
    return swapAccent(item.look as Look[S], accent)
  }
  return Object.fromEntries(SLOTS.map((s) => [s, pick(s)])) as unknown as Look
}
