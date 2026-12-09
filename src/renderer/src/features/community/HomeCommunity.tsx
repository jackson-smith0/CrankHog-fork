// Community on Home: friends' cheers for your next race, and on Mondays (to
// Wednesday) a recap of last week. Both only for riders signed in to the cloud.
import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Flag, Megaphone, Trash2, X } from 'lucide-react'
import type { Cheer } from '@cloud/community'
import type { FeedActivity } from '@core/community/activity'
import { lastWeek, weekKey, weeklyRecap } from '@core/community/social'
import { distanceUnit, elevationUnit, displayElevation, formatLongDistance } from '@core/units'
import { dateKey } from '@core/workout/schedule'
import { useCloud } from '../../cloud/runtime'
import { community } from '../../community/client'
import { namesOf, ridersOf } from '../../community/riders'
import { useCommunity } from '../../community/runtime'
import { openReport } from '../../community/safety'
import { patchSettings, settingsStore, useSettings } from '../../stores/settings'
import { formatDurationShort } from '../../ui/format'
import { useNow } from '../../ui/useNow'
import { WrappedHomeCard } from './WrappedHomeCard'
import { SafetyDialogs } from './safety'
import { RiderFace } from './shared'

const DAY = 86_400_000

/** Cheers friends sent for a race of yours from yesterday on: shown in the week before it and on the day. */
function Cheers() {
  const me = useCommunity((s) => s.profile?.userId ?? null)
  const state = useCommunity((s) => s)
  const names = namesOf(state)
  const now = useNow(60_000)
  const [cheers, setCheers] = useState<Cheer[] | null>(null)
  useEffect(() => {
    if (!me) return
    let live = true
    community
      .cheers()
      .then((c) => live && setCheers(c))
      .catch(() => live && setCheers([]))
    return () => {
      live = false
    }
  }, [me])
  if (!me || !cheers) return null
  const today = dateKey(now)
  const soon = dateKey(now + 7 * DAY)
  const mine = cheers.filter((c) => c.to === me && c.raceOn >= dateKey(now - DAY) && c.raceOn <= soon)
  if (mine.length === 0) return null
  const race = mine[0]!
  const isToday = race.raceOn === today
  const remove = async (id: string) => {
    setCheers((cs) => (cs ?? []).filter((c) => c.id !== id))
    await community.deleteCheer(id).catch(() => undefined)
  }
  return (
    <section className="mt-4 rounded-2xl border border-line bg-panel px-5 py-4" aria-label="Cheers" data-testid="home-cheers">
      <div className="flex items-center gap-2">
        <Megaphone className="size-4 text-ink-faint" />
        <h2 className="font-display text-lg font-semibold">{isToday ? `Race day${race.raceName ? `: ${race.raceName}` : ''}` : `Cheers for ${race.raceName ?? 'your race'}`}</h2>
      </div>
      <ul className="mt-2 space-y-2">
        {mine.map((c) => {
          const from = names.get(c.from) ?? { userId: c.from, name: 'A friend', photo: null, ftpW: null, weightKg: null }
          return (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              <RiderFace rider={from} size="sm" />
              <div className="min-w-0 flex-1 rounded-xl bg-panel-2 px-3 py-2">
                <span className="font-semibold">{from.name}</span> {c.body}
              </div>
              <button type="button" onClick={() => openReport({ kind: 'cheer', id: c.id, rider: { userId: from.userId, name: from.name } }, () => void remove(c.id))} className="p-1 text-ink-faint hover:text-bad" aria-label="Report this cheer">
                <Flag className="size-3.5" />
              </button>
              <button type="button" onClick={() => void remove(c.id)} className="p-1 text-ink-faint hover:text-ink" aria-label="Delete this cheer">
                <Trash2 className="size-3.5" />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Last week for you and your friends, Monday to Wednesday, until you put it away. */
function Recap() {
  const state = useCommunity((s) => s)
  const units = useSettings((s) => s.units)
  const seen = useSettings((s) => s.community.recapSeen)
  const now = useNow(60_000)
  const [acts, setActs] = useState<FeedActivity[] | null>(null)
  const day = new Date(now).getDay() // 1 Monday … 3 Wednesday
  const key = weekKey(now)
  const show = day >= 1 && day <= 3 && seen !== key && state.friends.some((f) => f.direction === 'friend')
  const { from, to } = lastWeek(now)
  useEffect(() => {
    if (!show) return
    let live = true
    community
      .activities(from, to)
      .then((a) => live && setActs(a))
      .catch(() => live && setActs([]))
    return () => {
      live = false
    }
  }, [show, from, to])
  if (!show || !acts) return null
  const riders = ridersOf(state)
  const r = weeklyRecap(riders, acts, from, to)
  if (r.rides === 0) return null
  const me = state.profile?.userId
  const nameOf = (x: { userId: string; name: string } | null) => (!x ? null : x.userId === me ? 'you' : x.name)
  const put = async () => {
    const c = settingsStore.getState().community
    await patchSettings({ community: { ...c, recapSeen: key } })
  }
  // one clause per rider: "Ben rode furthest and climbed most, Cat spent longest in the saddle"
  const did = new Map<string, { name: string; what: string[] }>()
  for (const [x, what] of [
    [r.top.distance, 'rode furthest'],
    [r.top.climb, 'climbed most'],
    [r.top.time, 'spent longest in the saddle'],
  ] as const) {
    if (!x) continue
    const e = did.get(x.userId) ?? { name: nameOf(x)!, what: [] }
    e.what.push(what)
    did.set(x.userId, e)
  }
  const facts = [...did.values()].map((e) => `${e.name} ${e.what.length > 1 ? `${e.what.slice(0, -1).join(', ')} and ${e.what.at(-1)}` : e.what[0]}`)
  return (
    <section className="mt-4 rounded-2xl border border-line bg-panel px-5 py-4" aria-label="Last week" data-testid="home-recap">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Last week with your friends</div>
          <div className="mt-1 font-display text-2xl font-bold tabular-nums">
            {formatLongDistance(r.distanceM, units, 0)} {distanceUnit(units)}
            <span className="ml-3 text-base font-semibold text-ink-dim">
              {formatDurationShort(r.movingS)} · {Math.round(displayElevation(r.climbM, units)).toLocaleString()} {elevationUnit(units)} up · {r.rides} {r.rides === 1 ? 'ride' : 'rides'} by {r.riders} {r.riders === 1 ? 'rider' : 'riders'}
            </span>
          </div>
          {facts.length > 0 && <p className="mt-1 text-sm text-ink-dim">{facts.join(', ').replace(/^./, (c) => c.toUpperCase())}.</p>}
        </div>
        <button type="button" onClick={() => void put()} className="p-1 text-ink-faint hover:text-ink" aria-label="Put the recap away">
          <X className="size-4" />
        </button>
      </div>
      <Link to="/community" search={{ tab: 'boards' }} className="mt-2 inline-block text-sm text-accent underline underline-offset-2">
        See the boards
      </Link>
    </section>
  )
}

/** What Home shows of Community: Wrapped in December, cheers, and the Monday recap. */
export function HomeCommunity() {
  const signedIn = useCloud((s) => s.status.signedIn)
  return (
    <>
      <WrappedHomeCard />
      {signedIn && (
        <>
          <Cheers />
          <Recap />
          <SafetyDialogs />
        </>
      )}
    </>
  )
}
