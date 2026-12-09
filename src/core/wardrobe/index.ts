// The rider's wardrobe: what there is to wear on the road, how each piece is
// earned, and the look both the 2D and the 3D rider draw from.
export { CATALOG, itemById, itemsFor, type WardrobeItem } from './catalog'
export { EARLY_COLOURS } from './colours'
export { ACCENT, GLOVES, SKIN, SLOTS, type BikeLook, type HelmetLook, type JerseyLook, type Look, type LookOf, type PantsLook, type Slot } from './look'
export { DEFAULT_OUTFIT, resolveLook, type Outfit } from './outfit'
export type { Unlock } from './unlock'
export { progressLabel, unlockLabel } from './unlock-label'
export { inscribes, keyMatcher, ROMAN_SECRET } from './secret'
export { computeUnlocks, newlyUnlocked, wornOutfit, type Progress, type UnlockInput, type UnlockRide, type Unlocks } from './unlocks'
