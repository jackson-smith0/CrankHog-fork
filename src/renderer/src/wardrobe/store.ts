import { createStore, useStore } from 'zustand'
import { BRAND_COLORS } from '@shared/brand'
import { CATALOG, computeUnlocks, DEFAULT_OUTFIT, resolveLook, type Look, type Outfit, type Unlocks } from '@core/wardrobe'
import type { UnlockData } from './unlock-data'

// The rider's wardrobe as the app sees it right now: what's open, what they
// wear, and how many unlocks they haven't looked at yet. Kept up to date by
// <WardrobeSync /> at the root; the ride views read `look` (the Pixel Road
// every frame, so it never waits on React).

/** The accent an item that asks for one takes: Stayer Blue, the Pixel Road rider's own jersey. */
export const WARDROBE_ACCENT = BRAND_COLORS.stayer

export interface WardrobeState {
  /** Null until the database has been read. */
  data: UnlockData | null
  unlocks: Unlocks
  worn: Outfit
  look: Look
  /** Unlocked items, free ones aside, the rider hasn't seen on the Wardrobe page. */
  fresh: readonly string[]
}

const FREE = new Set(CATALOG.filter((i) => i.unlock.kind === 'free').map((i) => i.id))

export const freshUnlocks = (unlocks: Unlocks, seen: readonly string[]): string[] =>
  CATALOG.filter((i) => unlocks.unlocked.has(i.id) && !FREE.has(i.id) && !seen.includes(i.id)).map((i) => i.id)

const START_UNLOCKS = computeUnlocks({ rides: [], achievements: new Set(), journeysFinished: 0, secrets: [] })

export const wardrobeStore = createStore<WardrobeState>(() => ({
  data: null,
  unlocks: START_UNLOCKS,
  worn: DEFAULT_OUTFIT,
  look: resolveLook(DEFAULT_OUTFIT, WARDROBE_ACCENT),
  fresh: [],
}))

export function useWardrobe<T>(selector: (s: WardrobeState) => T): T {
  return useStore(wardrobeStore, selector)
}
