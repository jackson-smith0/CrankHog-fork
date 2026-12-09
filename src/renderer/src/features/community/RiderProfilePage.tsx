// A rider's profile: a friend's, from the card their own device put up, or
// your own, worked out here (with what's left to earn, pins and your status).
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { ArrowLeft, Coffee, Flag, Gift, Megaphone, Settings2, Sparkles, Swords } from 'lucide-react'
import type { FriendNow, KudosCounts, RiderProfile } from '@cloud/community'
import type { AwardStatus } from '@core/awards/evaluate'
import type { Levels } from '@core/progression/bands'
import type { FeedActivity } from '@core/community/activity'
import { hasBlockedWords } from '@core/community/filter'
import { CURVE_DURATIONS, type ProfileCard } from '@core/community/profile-card'
import { METRIC_LABEL, coffeeOwed, currentDuel, duelOutcome, headToHead, hillBoard, type Duel, type DuelScore } from '@core/community/social'
import { distanceUnit, displayElevation, elevationUnit, formatLongDistance, type UnitSystem } from '@core/units'
import { WORDS_REFUSED } from '@cloud/community'
import { useCloud } from '../../cloud/runtime'
import { myAwards, myCard } from '../../community/awards-data'
import { community } from '../../community/client'
import { friendCoach } from '../../community/friend-coach'
import { climbInfo } from '../../community/course-outline'
import { namesOf } from '../../community/riders'
import { communityStore, myHillTimes, publishNow, refreshCommunity, ridingNow, socialCounts, useCommunity } from '../../community/runtime'
import { wrappedYear } from '../../community/wrapped-data'
import { powerCurve } from '../../db/fitness'
import { LevelBars } from '../progression/LevelBars'
import { patchSettings, settingsStore, useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { Card, CardBody, CardHeader } from '../../ui/Card'
import { Input } from '../../ui/form'
import { formatDurationShort } from '../../ui/format'
import { useNow } from '../../ui/useNow'
import { CheerDialog, DuelDialog, GiftDialog } from './profile/FriendActions'
import { CurveCompare, FormGauge, Passport, RecentRides, Totals, YearSquares } from './profile/sections'
import { TrophyCase } from './profile/TrophyCase'
import { SafetyDialogs, SafetyMenu } from './safety'
import { Empty, FriendCoachAvatar, RiderFace } from './shared'
import { TermsGate } from './TermsGate'
import { WrappedCard } from './WrappedCard'

const DAY = 86_400_000
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const daysUntil = (date: string, now: number) => Math.round((new Date(`${date}T12:00:00`).getTime() - new Date(new Date(now).setHours(12, 0, 0, 0)).getTime()) / DAY)

/** The way back to Community, above everything on the page. */
function BackLink() {
  return (
    <Button asChild size="sm" variant="ghost" className="-ml-2">
      <Link to="/community" search={{ tab: 'friends' }} data-testid="back-to-community">
        <ArrowLeft className="size-3.5" /> Community
      </Link>
    </Button>
  )
}

export function RiderProfilePage() {
  const { userId } = useParams({ from: '/community/rider/$userId' })
  return (
    <TermsGate back={<BackLink />}>
      {/* a new rider starts the page afresh */}
      <Profile key={userId} userId={userId} />
      <SafetyDialogs />
    </TermsGate>
  )
}

/** What a profile page draws, a friend's or your own. */
interface Shown {
  userId: string
  name: string
  photo: string | null
  ftpW: number | null
  weightKg: number | null
  status: string | null
  ridingAt: number | null
  card: ProfileCard | null
  friendsSince: number | null
}

function Profile({ userId }: { userId: string }) {
  const state = useCommunity((s) => s)
  const signedIn = useCloud((s) => s.status.signedIn)
  const me = state.profile?.userId ?? null
  const mine = me !== null && userId === me
  const now = useNow(60_000)
  const units = useSettings((s) => s.units)
  const cardOn = useSettings((s) => s.community.awards)
  const pinned = useSettings((s) => s.community.pinned)
  const myStatus = useSettings((s) => s.community.status)
  const [friend, setFriend] = useState<RiderProfile | null | undefined>(undefined)
  // undefined while it's being worked out; null when there isn't one
  const [mineCard, setMineCard] = useState<ProfileCard | null | undefined>(undefined)
  const [statuses, setStatuses] = useState<AwardStatus[] | null>(null)
  const [rides, setRides] = useState<FeedActivity[]>([])
  const [myCurve, setMyCurve] = useState<{ s: number; w: number }[] | null>(null)
  const [kudos, setKudos] = useState<KudosCounts | null>(null)
  const [error, setError] = useState<string | null>(null)

  // a friend's profile: their card, their recent rides and yours, and your power curve beside theirs
  useEffect(() => {
    if (me === null || mine) return
    let live = true
    void powerCurve().then((c) => {
      if (!live) return
      const pts = CURVE_DURATIONS.map((s) => ({ s, w: Math.round(c.last365.find((m) => m.durationS === s)?.watts ?? 0) })).filter((p) => p.w > 0)
      setMyCurve(pts.length > 1 ? pts : null)
    })
    void community
      .activities(Date.now() - 36 * DAY, Date.now() + DAY)
      .then((a) => live && setRides(a))
      .catch(() => undefined)
    void community
      .riderProfile(userId)
      .then((p) => live && setFriend(p))
      .catch((e: unknown) => live && setError(errorText(e)))
    void community.kudosCounts(userId).then((k) => live && setKudos(k)).catch(() => undefined)
    return () => {
      live = false
    }
  }, [userId, mine, me])

  // your own: worked out here, and again once the cloud's counts come in (kudos, recruits, duels won, climbs held),
  // which the first refresh after launch may not have had yet
  useEffect(() => {
    if (!mine) return
    let live = true
    void myHillTimes()
      .then(async (hills) => {
        const social = socialCounts(communityStore.getState(), hills)
        const s = await myAwards(social)
        if (!live) return
        setStatuses(s)
        const c = await myCard(social, Date.now(), s).catch(() => null)
        if (live) setMineCard(c)
      })
      .catch((e: unknown) => live && setError(errorText(e)))
    return () => {
      live = false
    }
  }, [mine, cardOn, state.kudos, state.duels, state.scores, state.now])

  const back = (
    // below the window's drag strip (AppShell), which would swallow the click
    <div className="pt-12 md:pt-14">
      <BackLink />
    </div>
  )

  if (!signedIn)
    return (
      <Page back={back}>
        <Empty title="Sign in to see profiles">Friends’ profiles come with a CrankHog account. Sign in under Settings → Account.</Empty>
      </Page>
    )
  if (error || (state.loaded && state.error && !state.profile))
    return (
      <Page back={back}>
        <Empty title="Couldn’t load this profile">{error ?? state.error}</Empty>
      </Page>
    )
  if (state.loaded && !state.profile)
    return (
      <Page back={back}>
        <Empty title="Your profile isn’t up yet">It goes up with your next sync. Come back in a minute.</Empty>
      </Page>
    )
  if (!state.loaded || (!mine && friend === undefined)) return <Page back={back}><div className="py-16 text-center text-sm text-ink-dim">Loading…</div></Page>
  if (!mine && friend === null)
    return (
      <Page back={back}>
        <Empty title="Not a friend">Only friends see each other’s profiles. Add them from the Friends tab.</Empty>
      </Page>
    )

  const p = state.profile!
  const shown: Shown = mine
    ? { userId: p.userId, name: p.displayName, photo: p.photo, ftpW: p.ftpW, weightKg: p.weightKg, status: myStatus, ridingAt: null, card: mineCard ?? null, friendsSince: null }
    : { userId: friend!.userId, name: friend!.name, photo: friend!.photo, ftpW: friend!.ftpW, weightKg: friend!.weightKg, status: friend!.status, ridingAt: friend!.ridingAt, card: friend!.card, friendsSince: friend!.friendsSince }
  const card = shown.card
  const theirRides = rides.filter((a) => a.userId === shown.userId)

  return (
    <Page back={back}>
      <Header shown={shown} mine={mine} now={now} meId={p.userId} />
      <div className="mt-4 space-y-4">
        {mine && !cardOn && (
          <Empty title="Your profile card is off">
            Turn on “Show my awards and totals” in{' '}
            <Link to="/settings" search={{ tab: 'community' }} className="text-accent underline underline-offset-2">
              Settings → Community
            </Link>{' '}
            for friends to see your trophy case.
          </Empty>
        )}
        {!mine && !card && <Empty title={`${shown.name} keeps their awards and totals to themselves`}>Their rides still show in the feed.</Empty>}
        {mine && statuses && <TrophyCase statuses={statuses} pinned={pinned} name={shown.name} onPin={(id, on) => void pin(id, on)} />}
        {!mine && card && <TrophyCase earned={card.awards} pinned={card.pinned} name={shown.name} />}
        {!mine && <Versus me={p.userId} them={shown} rides={rides} duels={state.duels} scores={state.scores} kudos={kudos} units={units} now={now} />}
        {card && <Totals card={card} units={units} />}
        {card?.year && <YearSquares year={card.year} />}
        <div className="grid gap-4 lg:grid-cols-2">
          {card?.form && <FormGauge form={card.form} />}
          {card?.levels && (
            <Card>
              <CardHeader title="Training levels" subtitle={mine ? 'From the rides you’ve done' : 'From the rides they’ve done'} />
              <CardBody>
                <LevelBars levels={card.levels as Levels} compact />
              </CardBody>
            </Card>
          )}
        </div>
        {card?.curve && card.curve.length > 1 && <CurveCompare theirs={card.curve} mine={mine ? null : myCurve} name={mine ? 'You' : shown.name} />}
        {card && card.passport.length > 0 && <Passport entries={card.passport} units={units} />}
        <HillsHeld userId={shown.userId} name={mine ? 'You' : shown.name} card={card} now={state.now} />
        {card?.wrapped && <WrappedCard summary={card.wrapped} name={mine ? 'You' : shown.name} />}
        {!mine && <RecentRides rides={theirRides} />}
      </div>
    </Page>
  )
}

async function pin(id: string, on: boolean) {
  const c = settingsStore.getState().community
  const pinned = on ? [...c.pinned.filter((x) => x !== id), id].slice(-3) : c.pinned.filter((x) => x !== id)
  await patchSettings({ community: { ...c, pinned } })
  await publishNow().catch(() => undefined)
}

function Page({ back, children }: { back: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-12 md:px-8">
      {back}
      {children}
    </div>
  )
}

function Header({ shown, mine, now, meId }: { shown: Shown; mine: boolean; now: number; meId: string }) {
  const navigate = useNavigate()
  const state = useCommunity((s) => s)
  const names = namesOf(state)
  const [duel, setDuel] = useState(false)
  const [cheer, setCheer] = useState(false)
  const [gift, setGift] = useState(false)
  const card = shown.card
  const riding = ridingNow(shown.ridingAt, now)
  const coffee = coffeeOwed(state.duels, state.scores, shown.userId, now)
  // whatever duel between you is on or waiting, whichever time zone's Monday it started on
  const thisWeek = currentDuel(state.duels, meId, shown.userId, now)
  const race = card?.race ?? null
  const raceIn = race ? daysUntil(race.date, now) : null
  const wkg = shown.ftpW && shown.weightKg ? shown.ftpW / shown.weightKg : null
  const year = wrappedYear(now)
  const friendRef = { userId: shown.userId, name: shown.name }
  const coach = card?.coach ? friendCoach(card.coach) : null
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const callOff = async (id: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await community.cancelDuel(id)
      await refreshCommunity()
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  // once they're reported or blocked, their profile is no place to stay
  const leave = () => void navigate({ to: '/community', search: { tab: 'friends' } })

  return (
    <Card className="mt-4 overflow-hidden" data-testid="profile-header">
      <div className="flex flex-wrap items-start gap-4 p-5">
        <div className="relative">
          <RiderFace rider={shown} size="lg" />
          {riding && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-good px-2 text-[10px] font-semibold uppercase leading-5 text-on-accent">Riding</span>}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl font-bold">{mine ? `${shown.name} (you)` : shown.name}</h1>
          {mine ? <StatusEditor /> : shown.status && <p className="mt-0.5 text-ink-dim">{shown.status}</p>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-faint">
            {card?.since && <span>Riding with CrankHog since {new Date(card.since).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>}
            {shown.friendsSince && <span>Friends since {new Date(shown.friendsSince).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span>}
            {shown.ftpW && (
              <span>
                FTP {shown.ftpW} W{wkg ? `, ${wkg.toFixed(2)} W/kg` : ''}
              </span>
            )}
            {riding && <span className="text-good">Riding now</span>}
          </div>
          {coffee && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-xs text-ink-dim" data-testid="coffee-owed">
              <Coffee className="size-3.5" /> {mine ? 'You owe' : 'Owes'} {coffee.to === meId ? 'you' : (names.get(coffee.to)?.name ?? 'a friend')} a coffee
            </div>
          )}
        </div>
        {card?.coach && coach && (
          <div className="flex items-center gap-2 text-sm text-ink-dim" data-testid="profile-coach">
            <FriendCoachAvatar coach={card.coach} />
            {coach.hidden ? (
              <div className="eyebrow">{coach.label}</div>
            ) : (
              <div>
                <div className="eyebrow">Coach</div>
                <div className="font-semibold text-ink">{coach.label}</div>
              </div>
            )}
          </div>
        )}
      </div>
      {race && raceIn !== null && raceIn >= 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm">
          <Flag className="size-4 text-ink-faint" />
          <span>
            <span className="font-semibold">{race.name}</span> {raceIn === 0 ? 'is today' : raceIn === 1 ? 'is tomorrow' : `in ${raceIn} days`}
          </span>
          {!mine && (
            <Button size="sm" variant="secondary" onClick={() => setCheer(true)} className="ml-auto" data-testid="cheer-open">
              <Megaphone className="size-3.5" /> Send a cheer
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        {mine ? (
          <>
            <Button size="sm" variant="ghost" asChild>
              <Link to="/settings" search={{ tab: 'community' }}>
                <Settings2 className="size-3.5" /> What friends see
              </Link>
            </Button>
            {year !== null && (
              <Button size="sm" variant="ghost" asChild>
                <Link to="/community/wrapped">
                  <Sparkles className="size-3.5" /> Your {year} in review
                </Link>
              </Button>
            )}
          </>
        ) : (
          <>
            {thisWeek?.status === 'pending' && thisWeek.challenger !== meId ? (
              <Button size="sm" variant="primary" onClick={() => void navigate({ to: '/community', search: { tab: 'friends' } })}>
                <Swords className="size-3.5" /> Answer their duel
              </Button>
            ) : (
              <Button size="sm" variant="secondary" disabled={!!thisWeek} onClick={() => setDuel(true)} data-testid="duel-open">
                <Swords className="size-3.5" /> {thisWeek ? (thisWeek.status === 'pending' ? 'Duel asked' : 'Duelling this week') : 'Duel this week'}
              </Button>
            )}
            {thisWeek?.status === 'pending' && thisWeek.challenger === meId && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void callOff(thisWeek.id)} data-testid="duel-call-off">
                Call off the duel
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setGift(true)} data-testid="gift-open">
              <Gift className="size-3.5" /> Send a workout
            </Button>
            <SafetyMenu rider={friendRef} className="ml-auto" onReported={leave} onBlocked={leave} />
          </>
        )}
      </div>
      {msg && (
        <p className="border-t border-line px-5 py-2 text-sm text-bad" role="alert">
          {msg}
        </p>
      )}
      {!mine && (
        <>
          <DuelDialog open={duel} onOpenChange={setDuel} friend={friendRef} />
          <GiftDialog open={gift} onOpenChange={setGift} friend={friendRef} />
          {race && <CheerDialog open={cheer} onOpenChange={setCheer} friend={friendRef} race={race} />}
        </>
      )}
    </Card>
  )
}

/** Your status line, edited in place. */
function StatusEditor() {
  const saved = useSettings((s) => s.community.status)
  const [draft, setDraft] = useState(saved ?? '')
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const save = async () => {
    const v = draft.trim()
    if (v && hasBlockedWords(v)) return setMsg(WORDS_REFUSED)
    const c = settingsStore.getState().community
    await patchSettings({ community: { ...c, status: v || null } })
    setEditing(false)
    setMsg(null)
    await publishNow().catch(() => undefined)
  }
  const cancel = () => {
    setDraft(saved ?? '')
    setEditing(false)
    setMsg(null)
  }
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className="mt-0.5 text-left text-ink-dim hover:text-ink" data-testid="status-edit">
        {saved || <span className="text-accent">Add a status line</span>}
      </button>
    )
  return (
    <div className="mt-1 max-w-md">
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, 80))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save()
            else if (e.key === 'Escape') cancel()
          }}
          placeholder="Building for Leadville"
          aria-label="Status line"
          autoFocus
        />
        <Button size="md" variant="primary" onClick={() => void save()}>
          Save
        </Button>
        <Button size="md" variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </div>
      {msg && (
        <p className="mt-1 text-xs text-bad" role="alert">
          {msg}
        </p>
      )}
    </div>
  )
}

/** You and a friend side by side: this month, kudos either way, and duels. */
function Versus({
  me,
  them,
  rides,
  duels,
  scores,
  kudos,
  units,
  now,
}: {
  me: string
  them: Shown
  rides: FeedActivity[]
  duels: Duel[]
  scores: Map<string, DuelScore>
  kudos: KudosCounts | null
  units: UnitSystem
  now: number
}) {
  const start = new Date(now)
  start.setDate(1)
  start.setHours(0, 0, 0, 0)
  const month = (u: string) => rides.filter((a) => a.userId === u && a.startedAt >= start.getTime())
  const sum = (xs: FeedActivity[], f: (a: FeedActivity) => number) => xs.reduce((s, a) => s + f(a), 0)
  const mineM = month(me)
  const theirsM = month(them.userId)
  const record = headToHead(duels, scores, me, them.userId, now)
  const live = duels.find((d) => d.status === 'accepted' && d.endsAt > now && ((d.challenger === me && d.opponent === them.userId) || (d.challenger === them.userId && d.opponent === me)))
  const liveOutcome = live ? duelOutcome(live, scores.get(live.id), me, now) : null
  const rows: { label: string; you: string; they: string }[] = [
    { label: 'Rides', you: String(mineM.length), they: String(theirsM.length) },
    {
      label: 'Distance',
      you: `${formatLongDistance(sum(mineM, (a) => a.distanceM), units)} ${distanceUnit(units)}`,
      they: `${formatLongDistance(sum(theirsM, (a) => a.distanceM), units)} ${distanceUnit(units)}`,
    },
    { label: 'Time', you: formatDurationShort(sum(mineM, (a) => a.movingS)), they: formatDurationShort(sum(theirsM, (a) => a.movingS)) },
    {
      label: 'Climbing',
      you: `${Math.round(displayElevation(sum(mineM, (a) => a.climbM ?? 0), units)).toLocaleString()} ${elevationUnit(units)}`,
      they: `${Math.round(displayElevation(sum(theirsM, (a) => a.climbM ?? 0), units)).toLocaleString()} ${elevationUnit(units)}`,
    },
  ]
  return (
    <Card>
      <CardHeader title={`You and ${them.name}`} subtitle={start.toLocaleDateString(undefined, { month: 'long' }) + ' so far'} />
      <CardBody className="grid gap-5 md:grid-cols-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="eyebrow text-left">
              <th className="pb-1 font-normal" />
              <th className="pb-1 text-right font-normal">You</th>
              <th className="pb-1 text-right font-normal">{them.name}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-line">
                <td className="py-1.5 text-ink-dim">{r.label}</td>
                <td className="py-1.5 text-right font-display tabular-nums">{r.you}</td>
                <td className="py-1.5 text-right font-display tabular-nums">{r.they}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-2 text-sm">
          {kudos && (
            <p>
              You’ve given {them.name} <span className="font-display font-bold">{kudos.given}</span> kudos; they’ve given you <span className="font-display font-bold">{kudos.received}</span>.
            </p>
          )}
          {record.won + record.lost + record.drawn > 0 ? (
            <p>
              Duels: you’ve won <span className="font-display font-bold">{record.won}</span>, lost <span className="font-display font-bold">{record.lost}</span>
              {record.drawn > 0 && (
                <>
                  , drawn <span className="font-display font-bold">{record.drawn}</span>
                </>
              )}
              .
            </p>
          ) : (
            <p className="text-ink-dim">No duels between you yet.</p>
          )}
          {live && liveOutcome && liveOutcome.state === 'live' && (
            <p className="rounded-xl bg-panel-2 px-3 py-2">
              This week’s duel ({METRIC_LABEL[live.metric].toLowerCase()}):{' '}
              {liveOutcome.leader === null ? 'level' : liveOutcome.leader === me ? 'you’re ahead' : `${them.name} is ahead`}.
            </p>
          )}
        </div>
      </CardBody>
    </Card>
  )
}

/** Journey climbs where this rider's time is the fastest among friends. */
function HillsHeld({ userId, name, card, now }: { userId: string; name: string; card: ProfileCard | null; now: FriendNow[] }) {
  const profile = useCommunity((s) => s.profile)
  const [rows, setRows] = useState<{ key: string; climb: string; course: string; seconds: number }[]>([])
  useEffect(() => {
    let live = true
    void (async () => {
      const mineHills = profile ? await myHillTimes() : []
      const riders = [...(profile ? [{ userId: profile.userId, hills: mineHills }] : []), ...now.map((f) => ({ userId: f.userId, hills: f.hills })), ...(card && !now.some((f) => f.userId === userId) && userId !== profile?.userId ? [{ userId, hills: card.hills }] : [])]
      const held = hillBoard(riders).filter((r) => r.times[0]?.userId === userId)
      const out: { key: string; climb: string; course: string; seconds: number }[] = []
      for (const r of held) {
        const info = await climbInfo(r.courseId, r.climbId)
        if (info) out.push({ key: `${r.courseId}|${r.climbId}`, climb: info.climb.name, course: info.course, seconds: r.times[0]!.seconds })
      }
      if (live) setRows(out)
    })()
    return () => {
      live = false
    }
  }, [userId, card, now, profile])
  if (rows.length === 0) return null
  return (
    <Card>
      <CardHeader title="Hog of the hill" subtitle={`Climbs where ${name === 'You' ? 'your' : `${name}’s`} time is the fastest among friends`} />
      <CardBody>
        <ul className="divide-y divide-line text-sm">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">
                {r.climb} <span className="text-ink-faint">· {r.course}</span>
              </span>
              <span className="font-display tabular-nums">{formatDurationShort(r.seconds)}</span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}
