// One crew: its board (this week, this month, or since its journey began),
// who's in it, asking friends in, and the journey it rides together, every
// member's distance counting towards one shared dot.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { ArrowLeft, Flag, LogOut, MapPinned, Pencil, Trash2, UserPlus } from 'lucide-react'
import { periodWindow } from '@core/community/boards'
import { hasBlockedWords } from '@core/community/filter'
import { METRIC_LABEL, type SocialMetric } from '@core/community/social'
import { WORDS_REFUSED, type Crew, type CrewMember } from '@cloud/community'
import { community } from '../../community/client'
import { JOURNEY_CHOICES, useCourseOutline } from '../../community/course-outline'
import { useCommunity } from '../../community/runtime'
import { openReport } from '../../community/safety'
import { useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { Card, CardBody, CardHeader } from '../../ui/Card'
import { Input, Select } from '../../ui/form'
import { Segmented } from '../../ui/Segmented'
import { useNow } from '../../ui/useNow'
import { formatMetric } from './metric'
import { SafetyDialogs, SafetyMenu } from './safety'
import { Empty, RiderFace } from './shared'
import { TermsGate } from './TermsGate'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
type Period = 'week' | 'month' | 'journey'
const BOARD: SocialMetric[] = ['distance', 'time', 'climb', 'tss']

/** The way back to the Crews tab, above everything on the page. */
function BackLink() {
  return (
    <Button asChild size="sm" variant="ghost" className="-ml-2">
      <Link to="/community" search={{ tab: 'crews' }} data-testid="back-to-community">
        <ArrowLeft className="size-3.5" /> Crews
      </Link>
    </Button>
  )
}

export function CrewPage() {
  return (
    <TermsGate back={<BackLink />}>
      <CrewView />
      <SafetyDialogs />
    </TermsGate>
  )
}

function CrewView() {
  const { crewId } = useParams({ from: '/community/crew/$crewId' })
  const navigate = useNavigate()
  const me = useCommunity((s) => s.profile?.userId ?? null)
  const everyone = useCommunity((s) => s.friends)
  const friends = everyone.filter((f) => f.direction === 'friend')
  const units = useSettings((s) => s.units)
  const now = useNow(60_000)
  const [crew, setCrew] = useState<Crew | null | undefined>(undefined)
  const [loaded, setLoaded] = useState<{ key: string; rows: CrewMember[] } | null>(null)
  const [period, setPeriod] = useState<Period>('week')
  const [metric, setMetric] = useState<SocialMetric>('distance')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [invite, setInvite] = useState('')
  const [confirm, setConfirm] = useState<'leave' | 'delete' | null>(null)

  const loadCrew = () =>
    community
      .crews()
      .then((cs) => setCrew(cs.find((c) => c.id === crewId && c.myStatus === 'member') ?? null))
      .catch((e: unknown) => setError(errorText(e)))
  useEffect(() => {
    void loadCrew()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crewId])

  const journeyFrom = crew?.journeyStartedAt ?? null
  const win = period === 'journey' && journeyFrom ? { from: journeyFrom, to: now + 86_400_000 } : periodWindow(period === 'month' ? 'month' : 'week', now)
  const winKey = `${win.from}-${period}-${crew?.members ?? 0}`
  const [bump, setBump] = useState(0)
  const board = loaded?.key === `${winKey}-${bump}` ? loaded.rows : null
  useEffect(() => {
    if (!crew) return
    let live = true
    const key = `${winKey}-${bump}`
    community
      .crewBoard(crew.id, win.from, win.to)
      .then((b) => live && setLoaded({ key, rows: b }))
      .catch((e: unknown) => live && setError(errorText(e)))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crew?.id, winKey, bump])

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      after?.()
      await loadCrew()
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const back = (
    // below the window's drag strip (AppShell), which would swallow the click
    <div className="pt-12 md:pt-14">
      <BackLink />
    </div>
  )
  // after a report or a block from a row: a reported crew-mate shows as "Rider" now, a blocked one not at all
  const reload = () => setBump((b) => b + 1)
  const wrap = (body: React.ReactNode) => (
    <div className="mx-auto max-w-5xl px-4 pb-12 md:px-8">
      {back}
      {body}
    </div>
  )
  if (error) return wrap(<Empty title="Couldn’t load the crew">{error}</Empty>)
  if (crew === undefined) return wrap(<div className="py-16 text-center text-sm text-ink-dim">Loading…</div>)
  if (crew === null) return wrap(<Empty title="Not your crew">You’re not in this crew (any more).</Empty>)

  const owner = crew.owner === me
  const members = (board ?? []).filter((m) => m.status === 'member')
  const invited = (board ?? []).filter((m) => m.status === 'invited')
  const inCrew = new Set((board ?? []).map((m) => m.userId))
  const canInvite = friends.filter((f) => !inCrew.has(f.userId))
  const valueOf = (m: CrewMember) => (metric === 'distance' ? m.distanceM : metric === 'time' ? m.movingS : metric === 'climb' ? m.climbM : metric === 'tss' ? m.tss : metric === 'kj' ? m.kj : m.rides)
  const ranked = [...members].sort((a, b) => valueOf(b) - valueOf(a))
  const total = members.reduce((s, m) => s + valueOf(m), 0)
  const isFriend = (id: string) => friends.some((f) => f.userId === id) || id === me

  return wrap(
    <>
      <header className="flex flex-wrap items-end justify-between gap-3 pb-4 pt-6">
        <div>
          {renaming !== null ? (
            <div className="flex gap-2">
              <Input value={renaming} onChange={(e) => setRenaming(e.target.value.slice(0, 40))} aria-label="Crew name" autoFocus />
              <Button
                size="md"
                variant="primary"
                disabled={busy || !renaming.trim()}
                onClick={() => (hasBlockedWords(renaming) ? setMsg(WORDS_REFUSED) : void act(() => community.renameCrew(crew.id, renaming.trim()), () => setRenaming(null)))}
              >
                Save
              </Button>
              <Button size="md" variant="ghost" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
            </div>
          ) : (
            <h1 className="font-display text-3xl font-bold">{crew.name}</h1>
          )}
          <p className="text-sm text-ink-dim">
            {crew.members} {crew.members === 1 ? 'member' : 'members'}
            {owner ? ' · you started it' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {owner && renaming === null && (
            <Button size="sm" variant="ghost" onClick={() => setRenaming(crew.name)}>
              <Pencil className="size-3.5" /> Rename
            </Button>
          )}
          {!owner && (
            <Button size="sm" variant="ghost" onClick={() => openReport({ kind: 'crew', id: crew.id, rider: { userId: crew.owner, name: 'the crew’s founder' } }, () => void navigate({ to: '/community', search: { tab: 'crews' } }))}>
              <Flag className="size-3.5" /> Report name
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setConfirm('leave')}>
            <LogOut className="size-3.5" /> Leave
          </Button>
          {owner && (
            <Button size="sm" variant="ghost" onClick={() => setConfirm('delete')}>
              <Trash2 className="size-3.5" /> Delete
            </Button>
          )}
        </div>
      </header>
      {confirm && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-panel p-4 text-sm" role="alertdialog">
          <span className="flex-1">{confirm === 'leave' ? (owner ? 'Leave the crew? The longest-standing member takes it over.' : 'Leave the crew?') : 'Delete the crew for everyone in it?'}</span>
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => void act(() => (confirm === 'leave' ? community.leaveCrew(crew.id) : community.deleteCrew(crew.id)), () => void navigate({ to: '/community', search: { tab: 'crews' } }))}
          >
            {confirm === 'leave' ? 'Leave crew' : 'Delete crew'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
            Keep it
          </Button>
        </div>
      )}
      {msg && (
        <p className="mb-3 text-sm text-bad" role="alert">
          {msg}
        </p>
      )}

      <div className="space-y-4">
        <CrewJourney crew={crew} owner={owner} busy={busy} onSet={(id) => void act(() => community.setCrewJourney(crew.id, id), () => setPeriod(id ? 'journey' : 'week'))} />

        <Card>
          <CardHeader
            title="Board"
            subtitle={total > 0 ? `${formatMetric(metric, total, units)} between you` : 'Nothing ridden yet'}
            actions={
              <div className="flex flex-wrap gap-2">
                <Segmented
                  ariaLabel="Period"
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { value: 'week', label: 'This week' },
                    { value: 'month', label: 'This month' },
                    ...(crew.journeyCourse && crew.journeyStartedAt ? [{ value: 'journey' as const, label: 'The journey' }] : []),
                  ]}
                />
                <Select value={metric} onChange={(e) => setMetric(e.target.value as SocialMetric)} aria-label="What counts" className="w-auto">
                  {BOARD.map((m) => (
                    <option key={m} value={m}>
                      {METRIC_LABEL[m]}
                    </option>
                  ))}
                </Select>
              </div>
            }
          />
          <CardBody>
            {!board ? (
              <div className="py-6 text-center text-sm text-ink-dim">Loading…</div>
            ) : (
              <ol className="divide-y divide-line">
                {ranked.map((m, i) => (
                  <li key={m.userId} className="flex items-center gap-3 py-2" data-testid="crew-member">
                    <span className="w-5 text-right font-display text-sm text-ink-faint">{valueOf(m) > 0 ? i + 1 : ''}</span>
                    <RiderFace rider={m} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {m.userId === me ? (
                        'You'
                      ) : isFriend(m.userId) ? (
                        <Link to="/community/rider/$userId" params={{ userId: m.userId }} className="hover:text-accent">
                          {m.name}
                        </Link>
                      ) : (
                        m.name
                      )}
                    </span>
                    <span className="text-xs text-ink-faint">
                      {m.rides} {m.rides === 1 ? 'ride' : 'rides'}
                    </span>
                    <span className="w-24 text-right font-display tabular-nums">{formatMetric(metric, valueOf(m), units)}</span>
                    {m.userId === me ? <span className="w-8" aria-hidden /> : <SafetyMenu rider={{ userId: m.userId, name: m.name }} onReported={reload} onBlocked={reload} />}
                  </li>
                ))}
              </ol>
            )}
            {invited.length > 0 && (
              <div className="mt-3">
                <div className="text-xs text-ink-faint">Asked and not joined yet</div>
                <ul className="mt-1 flex flex-wrap gap-2">
                  {invited.map((m) => (
                    <li key={m.userId} className="flex items-center gap-1 rounded-full border border-line py-0.5 pl-2.5 pr-0.5 text-xs text-ink-dim" data-testid="crew-invited">
                      {m.userId === me ? 'You' : m.name}
                      {m.userId !== me && <SafetyMenu rider={{ userId: m.userId, name: m.name }} onReported={reload} onBlocked={reload} />}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Ask a friend in" subtitle="Anyone in the crew can ask their friends. Crew-mates who aren’t friends see each other’s name, photo and totals, never their rides." />
          <CardBody className="flex flex-wrap gap-2">
            {canInvite.length === 0 ? (
              <p className="text-sm text-ink-dim">All your friends are in already, or asked.</p>
            ) : (
              <>
                <Select value={invite} onChange={(e) => setInvite(e.target.value)} aria-label="Friend" className="w-auto min-w-48">
                  <option value="">Choose a friend</option>
                  {canInvite.map((f) => (
                    <option key={f.userId} value={f.userId}>
                      {f.name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="md"
                  variant="primary"
                  disabled={busy || !invite}
                  onClick={() =>
                    void act(
                      async () => {
                        const r = await community.inviteToCrew(crew.id, invite)
                        if (r === 'full') throw new Error('The crew is full: twenty is the most.')
                      },
                      () => setInvite(''),
                    ).then(() => setBump((b) => b + 1))
                  }
                  data-testid="crew-invite-send"
                >
                  <UserPlus className="size-4" /> Ask them in
                </Button>
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </>,
  )
}

/** The journey a crew rides together, with every member's distance since it began counting. */
function CrewJourney({ crew, owner, busy, onSet }: { crew: Crew; owner: boolean; busy: boolean; onSet: (courseId: string | null) => void }) {
  const units = useSettings((s) => s.units)
  const outline = useCourseOutline(crew.journeyCourse)
  const [pick, setPick] = useState('')
  const [total, setTotal] = useState<{ key: string; m: number } | null>(null)
  const journeyKey = `${crew.id}|${crew.journeyCourse}|${crew.journeyStartedAt}`
  const distanceM = total?.key === journeyKey ? total.m : null
  useEffect(() => {
    if (!crew.journeyCourse || !crew.journeyStartedAt) return
    let live = true
    community
      .crewBoard(crew.id, crew.journeyStartedAt, Date.now() + 86_400_000)
      .then((b) => live && setTotal({ key: journeyKey, m: b.filter((m) => m.status === 'member').reduce((s, m) => s + m.distanceM, 0) }))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [crew.id, crew.journeyCourse, crew.journeyStartedAt, journeyKey])
  const course = JOURNEY_CHOICES.find((c) => c.id === crew.journeyCourse) ?? null
  const share = course && distanceM !== null ? Math.min(1, distanceM / course.lengthM) : null
  const pts = (xs: [number, number][]) => xs.map(([x, y]) => `${(4 + x * 92).toFixed(1)},${(4 + y * 92).toFixed(1)}`).join(' ')
  const cut = outline && share !== null ? Math.max(1, Math.round(share * (outline.length - 1))) : 0
  return (
    <Card>
      <CardHeader title="Crew journey" subtitle={
          course && crew.journeyStartedAt
            ? `Since ${new Date(crew.journeyStartedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: everyone’s distance moves one dot`
            : 'Ride a journey together: everyone’s distance counts towards it'
        } />
      <CardBody className="flex flex-wrap items-center gap-5">
        {course ? (
          <>
            <svg viewBox="0 0 100 100" className="size-28 shrink-0" role="img" aria-label={`${course.name} route`}>
              {outline && <polyline points={pts(outline)} fill="none" className="stroke-line-strong" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />}
              {outline && share !== null && <polyline points={pts(outline.slice(0, cut + 1))} fill="none" stroke="var(--color-speed)" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />}
            </svg>
            <div className="min-w-0 flex-1">
              <div className="font-display text-xl font-bold">{course.name}</div>
              {share !== null && distanceM !== null ? (
                <div className="text-sm text-ink-dim">
                  {formatMetric('distance', distanceM, units)} of {formatMetric('distance', course.lengthM, units)} ({Math.floor(share * 100)} %){share >= 1 ? '. Finished, together.' : ''}
                </div>
              ) : (
                <div className="text-sm text-ink-dim">Adding up the crew’s distance…</div>
              )}
            </div>
            {owner && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSet(null)}>
                Stop the journey
              </Button>
            )}
          </>
        ) : owner ? (
          <div className="flex flex-wrap gap-2">
            <Select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Journey" className="w-auto min-w-56">
              <option value="">Choose a journey</option>
              {JOURNEY_CHOICES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatMetric('distance', c.lengthM, units)})
                </option>
              ))}
            </Select>
            <Button size="md" variant="primary" disabled={busy || !pick} onClick={() => onSet(pick)}>
              <MapPinned className="size-4" /> Set off
            </Button>
          </div>
        ) : (
          <p className="text-sm text-ink-dim">Whoever started the crew can pick one.</p>
        )}
      </CardBody>
    </Card>
  )
}
