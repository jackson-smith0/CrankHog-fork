// Things friends do together, worked out in the app: weekly duels and who owes
// whom a coffee, the Monday recap of last week, and Hog of the hill (the
// fastest friend up each journey climb). The cloud sums duel, crew and
// challenge totals (supabase/migrations/*_community_profiles.sql); this file
// decides what they mean.
import type { FeedActivity } from './activity'
import { weekStart, type Rider } from './boards'
import type { HillTime } from './profile-card'

// ---- metrics ---------------------------------------------------------------------------

/** What a duel, crew board or custom challenge counts. */
export type SocialMetric = 'distance' | 'time' | 'climb' | 'kj' | 'tss' | 'rides'
export type DuelMetric = Exclude<SocialMetric, 'rides'>

export const METRIC_LABEL: Record<SocialMetric, string> = {
  distance: 'Distance',
  time: 'Time',
  climb: 'Climbing',
  kj: 'Work',
  tss: 'Training load',
  rides: 'Rides',
}

/** Reactions beside kudos on a ride (drawn with Lucide icons and Sir Loin, never emoji). */
export const REACTION_KINDS = ['fire', 'strong', 'chapeau', 'hog'] as const
export type ReactionKind = (typeof REACTION_KINDS)[number]
export const REACTION_LABEL: Record<ReactionKind, string> = { fire: 'On fire', strong: 'Strong', chapeau: 'Chapeau', hog: 'Hog-worthy' }

export const DUEL_METRICS: readonly DuelMetric[] = ['distance', 'time', 'climb', 'kj', 'tss']
export const CHALLENGE_METRICS: readonly SocialMetric[] = ['distance', 'time', 'climb', 'kj', 'tss', 'rides']

/** One activity's contribution to a metric. */
export function metricOf(a: Pick<FeedActivity, 'distanceM' | 'movingS' | 'climbM' | 'kj' | 'tss'>, m: SocialMetric): number {
  switch (m) {
    case 'distance':
      return a.distanceM
    case 'time':
      return a.movingS
    case 'climb':
      return a.climbM ?? 0
    case 'kj':
      return a.kj
    case 'tss':
      return a.tss ?? 0
    case 'rides':
      return 1
  }
}

// ---- duels -------------------------------------------------------------------------------

export interface Duel {
  id: string
  challenger: string
  opponent: string
  metric: DuelMetric
  startsAt: number
  endsAt: number
  status: 'pending' | 'accepted' | 'declined'
  createdAt: number
}

export interface DuelScore {
  id: string
  challengerTotal: number
  opponentTotal: number
}

/** This week, Monday to Monday in the rider's own time: the duel a rider starts now. */
export function duelWeek(now: number): { startsAt: number; endsAt: number } {
  const startsAt = weekStart(now)
  const next = new Date(startsAt)
  next.setDate(next.getDate() + 7)
  return { startsAt, endsAt: next.getTime() }
}

/**
 * The duel between two riders that's on now, or waiting for an answer: one whose week isn't over. Not matched by
 * Monday, since a friend in another time zone starts their week at another hour; the database allows one waiting
 * between two riders, and one a week.
 */
export function currentDuel(duels: readonly Duel[], me: string, them: string, now: number): Duel | undefined {
  const between = duels.filter((d) => d.status !== 'declined' && d.endsAt > now && ((d.challenger === me && d.opponent === them) || (d.challenger === them && d.opponent === me)))
  return between.find((d) => d.status === 'accepted') ?? between[0]
}

export type DuelOutcome = { state: 'pending' | 'declined' } | { state: 'live' | 'won' | 'drawn'; leader: string | null; margin: number; mine: number; theirs: number }

/** Where a duel stands for one of its riders ('won' once the week is over: the winner is `leader`). */
export function duelOutcome(d: Duel, score: DuelScore | undefined, me: string, now: number): DuelOutcome {
  if (d.status !== 'accepted') return { state: d.status }
  const c = score?.challengerTotal ?? 0
  const o = score?.opponentTotal ?? 0
  const mine = me === d.opponent ? o : c
  const theirs = me === d.opponent ? c : o
  const leader = c === o ? null : c > o ? d.challenger : d.opponent
  const over = now >= d.endsAt
  return { state: over ? (leader ? 'won' : 'drawn') : 'live', leader, margin: Math.abs(c - o), mine, theirs }
}

/**
 * Who `rider` owes a coffee: the winner of the last finished duel they lost,
 * until they start or take on another duel. Null when they owe nobody.
 */
export function coffeeOwed(duels: readonly Duel[], scores: ReadonlyMap<string, DuelScore>, rider: string, now: number): { to: string; duelId: string } | null {
  const theirs = duels.filter((d) => d.status === 'accepted' && (d.challenger === rider || d.opponent === rider))
  const done = theirs.filter((d) => d.endsAt <= now).sort((a, b) => b.endsAt - a.endsAt)
  const last = done[0]
  if (!last) return null
  const o = duelOutcome(last, scores.get(last.id), rider, now)
  if (o.state !== 'won' || o.leader === rider || o.leader === null) return null
  // a newer duel, started or taken on, settles it
  const newer = duels.some((d) => d.id !== last.id && d.status !== 'declined' && (d.challenger === rider || d.opponent === rider) && d.startsAt > last.startsAt)
  return newer ? null : { to: o.leader, duelId: last.id }
}

/** Duels a rider has won, for the Duelist award. */
export function duelsWon(duels: readonly Duel[], scores: ReadonlyMap<string, DuelScore>, rider: string, now: number): number {
  return duels.filter((d) => {
    const o = duelOutcome(d, scores.get(d.id), rider, now)
    return o.state === 'won' && o.leader === rider
  }).length
}

/** A rider's wins, losses and draws against one friend. */
export function headToHead(duels: readonly Duel[], scores: ReadonlyMap<string, DuelScore>, me: string, them: string, now: number): { won: number; lost: number; drawn: number } {
  const out = { won: 0, lost: 0, drawn: 0 }
  for (const d of duels) {
    if (!((d.challenger === me && d.opponent === them) || (d.challenger === them && d.opponent === me))) continue
    const o = duelOutcome(d, scores.get(d.id), me, now)
    if (o.state === 'won') {
      if (o.leader === me) out.won++
      else out.lost++
    } else if (o.state === 'drawn') out.drawn++
  }
  return out
}

// ---- the Monday recap --------------------------------------------------------------------

export interface Recap {
  from: number
  to: number
  rides: number
  riders: number
  distanceM: number
  movingS: number
  climbM: number
  /** The rider ahead on each, when anyone rode. */
  top: { distance: Rider | null; climb: Rider | null; time: Rider | null; rides: Rider | null }
}

/** Last week (Monday to Monday) for the rider and their friends. */
export function lastWeek(now: number): { from: number; to: number } {
  const to = weekStart(now)
  const from = new Date(to)
  from.setDate(from.getDate() - 7)
  return { from: from.getTime(), to }
}

/** Last week's numbers for a group of riders, from the feed. */
export function weeklyRecap(riders: readonly Rider[], activities: readonly FeedActivity[], from: number, to: number): Recap {
  const ids = new Set(riders.map((r) => r.userId))
  const acts = activities.filter((a) => ids.has(a.userId) && a.startedAt >= from && a.startedAt < to)
  const leader = (m: SocialMetric): Rider | null => {
    const sums = new Map<string, number>()
    for (const a of acts) sums.set(a.userId, (sums.get(a.userId) ?? 0) + metricOf(a, m))
    let best: [string, number] | null = null
    for (const e of sums) if (e[1] > 0 && (!best || e[1] > best[1])) best = e
    return best ? (riders.find((r) => r.userId === best![0]) ?? null) : null
  }
  return {
    from,
    to,
    rides: acts.length,
    riders: new Set(acts.map((a) => a.userId)).size,
    distanceM: acts.reduce((s, a) => s + a.distanceM, 0),
    movingS: acts.reduce((s, a) => s + a.movingS, 0),
    climbM: acts.reduce((s, a) => s + (a.climbM ?? 0), 0),
    top: { distance: leader('distance'), climb: leader('climb'), time: leader('time'), rides: leader('rides') },
  }
}

/** '2026-W50': which week's recap the rider last put away. */
export function weekKey(ms: number): string {
  const monday = new Date(weekStart(ms))
  const jan1 = new Date(monday.getFullYear(), 0, 1)
  const week = Math.floor((monday.getTime() - weekStart(jan1.getTime())) / (7 * 86_400_000)) + 1
  return `${monday.getFullYear()}-W${String(week).padStart(2, '0')}`
}

// ---- Hog of the hill ------------------------------------------------------------------------

export interface HillRow {
  courseId: string
  climbId: string
  /** Fastest first. */
  times: { userId: string; seconds: number; at: number }[]
}

/** Every climb anyone in the group has ridden, with everyone's best time, fastest first. */
export function hillBoard(riders: readonly { userId: string; hills: readonly HillTime[] }[]): HillRow[] {
  const rows = new Map<string, HillRow>()
  for (const r of riders) {
    for (const h of r.hills) {
      if (!h || typeof h.courseId !== 'string' || typeof h.climbId !== 'string' || !(h.seconds > 0)) continue
      const k = `${h.courseId}|${h.climbId}`
      const row = rows.get(k) ?? { courseId: h.courseId, climbId: h.climbId, times: [] }
      const had = row.times.find((t) => t.userId === r.userId)
      if (had) {
        if (h.seconds < had.seconds) Object.assign(had, { seconds: h.seconds, at: h.at })
      } else row.times.push({ userId: r.userId, seconds: h.seconds, at: h.at })
      rows.set(k, row)
    }
  }
  for (const row of rows.values()) row.times.sort((a, b) => a.seconds - b.seconds || a.at - b.at)
  return [...rows.values()].sort((a, b) => a.courseId.localeCompare(b.courseId) || a.climbId.localeCompare(b.climbId))
}

/** Climbs where a rider's time is the fastest in the group (riding one first counts until someone beats it). */
export function hillsHeld(board: readonly HillRow[], userId: string): number {
  return board.filter((r) => r.times[0]?.userId === userId).length
}
