// What the rider wears on the road, as data both riders draw from: the 2D
// ride-along cyclist and the 3D one. Each piece names a shape or a pattern
// and its colours; the renderers know how to draw every shape and pattern, so
// the two can't drift apart. Colours are #rrggbb, or ACCENT for the theme's
// accent (today's jersey), swapped in by resolveLook.

export type Slot = 'helmet' | 'jersey' | 'pants' | 'bike'
export const SLOTS: readonly Slot[] = ['helmet', 'jersey', 'pants', 'bike']

/** Stands for the theme accent until resolveLook swaps it for a colour. */
export const ACCENT = 'accent'

/** The rider's skin, the same on both riders (not part of the wardrobe). */
export const SKIN = '#efb98f'
/** Mitts, the same with every kit (bare hands under armour). */
export const GLOVES = '#17191e'

export interface HelmetLook {
  shape: 'road' | 'aero' | 'leather' | 'visor' | 'crested'
  shell: string
  /** The stripe on a road helmet, the straps on a leather one, the visor's lens, the crested helm's rims. */
  trim: string
  /** The crested helm's plume, front to back over the top. */
  crest?: string
  /** Dots of the trim colour all over the shell. */
  dots?: boolean
}

export interface JerseyLook {
  /** cuirass is a bronze breastplate, sculpted like a chest, with bare arms. */
  pattern: 'plain' | 'band' | 'hoops' | 'sash' | 'dots' | 'lanes' | 'cuirass'
  base: string
  /** The pattern's colours, in order (lanes use four: top to bottom, like the track). */
  trim: readonly string[]
  /** A cape from the shoulders, streaming behind. */
  cape?: string
}

export interface PantsLook {
  /** bibs stop above the knee; tights reach the ankle; warmers cover the knee; knickers stop below it, over long socks; greaves are bronze shin guards. */
  pattern: 'bibs' | 'panel' | 'tights' | 'knickers' | 'warmers' | 'greaves'
  base: string
  /** The side panel, the argyle on knicker socks, the greaves' bronze. */
  trim: string
  socks: string
}

export interface BikeLook {
  frame: 'road' | 'steel' | 'aero' | 'track' | 'tt' | 'gravel' | 'chariot'
  colour: string
  /** Lugs, decals, the chariot's bronze. */
  trim: string
  wheels: 'spoked' | 'deep' | 'disc'
  /** The spokes' colour, when they aren't the usual steel. */
  spokes?: string
}

export interface Look {
  helmet: HelmetLook
  jersey: JerseyLook
  pants: PantsLook
  bike: BikeLook
}

export type LookOf<S extends Slot> = Look[S]
