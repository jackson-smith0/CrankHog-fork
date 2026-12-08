// A RidePlan drives what the trainer should do over the course of a ride:
// a structured workout, a route, an FTP test, or nothing (free ride).
import type { Desired } from '../control/trainer-controller'
import type { CadenceTarget } from '../workout/model'
import type { RideCommand } from '../../shared/live'
import type { JourneyTick, MilestoneEvent } from '../journeys/types'
import type { RideKind } from './types'

/** What the trainer does while ERG is off (free ride, max effort, FTP-test efforts), or in place of ERG. */
export type ErgOffDesired = { mode: 'sim'; gradePct: number } | { mode: 'resistance'; pct: number }

export interface PlanInput {
  now: number
  /** Moving time in seconds (fractional). */
  movingS: number
  dtS: number
  power: number | null
  cadence: number | null
  hr: number | null
  /** The speed reading (a wheel sensor or the trainer), m/s; null without one. */
  speed?: number | null
  /** The rider's ERG intensity in % (100 = as written). */
  intensityPct?: number
}

/** The step after the current one, for the "Next" preview. */
export interface PlanNext {
  label: string
  durationS: number
  /** Target watts at the start of the step (intensity applied), or null when ERG is off. */
  watts: number | null
  /** Ramps: target watts at the end of the step. */
  endWatts: number | null
  ergOff: boolean
}

/** Interval rescue: the rider is failing a hard interval; offer help instead of a bail. */
export interface RescueOffer {
  key: string
  reason: 'low-power' | 'low-cadence'
  message: string
}

/** Live progress through an FTP-test effort. */
export interface EffortProgress {
  label: string
  elapsedS: number
  remainingS: number
  /** Average power so far (20-min / 8-min) or best minute so far (ramp). */
  avgW: number | null
  /** The pace that would confirm the current FTP. */
  targetW: number | null
  projectedFtpW: number | null
}

export interface PlanTick {
  /** Desired trainer state now; null = leave control to the rider/UI. */
  desired: Desired | null
  /** Target watts to record (ERG target, or the FTP-test pacing target). */
  targetW: number | null
  segmentIndex: number | null
  segmentLabel: string | null
  segmentKind: string | null
  segmentRemainingS: number | null
  segmentElapsedS: number | null
  nextLabel: string | null
  /** Remaining time/distance in the whole plan (null = open-ended). */
  remainingS: number | null
  finished: boolean
  /** Route values (routes only). */
  grade?: number | null
  altitude?: number | null
  speed?: number | null
  /**
   * Routes and journeys: the rider is on a virtual road and rolls on without
   * pedalling (down a hill, or slowing on the flat), so auto-pause waits for
   * `speed` to fall to a crawl.
   */
  freewheels?: boolean
  distanceM?: number | null
  /** Where on a real-world route, degrees (routes only). */
  lat?: number | null
  lon?: number | null
  /** An on-screen / spoken cue that fires now. */
  cue?: string | null
  /** Workouts: position on the (possibly edited) timeline, s. */
  positionS?: number | null
  /** Bumped whenever the plan's timeline changes (extend, rescue rest). */
  timelineRev?: number
  next?: PlanNext | null
  cadence?: CadenceTarget | null
  /** Target range (intensity applied) when the step has one, e.g. 95–105 %. */
  targetRangeW?: [number, number] | null
  /** Set on the one tick that offers interval rescue. */
  rescue?: RescueOffer | null
  /** FTP tests only, during the effort. */
  effort?: EffortProgress | null
  /** Workouts: the rider's level or slope in place of ERG (null = ERG as written). */
  manual?: ErgOffDesired | null
  /** Workouts: the road under the current ERG-off step, with the rider's ↑/↓ applied (null while ERG holds a target). */
  road?: ErgOffDesired | null
  /** Journeys: where on the virtual road the rider is. */
  journey?: JourneyTick | null
  /** Journeys: set on the one tick that passes a milestone. */
  milestone?: MilestoneEvent | null
}

export interface RidePlan {
  readonly kind: RideKind
  readonly name: string
  readonly workoutId?: string
  readonly workoutJson?: string
  tick(input: PlanInput): PlanTick
  /** Workout controls (skip/back/extend). Returns true if handled. */
  command?(cmd: RideCommand, movingS: number): boolean
}

/** The FTP-test effort under way with ERG off (a 20- or 8-minute effort), or null. A ramp test's steps are ERG. */
export function ergOffEffort(tick: Pick<PlanTick, 'effort' | 'road'> | null | undefined): EffortProgress | null {
  return tick?.effort && tick.road ? tick.effort : null
}

/**
 * The target to show against the rider's power, or null. None during an FTP-test effort with ERG off: its `targetW`
 * is the pacing target (the average that would confirm the current FTP), recorded with the ride and shown as the
 * effort's pace, but nothing the trainer holds or the rider is under or over. There the effort's average leads.
 */
export function shownTargetW(tick: Pick<PlanTick, 'targetW' | 'effort' | 'road'> | null | undefined): number | null {
  return !tick || ergOffEffort(tick) ? null : tick.targetW
}

export const IDLE_TICK: PlanTick = {
  desired: null,
  targetW: null,
  segmentIndex: null,
  segmentLabel: null,
  segmentKind: null,
  segmentRemainingS: null,
  segmentElapsedS: null,
  nextLabel: null,
  remainingS: null,
  finished: false,
}

/** Free ride: no plan, the rider controls the trainer from the UI. */
export function freeRidePlan(name = 'Free ride'): RidePlan {
  return { kind: 'free', name, tick: () => IDLE_TICK }
}
