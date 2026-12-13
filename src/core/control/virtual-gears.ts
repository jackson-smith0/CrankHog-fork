// Virtual gears on any FTMS trainer in SIM mode.
//
// A trainer with one physical gear (a Zwift Cog, or a bike left in one gear)
// has its flywheel speed fixed by cadence. A virtual gear says how fast the
// rider would go on the road at that cadence, and so how much power the road
// would ask for. CrankHog gets that power out of the trainer by changing the
// grade it sends: the trainer works out its own resistance from the grade at
// its own speed, so the grade is chosen to make the trainer's power at its
// speed equal the road's power at the virtual speed.
//
// The trainer's resistance model (FTMS Indoor Bike Simulation) is
//   F_t = m·G·(Crr + g′) + Cw·v_t²
// and the road's is the same at the virtual speed v_r = k·v_t, so
//   g′ = k·(Crr + g) − Crr + Cw·v_t²·(k³ − 1) / (m·G)
// where k is the virtual gear over the physical one. FTMS never tells the
// trainer the rider's mass, so the rider's own is the best guess for m.
//
// The physical gear isn't a setting: it is measured, as the trainer's speed
// over what the cadence turns the wheel at in a 1:1 gear. So k follows the
// rider's chainring and cog without asking, and a shift takes effect at once.
import { G } from '../physics/bike'

export const GEAR_COUNT = 24
const LOWEST_RATIO = 0.75
const HIGHEST_RATIO = 5.5

/** Gear ratios (chainring teeth over cog teeth), lowest first, evenly spaced on a log scale. */
export const GEAR_RATIOS: readonly number[] = Array.from({ length: GEAR_COUNT }, (_, i) =>
  Math.round(LOWEST_RATIO * (HIGHEST_RATIO / LOWEST_RATIO) ** (i / (GEAR_COUNT - 1)) * 1000) / 1000,
)

/** Gear 12 of 24: about 2 to 1, 22 km/h at 90 rpm. */
export const DEFAULT_START_GEAR = 12
/** 700×25c. */
export const DEFAULT_WHEEL_CIRC_M = 2.105

/** Below this the cadence is too unsteady to measure the physical gear from. */
const MIN_CADENCE_RPM = 20
const MIN_SPEED_MPS = 1
/** How quickly the measured physical gear follows new readings, s. */
const PHYS_RATIO_TAU_S = 5
/** Readings outside this are a sensor glitch, not a gear. */
const PHYS_RATIO_RANGE = { min: 0.4, max: 8 } as const

export interface GearState {
  /** 1 to GEAR_COUNT. */
  gear: number
  /** The physical gear ratio as measured, or null before the first good reading. */
  physRatio: number | null
  /** When physRatio was last updated, ms. */
  at: number | null
}

export const clampGear = (gear: number): number => Math.max(1, Math.min(GEAR_COUNT, Math.round(Number.isFinite(gear) ? gear : DEFAULT_START_GEAR)))

export const gearRatio = (gear: number): number => GEAR_RATIOS[clampGear(gear) - 1]!

export function initialGearState(startGear = DEFAULT_START_GEAR): GearState {
  return { gear: clampGear(startGear), physRatio: null, at: null }
}

/** One gear harder (+1) or easier (−1), stopping at either end. */
export function shiftGear(state: GearState, dir: 1 | -1): GearState {
  const gear = clampGear(state.gear + dir)
  return gear === state.gear ? state : { ...state, gear }
}

export interface DrivetrainReading {
  now: number
  cadenceRpm: number | null
  /** The trainer's (or wheel sensor's) speed, m/s. */
  speedMps: number | null
  wheelCircM: number
}

/** Updates the measured physical gear from a cadence and speed reading; unusable readings leave it alone. */
export function observeDrivetrain(state: GearState, r: DrivetrainReading): GearState {
  const { cadenceRpm: c, speedMps: v } = r
  if (c === null || v === null || !Number.isFinite(c) || !Number.isFinite(v) || c < MIN_CADENCE_RPM || v < MIN_SPEED_MPS) return state
  if (!(r.wheelCircM > 0)) return state
  const raw = v / ((c / 60) * r.wheelCircM)
  if (raw < PHYS_RATIO_RANGE.min || raw > PHYS_RATIO_RANGE.max) return state
  if (state.physRatio === null || state.at === null) return { ...state, physRatio: raw, at: r.now }
  const dtS = (r.now - state.at) / 1000
  if (!(dtS > 0)) return state
  const alpha = 1 - Math.exp(-dtS / PHYS_RATIO_TAU_S)
  return { ...state, physRatio: state.physRatio + alpha * (raw - state.physRatio), at: r.now }
}

export interface GearedGradeInput {
  /** The road grade the trainer would get without gears (slope scaling applied), %. */
  roadGradePct: number
  gear: number
  /** Measured physical gear; null uses `fallbackRatio`. */
  physRatio: number | null
  /** The gear that feels like the real road when nothing has been measured yet (the start gear's ratio). */
  fallbackRatio: number
  /** The trainer's speed, m/s; null leaves the drag term out. */
  speedMps: number | null
  /** Rider plus bike, kg. */
  massKg: number
  crr: number
  /** Wind resistance coefficient, kg/m (0.5·ρ·CdA), as sent to the trainer. */
  cwKgPerM: number
  /** The grade sent never goes past ±limitPct. */
  limitPct: number
}

/** The grade to send so the trainer feels like the road in the virtual gear, %. */
export function gearedGrade(i: GearedGradeInput): number {
  const phys = i.physRatio !== null && i.physRatio > 0 ? i.physRatio : i.fallbackRatio
  const k = phys > 0 ? gearRatio(i.gear) / phys : 1
  const g = (Number.isFinite(i.roadGradePct) ? i.roadGradePct : 0) / 100
  const v = i.speedMps !== null && Number.isFinite(i.speedMps) ? Math.max(0, i.speedMps) : 0
  const m = i.massKg > 0 ? i.massKg : 83.5
  const geared = k * (i.crr + g) - i.crr + (i.cwKgPerM * v * v * (k ** 3 - 1)) / (m * G)
  const pct = geared * 100
  return Math.max(-i.limitPct, Math.min(i.limitPct, pct))
}
