/**
 * How far ↑/↓ (and the on-screen − / +) move a virtual slope, in percent; Shift takes the big step.
 * Small enough to matter on a single-speed setup (a Zwift Cog), where 0.2 % is roughly 10 W.
 */
export const SLOPE_STEP = { small: 0.2, big: 0.5 } as const
