// Works out a rider's trophy case from their own History: which awards they
// hold, at which tier, since when, and how far they are from the next step.
// Pure: the renderer gathers the inputs (src/renderer/src/community/awards-data.ts).
// Only real rides count; the renderer leaves simulated ones out.
import type { RideExtras } from '../community/extras'
import {
  AWARDS,
  CHALLENGE_GOALS,
  awardDef,
  challengeAwardId,
  journeyAwardId,
  type AwardDef,
  type ChallengeGoalKind,
} from './catalog'

const DAY = 86_400_000

export interface AwardRide {
  id: string
  startedAt: number
  endedAt: number
  movingS: number
  distanceM: number
  climbM: number | null
  kj: number
  tss: number | null
  kind: 'free' | 'workout' | 'route' | 'ftp-test'
  mmp: readonly { durationS: number; watts: number }[]
  vi: number | null
  decouplingPct: number | null
  avgCadence: number | null
  /** Minutes east of UTC where the ride was; the input's offset otherwise. */
  utcOffsetMin?: number
  extras?: RideExtras
  /** A workout the rider's training levels rated too hard for now, finished. */
  tooHard?: boolean
}

export interface AwardActivity {
  startedAt: number
  group: 'run' | 'swim' | 'other'
  distanceM: number
  movingS: number
  /** Minutes east of UTC where it was; the input's offset otherwise. */
  utcOffsetMin?: number
}

export interface AwardJourney {
  courseId: string
  name: string
  kind: 'drop' | 'grand' | 'route'
  finishedAt: number | null
  /** Milestones passed, each with when (a summit is marked). `key` tells two apart on one course. */
  stamps: readonly { key: string; at: number; summit: boolean }[]
}

/** A planned session that has passed, and whether a ride or activity did it. */
export interface AwardPlanned {
  at: number
  done: boolean
  planId?: string
}

/** What the cloud counts (social awards). */
export interface AwardSocial {
  kudosGiven: number
  kudosReceived: number
  recruits: number
  duelsWon: number
  hillsHeld: number
}

export interface AwardInput {
  now: number
  rides: readonly AwardRide[]
  ftp: readonly { date: number; ftpW: number; weightKg?: number }[]
  weightKg: number
  activities?: readonly AwardActivity[]
  journeys?: readonly AwardJourney[]
  planned?: readonly AwardPlanned[]
  social?: AwardSocial | null
  /** When each social step was first seen ('kudos-cannon#2'), so it keeps its date. */
  seen?: Readonly<Record<string, number>>
  /** Minutes east of UTC, for anything without its own. */
  offsetMin: number
}

export interface AwardStatus {
  def: AwardDef
  /** The highest tier held; 0 when not earned. A single award earned is tier 1. */
  tier: number
  /** When the highest tier was reached. */
  at: number | null
  /** When each tier was reached (null until it is). */
  steps: (number | null)[]
  /** A journey's name, for journey awards. */
  label?: string
  /** Towards the next tier (or the award itself); null once there's nothing more. */
  progress: { value: number; target: number } | null
}

/** An award as the profile card carries it to friends. */
export interface EarnedAward {
  id: string
  tier: number
  at: number
  label?: string
}

// ---- helpers ------------------------------------------------------------------------

interface Local {
  day: number
  /** 0 = Sunday. */
  weekday: number
  year: number
  month: number
  date: number
  hour: number
}

function local(t: number, offsetMin: number): Local {
  const d = new Date(t + offsetMin * 60_000)
  return { day: Math.floor((t + offsetMin * 60_000) / DAY), weekday: d.getUTCDay(), year: d.getUTCFullYear(), month: d.getUTCMonth(), date: d.getUTCDate(), hour: d.getUTCHours() }
}

/** Monday-based week number: day 0 (1 January 1970) was a Thursday. */
const weekOf = (day: number) => Math.floor((day + 3) / 7)
const monthKey = (l: Local) => `${l.year}-${String(l.month + 1).padStart(2, '0')}`

/** Steps reached by a running total over dated events (sorted), and progress to the next. */
function totals(events: readonly { at: number; v: number }[], tiers: readonly number[]): Pick<AwardStatus, 'steps' | 'progress'> {
  const steps: (number | null)[] = tiers.map(() => null)
  let sum = 0
  for (const e of events) {
    sum += e.v
    tiers.forEach((t, i) => {
      if (steps[i] === null && sum >= t) steps[i] = e.at
    })
  }
  const next = tiers.find((t, i) => steps[i] === null)
  return { steps, progress: next === undefined ? null : { value: sum, target: next } }
}

/** Steps reached by a value that rises over time (best so far), and progress to the next. */
function peaks(events: readonly { at: number; v: number }[], tiers: readonly number[]): Pick<AwardStatus, 'steps' | 'progress'> {
  const steps: (number | null)[] = tiers.map(() => null)
  let best = 0
  for (const e of events) {
    best = Math.max(best, e.v)
    tiers.forEach((t, i) => {
      if (steps[i] === null && e.v >= t) steps[i] = e.at
    })
  }
  const next = tiers.find((t, i) => steps[i] === null)
  return { steps, progress: next === undefined ? null : { value: best, target: next } }
}

const single = (at: number | null | undefined): Pick<AwardStatus, 'steps' | 'progress'> => ({ steps: [at ?? null], progress: null })
const firstAt = <T extends { startedAt: number }>(xs: readonly T[], test: (x: T) => boolean) => xs.find(test)?.startedAt ?? null

/** The longest run of consecutive numbers ending at each element, and when a run first reached each tier. */
function runs(keys: readonly { k: number; at: number }[], step: number, tiers: readonly number[]): Pick<AwardStatus, 'steps' | 'progress'> {
  const steps: (number | null)[] = tiers.map(() => null)
  let run = 0
  let prev: number | null = null
  let best = 0
  for (const { k, at } of keys) {
    if (prev !== null && k === prev) continue
    run = prev !== null && k === prev + step ? run + 1 : 1
    prev = k
    best = Math.max(best, run)
    tiers.forEach((t, i) => {
      if (steps[i] === null && run >= t) steps[i] = at
    })
  }
  const next = tiers.find((t, i) => steps[i] === null)
  return { steps, progress: next === undefined ? null : { value: best, target: next } }
}

function ridesInAWeek(rides: readonly AwardRide[], n: number): Pick<AwardStatus, 'steps' | 'progress'> {
  let lo = 0
  let most = 0
  for (let hi = 0; hi < rides.length; hi++) {
    while (rides[hi]!.startedAt - rides[lo]!.startedAt >= 7 * DAY) lo++
    most = Math.max(most, hi - lo + 1)
    if (hi - lo + 1 >= n) return { steps: [rides[hi]!.startedAt], progress: null }
  }
  return { steps: [null], progress: { value: most, target: n } }
}

// ---- the evaluation --------------------------------------------------------------------

type Computed = Pick<AwardStatus, 'steps' | 'progress'> & { label?: string }

export function evaluateAwards(input: AwardInput): AwardStatus[] {
  const rides = [...input.rides].sort((a, b) => a.startedAt - b.startedAt)
  const acts = [...(input.activities ?? [])].sort((a, b) => a.startedAt - b.startedAt)
  const ftp = [...input.ftp].sort((a, b) => a.date - b.date)
  // each ride and activity at its own offset, so a summer ride isn't read an hour out in winter
  const off = (r: { utcOffsetMin?: number }) => r.utcOffsetMin ?? input.offsetMin
  const lr = rides.map((r) => ({ r, l: local(r.startedAt, off(r)) }))
  const best5 = (r: AwardRide) => r.mmp.find((m) => m.durationS === 5)?.watts ?? 0

  const out = new Map<string, Computed>()
  const set = (id: string, c: Computed) => out.set(id, c)

  // milestones
  set('first-ride', single(rides[0]?.startedAt))
  set('rides', totals(rides.map((r) => ({ at: r.startedAt, v: 1 })), tiersOf('rides')))
  set('distance', totals(rides.map((r) => ({ at: r.startedAt, v: r.distanceM })), tiersOf('distance')))
  set('climbing', totals(rides.map((r) => ({ at: r.startedAt, v: r.climbM ?? 0 })), tiersOf('climbing')))
  set('hours', totals(rides.map((r) => ({ at: r.startedAt, v: r.movingS })), tiersOf('hours')))
  set('work', totals(rides.map((r) => ({ at: r.startedAt, v: r.kj })), tiersOf('work')))
  set('two-hours', single(firstAt(rides, (r) => r.movingS >= 7200)))
  set('century', single(firstAt(rides, (r) => r.distanceM >= 160_934)))
  set('kj-1000', single(firstAt(rides, (r) => r.kj >= 1000)))
  set('tss-100', single(firstAt(rides, (r) => (r.tss ?? 0) >= 100)))

  // consistency
  set('week-3', ridesInAWeek(rides, 3))
  set('week-5', ridesInAWeek(rides, 5))
  set('week-streak', runs(lr.map(({ r, l }) => ({ k: weekOf(l.day), at: r.startedAt })), 1, tiersOf('week-streak')))
  set('mondays', runs(lr.filter(({ l }) => l.weekday === 1).map(({ r, l }) => ({ k: l.day, at: r.startedAt })), 7, tiersOf('mondays')))
  set('plan-keeper', planKeeper(input.planned ?? [], input.now))
  set('calendar-slayer', calendarSlayer(input.planned ?? [], input.now))
  set('workout', single(firstAt(rides, (r) => r.kind === 'workout')))

  // performance
  set('ftp-test', single(firstAt(rides, (r) => r.kind === 'ftp-test')))
  set('ftp-up', single(ftp.find((f, i) => i > 0 && f.ftpW > ftp[i - 1]!.ftpW)?.date))
  const base = ftp[0]?.ftpW
  set('ftp-gain', peaks(base ? ftp.slice(1).map((f) => ({ at: f.date, v: (f.ftpW / base - 1) * 100 })) : [], tiersOf('ftp-gain')))
  set('wkg', peaks(ftp.map((f) => ({ at: f.date, v: f.ftpW / (f.weightKg ?? input.weightKg) })).filter((e) => Number.isFinite(e.v)), tiersOf('wkg')))
  set('sprint-1000', single(firstAt(rides, (r) => best5(r) >= 1000)))
  set('metronome', single(firstAt(rides, (r) => r.movingS >= 3600 && r.vi !== null && r.vi > 0 && r.vi <= 1.02)))
  set('diesel', single(firstAt(rides, (r) => r.movingS >= 7200 && r.decouplingPct !== null && Math.abs(r.decouplingPct) < 5)))
  set('too-hard', single(firstAt(rides, (r) => r.tooHard === true)))
  set('spinner', single(firstAt(rides, (r) => r.movingS >= 1800 && (r.avgCadence ?? 0) >= 100)))

  // journeys
  const journeys = input.journeys ?? []
  const finished = (kind: AwardJourney['kind']) => {
    const firsts = new Map<string, number>()
    for (const j of journeys) if (j.kind === kind && j.finishedAt !== null) firsts.set(j.courseId, Math.min(firsts.get(j.courseId) ?? Infinity, j.finishedAt))
    return [...firsts.values()].sort((a, b) => a - b).map((at) => ({ at, v: 1 }))
  }
  set('drops', totals(finished('drop'), tiersOf('drops')))
  set('grand', totals(finished('grand'), tiersOf('grand')))
  const stamps = new Map<string, { at: number; summit: boolean }>()
  for (const j of journeys) {
    if (j.kind === 'route') continue
    for (const s of j.stamps) {
      const k = `${j.courseId}:${s.key}`
      const had = stamps.get(k)
      if (!had || s.at < had.at) stamps.set(k, { at: s.at, summit: s.summit })
    }
  }
  const stampList = [...stamps.values()].sort((a, b) => a.at - b.at)
  set('stamps', totals(stampList.map((s) => ({ at: s.at, v: 1 })), tiersOf('stamps')))
  set('summits', totals(stampList.filter((s) => s.summit).map((s) => ({ at: s.at, v: 1 })), tiersOf('summits')))
  set('bridges', totals(rides.map((r) => ({ at: r.startedAt, v: r.extras?.bridges ?? 0 })), tiersOf('bridges')))
  const journeyFirsts = new Map<string, { at: number; name: string }>()
  for (const j of journeys) {
    if (j.kind === 'route' || j.finishedAt === null) continue
    const had = journeyFirsts.get(j.courseId)
    if (!had || j.finishedAt < had.at) journeyFirsts.set(j.courseId, { at: j.finishedAt, name: j.name })
  }
  for (const [courseId, f] of journeyFirsts) set(journeyAwardId(courseId), { ...single(f.at), label: f.name })

  // Sir Loin
  const raced = rides.filter((r) => r.extras?.hog && r.extras.hog.seconds >= 1200)
  set('sir-loin', totals(raced.filter((r) => r.extras!.hog!.lead === 'you').map((r) => ({ at: r.startedAt, v: 1 })), tiersOf('sir-loin')))
  set('lunch-break', single(firstAt(rides, (r) => r.extras?.hog?.waited === true)))
  set('dead-heat', single(firstAt(raced, (r) => Math.abs(r.extras!.hog!.gapM) <= 5)))

  // monthly challenge goals, from the rider's own rides
  const months = new Map<string, Record<ChallengeGoalKind, number> & { at: Partial<Record<ChallengeGoalKind, number>> }>()
  for (const { r, l } of lr) {
    const key = monthKey(l)
    const m = months.get(key) ?? { distance: 0, time: 0, climb: 0, at: {} }
    const add: Record<ChallengeGoalKind, number> = { distance: r.distanceM, time: r.movingS, climb: r.climbM ?? 0 }
    for (const kind of Object.keys(CHALLENGE_GOALS) as ChallengeGoalKind[]) {
      m[kind] += add[kind]
      if (m.at[kind] === undefined && m[kind] >= CHALLENGE_GOALS[kind]) m.at[kind] = r.startedAt
    }
    months.set(key, m)
  }
  let crown: number | null = null
  for (const [key, m] of months) {
    for (const kind of Object.keys(CHALLENGE_GOALS) as ChallengeGoalKind[]) if (m.at[kind] !== undefined) set(challengeAwardId(key, kind), single(m.at[kind]))
    if (m.at.distance !== undefined && m.at.time !== undefined && m.at.climb !== undefined) {
      const at = Math.max(m.at.distance, m.at.time, m.at.climb)
      crown = crown === null ? at : Math.min(crown, at)
    }
  }
  set('triple-crown', single(crown))

  // friends: counts from the cloud, dated by when this device first saw each step
  const social = input.social
  const seen = input.seen ?? {}
  const counted = (id: string, value: number | undefined): Computed => {
    const tiers = tiersOf(id)
    if (value === undefined) return { steps: tiers.map(() => null), progress: null }
    const steps = tiers.map((t, i) => (value >= t ? (seen[`${id}#${i + 1}`] ?? input.now) : null))
    const next = tiers.find((t) => value < t)
    return { steps, progress: next === undefined ? null : { value, target: next } }
  }
  set('kudos-cannon', counted('kudos-cannon', social?.kudosGiven))
  set('crowd-favourite', counted('crowd-favourite', social?.kudosReceived))
  set('recruiter', counted('recruiter', social?.recruits))
  set('duelist', counted('duelist', social?.duelsWon))
  set('hill-holder', counted('hill-holder', social?.hillsHeld))

  // multisport
  const runDays = new Map<number, number>()
  for (const a of acts) if (a.group === 'run') {
    const d = local(a.startedAt, off(a)).day
    runDays.set(d, Math.min(runDays.get(d) ?? Infinity, a.startedAt))
  }
  let brick: number | null = null
  for (const { r, l } of lr) {
    const run = runDays.get(l.day)
    if (run !== undefined) {
      const at = Math.max(run, r.startedAt)
      brick = brick === null ? at : Math.min(brick, at)
    }
  }
  set('brick', single(brick))
  const weeks = new Map<number, { ride?: number; run?: number; swim?: number }>()
  const mark = (t: number, what: 'ride' | 'run' | 'swim', offsetMin: number) => {
    const w = weekOf(local(t, offsetMin).day)
    const e = weeks.get(w) ?? {}
    e[what] = Math.min(e[what] ?? Infinity, t)
    weeks.set(w, e)
  }
  for (const r of rides) mark(r.startedAt, 'ride', off(r))
  for (const a of acts) if (a.group !== 'other') mark(a.startedAt, a.group, off(a))
  let tri: number | null = null
  for (const e of weeks.values()) {
    if (e.ride !== undefined && e.run !== undefined && e.swim !== undefined) {
      const at = Math.max(e.ride, e.run, e.swim)
      tri = tri === null ? at : Math.min(tri, at)
    }
  }
  set('tri-week', single(tri))
  set('fish', totals(acts.filter((a) => a.group === 'swim').map((a) => ({ at: a.startedAt, v: a.distanceM })), tiersOf('fish')))
  set('runner', totals(acts.filter((a) => a.group === 'run').map((a) => ({ at: a.startedAt, v: a.distanceM })), tiersOf('runner')))

  // odd hours
  set('early-bird', single(lr.find(({ l }) => l.hour >= 3 && l.hour < 6)?.r.startedAt))
  set('night-owl', single(lr.find(({ l }) => l.hour >= 21)?.r.startedAt))
  set('christmas', single(lr.find(({ l }) => l.month === 11 && l.date === 25)?.r.startedAt))
  set('new-year', single(lr.find(({ l }) => l.month === 0 && l.date === 1)?.r.startedAt))
  set('friday-13', single(lr.find(({ l }) => l.weekday === 5 && l.date === 13)?.r.startedAt))
  const first = rides[0]?.startedAt
  set('anniversary', first === undefined ? { steps: tiersOf('anniversary').map(() => null), progress: { value: 0, target: 1 } } : anniversary(rides, first, input.now))

  // secret
  set('midnight', single(lr.find(({ r, l }) => r.endedAt - r.startedAt < DAY && local(r.endedAt, off(r)).day !== l.day)?.r.startedAt))
  set('leap-day', single(lr.find(({ l }) => l.month === 1 && l.date === 29)?.r.startedAt))

  // fixed awards in catalogue order, then journeys and challenge months by date
  const statuses: AwardStatus[] = []
  for (const def of AWARDS) statuses.push(status(def, out.get(def.id)))
  const made = [...out.entries()].filter(([id]) => id.startsWith('journey:') || id.startsWith('challenge:'))
  made.sort((a, b) => (a[1].steps[0] ?? 0) - (b[1].steps[0] ?? 0))
  for (const [id, c] of made) {
    const def = awardDef(id, c.label)
    if (def) statuses.push(status(def, c))
  }
  return statuses
}

function tiersOf(id: string): readonly number[] {
  return AWARDS.find((a) => a.id === id)?.tiers ?? [1]
}

function status(def: AwardDef, c: Computed | undefined): AwardStatus {
  const steps = c?.steps ?? (def.tiers ? def.tiers.map(() => null) : [null])
  let tier = 0
  steps.forEach((s, i) => {
    if (s !== null) tier = i + 1
  })
  return { def, tier, at: tier > 0 ? steps[tier - 1]! : null, steps, ...(c?.label ? { label: c.label } : {}), progress: tier === steps.length ? null : (c?.progress ?? null) }
}

function planKeeper(planned: readonly AwardPlanned[], now: number): Computed {
  const past = planned.filter((p) => p.at < now).sort((a, b) => a.at - b.at)
  let bestRatio = 0
  for (let i = 0; i < past.length; i++) {
    const end = past[i]!.at
    const win = past.filter((p) => p.at > end - 28 * DAY && p.at <= end)
    if (win.length < 8) continue
    const ratio = win.filter((p) => p.done).length / win.length
    bestRatio = Math.max(bestRatio, ratio)
    if (ratio >= 0.9) return single(end)
  }
  return { steps: [null], progress: { value: Math.round(bestRatio * 100), target: 90 } }
}

function calendarSlayer(planned: readonly AwardPlanned[], now: number): Computed {
  const plans = new Map<string, AwardPlanned[]>()
  for (const p of planned) if (p.planId) plans.set(p.planId, [...(plans.get(p.planId) ?? []), p])
  let at: number | null = null
  for (const sessions of plans.values()) {
    const last = Math.max(...sessions.map((s) => s.at))
    if (last >= now || sessions.length < 8) continue
    if (sessions.filter((s) => s.done).length / sessions.length >= 0.9) at = at === null ? last : Math.min(at, last)
  }
  return single(at)
}

function anniversary(rides: readonly AwardRide[], first: number, now: number): Computed {
  const tiers = tiersOf('anniversary')
  const year = 365.2425 * DAY
  const steps = tiers.map((n) => rides.find((r) => r.startedAt >= first + n * year)?.startedAt ?? null)
  const next = tiers.find((n, i) => steps[i] === null)
  return { steps, progress: next === undefined ? null : { value: Math.floor((now - first) / year), target: next } }
}

/** What the profile card carries: earned awards only, highest tier each. */
export function earnedAwards(statuses: readonly AwardStatus[]): EarnedAward[] {
  return statuses.filter((s) => s.tier > 0 && s.at !== null).map((s) => ({ id: s.def.id, tier: s.tier, at: s.at!, ...(s.label ? { label: s.label } : {}) }))
}

/** Social steps held now that `seen` has no date for yet: save these so each keeps its first-seen date. */
export function newlySeen(statuses: readonly AwardStatus[], seen: Readonly<Record<string, number>>, now: number): Record<string, number> {
  const add: Record<string, number> = {}
  for (const s of statuses) {
    if (!s.def.social) continue
    s.steps.forEach((at, i) => {
      const key = `${s.def.id}#${i + 1}`
      if (at !== null && seen[key] === undefined) add[key] = now
    })
  }
  return add
}
