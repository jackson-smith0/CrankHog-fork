// The climbs on a journey course, for timing them on a ride and counting them
// in the awards. Every summit milestone is a named climb; the rest are found in
// the road's elevation: at least 100 m gained at 3 % or more over a kilometre
// or longer. Ids come from the course data alone (where the climb starts and
// ends, in hundreds of metres), so a course always gives the same ids and a
// time ridden today still matches the same climb in a later version.
//
// The elevation read is the course's own points (the shipped data's samples,
// or an imported route's), resampled every 50 m and smoothed over 300 m here,
// not the ride profile's smoothing in course.ts, so a change to how rides feel
// the road never moves a climb or renames its id.
import { fillElevation, gridDistances } from '../routes/smooth'
import type { JourneyCourse, Milestone } from './course'

export interface Climb {
  /** Stable for the course: "s<top>" for a summit, "c<foot>-<top>" for one found in the road (hundreds of metres). */
  id: string
  name: string
  /** The foot and the top, course metres. */
  fromM: number
  toM: number
  gainM: number
  avgGradePct: number
}

const STEP_M = 50
/** Samples each side of the moving average: ±150 m. */
const SMOOTH_HALF = 3
const MIN_GAIN_M = 100
const MIN_LENGTH_M = 1000
const MIN_GRADE = 0.03
/**
 * Steeper than this on average, over a kilometre or more, is the elevation data's hillside (a road cut into a
 * slope, a tunnel under a ridge), not a road: Paris → Rome has 400 m in 1.5 km near the Fréjus. The steepest
 * roads people race up average about 13 % (the Angliru's last 6 km).
 */
const MAX_GRADE = 0.14
/** Road rising at least this much (between two samples) is climbing. */
const CLIMBING = 0.01
/** A break in the climbing no longer than this, losing no more than DIP_M, is part of the climb. */
const GAP_M = 1000
const DIP_M = 30
/** An approach or a summit plateau gentler than the climbs we count, over TRIM_M, isn't part of the climb. */
const TRIM_M = 500
const TRIM_GRADE = MIN_GRADE
/** A summit's foot is the lowest point this far before it, at most. */
const SUMMIT_FOOT_M = 30_000
/** An unnamed climb takes the name of a milestone this close past its top. */
const NAME_AHEAD_M = 5000
/** A milestone a little short of the top (placed on the nearest road vertex) still counts as the one it climbs to. */
const NAME_BEHIND_M = 250

interface Profile {
  d: Float64Array
  e: Float64Array
}

/** The course's elevation every STEP_M metres, smoothed a little; null when there's no road to speak of. */
function profileOf(course: JourneyCourse): Profile | null {
  const pts = course.route.points
  const total = course.lengthM
  if (pts.length < 2 || !(total > STEP_M)) return null
  const filled = fillElevation(pts)
  const d = gridDistances(total, STEP_M)
  const raw = new Float64Array(d.length)
  let j = 0
  for (let k = 0; k < d.length; k++) {
    const x = d[k]!
    while (j < pts.length - 2 && pts[j + 1]!.distM <= x) j++
    const d0 = pts[j]!.distM
    const d1 = pts[j + 1]!.distM
    const f = d1 > d0 ? Math.min(1, Math.max(0, (x - d0) / (d1 - d0))) : 0
    raw[k] = filled[j]! + (filled[j + 1]! - filled[j]!) * f
  }
  const e = new Float64Array(d.length)
  for (let k = 0; k < d.length; k++) {
    const a = Math.max(0, k - SMOOTH_HALF)
    const b = Math.min(d.length - 1, k + SMOOTH_HALF)
    let s = 0
    for (let i = a; i <= b; i++) s += raw[i]!
    e[k] = s / (b - a + 1)
  }
  return { d, e }
}

/** The smoothed elevation at a course metre. */
function eleAt(p: Profile, m: number): number {
  const k = Math.min(p.d.length - 1, Math.max(0, Math.floor(m / STEP_M)))
  const k1 = Math.min(p.d.length - 1, k + 1)
  const span = p.d[k1]! - p.d[k]!
  return span > 0 ? p.e[k]! + ((p.e[k1]! - p.e[k]!) * (m - p.d[k]!)) / span : p.e[k]!
}

function argMin(e: Float64Array, a: number, b: number): number {
  let best = a
  for (let i = a + 1; i <= b; i++) if (e[i]! < e[best]!) best = i
  return best
}

function argMax(e: Float64Array, a: number, b: number): number {
  let best = a
  for (let i = a + 1; i <= b; i++) if (e[i]! >= e[best]!) best = i
  return best
}

/**
 * Rises in the road, as [foot, top] sample indices: runs of climbing road, joined across a break that's short and
 * shallow (a dip, a flat bit), and split by a long one, even a flat one.
 */
function rises(p: Profile): [number, number][] {
  const { d, e } = p
  const out: [number, number][] = []
  let start = -1
  let last = -1
  let peak = 0
  const end = () => {
    out.push([start, argMax(e, start, last)])
    start = -1
  }
  for (let k = 0; k < e.length - 1; k++) {
    if ((e[k + 1]! - e[k]!) / (d[k + 1]! - d[k]!) >= CLIMBING) {
      if (start < 0) {
        start = k
        peak = e[k]!
      }
      last = k + 1
      peak = Math.max(peak, e[last]!)
      continue
    }
    if (start >= 0 && (d[k + 1]! - d[last]! > GAP_M || peak - e[k + 1]! > DIP_M)) end()
  }
  if (start >= 0) end()
  return out
}

/** Leaves off a gentle approach and a flat top, so the climb is where the road really goes up. */
function trimmed(p: Profile, [s0, t0]: [number, number]): [number, number] {
  const { d, e } = p
  const n = Math.round(TRIM_M / STEP_M)
  let s = s0
  let t = t0
  while (s + n <= t && (e[s + n]! - e[s]!) / (d[s + n]! - d[s]!) < TRIM_GRADE) s++
  while (t - n >= s && (e[t]! - e[t - n]!) / (d[t]! - d[t - n]!) < TRIM_GRADE) t--
  return [s, t]
}

const round1 = (v: number) => Math.round(v * 10) / 10

function climb(id: string, name: string, fromM: number, toM: number, gainM: number): Climb {
  return { id, name, fromM: Math.round(fromM), toM: Math.round(toM), gainM: Math.round(gainM), avgGradePct: round1((gainM / (toM - fromM)) * 100) }
}

/** Each summit: up from the lowest point in the 30 km before it, but not from before the summit behind it. */
function summitClimbs(course: JourneyCourse, p: Profile): Climb[] {
  const out: Climb[] = []
  let prevTop = 0
  for (const m of course.milestones) {
    if (m.kind !== 'summit') continue
    const top = Math.min(course.lengthM, m.atM)
    const from = Math.max(0, top - SUMMIT_FOOT_M, prevTop)
    prevTop = Math.max(prevTop, top)
    const a = Math.min(p.d.length - 1, Math.ceil(from / STEP_M))
    const b = Math.min(p.d.length - 1, Math.floor(top / STEP_M))
    if (b <= a) continue
    const foot = argMin(p.e, a, b)
    const fromM = p.d[foot]!
    const gain = eleAt(p, top) - p.e[foot]!
    // a summit with no road up to it (the course starts on top) isn't a climb
    if (!(top - fromM >= STEP_M * 2) || !(gain >= 1)) continue
    out.push(climb(`s${Math.round(top / 100)}`, m.name, fromM, top, gain))
  }
  return out
}

/** The milestone an unnamed climb is named for: the next one past its top, if it's close (Halfway isn't a place). */
function milestoneAhead(milestones: readonly Milestone[], toM: number): number {
  for (let i = 0; i < milestones.length; i++) {
    const m = milestones[i]!
    if (m.kind === 'halfway' || m.atM < toM - NAME_BEHIND_M) continue
    return m.atM <= toM + NAME_AHEAD_M ? i : -1
  }
  return -1
}

/** The course's climbs, in order along it. Named for their summit, the place they climb to, or the course. */
export function climbsOf(course: JourneyCourse): Climb[] {
  const p = profileOf(course)
  if (!p) return []
  const named = summitClimbs(course, p)
  const overlapsNamed = (fromM: number, toM: number) => named.some((c) => fromM < c.toM && c.fromM < toM)

  const found: { fromM: number; toM: number; gain: number }[] = []
  for (const r of rises(p)) {
    const [s, t] = trimmed(p, r)
    if (t <= s) continue
    const fromM = p.d[s]!
    const toM = p.d[t]!
    const gain = p.e[t]! - p.e[s]!
    const len = toM - fromM
    if (gain < MIN_GAIN_M || len < MIN_LENGTH_M || gain / len < MIN_GRADE || gain / len > MAX_GRADE) continue
    if (overlapsNamed(fromM, toM)) continue
    found.push({ fromM, toM, gain })
  }

  // two climbs heading for one place: the nearer one is its climb
  const target = found.map((f) => milestoneAhead(course.milestones, f.toM))
  const owner = new Map<number, number>()
  target.forEach((m, i) => m >= 0 && owner.set(m, i))
  let n = 0
  const unnamed = found.map((f, i) => {
    const m = target[i]!
    const name = m >= 0 && owner.get(m) === i ? `Climb to ${course.milestones[m]!.name}` : `${course.name} climb ${++n}`
    return climb(`c${Math.round(f.fromM / 100)}-${Math.round(f.toM / 100)}`, name, f.fromM, f.toM, f.gain)
  })

  return [...named, ...unnamed].sort((a, b) => a.fromM - b.fromM || a.toM - b.toM)
}
