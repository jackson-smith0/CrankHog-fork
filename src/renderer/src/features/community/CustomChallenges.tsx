// Custom challenges: a goal over dates that any rider sets and asks friends
// to. Everyone who joins is on its board, worked out from their shared rides.
import { useEffect, useState } from 'react'
import { Check, Flag, Plus, Trash2, X } from 'lucide-react'
import type { ChallengeRow, CustomChallenge } from '@cloud/community'
import { hasBlockedWords } from '@core/community/filter'
import { CHALLENGE_METRICS, METRIC_LABEL, type SocialMetric } from '@core/community/social'
import { dateKey } from '@core/workout/schedule'
import { WORDS_REFUSED } from '@cloud/community'
import { community } from '../../community/client'
import { refreshCommunity, useCommunity } from '../../community/runtime'
import { openReport } from '../../community/safety'
import { useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Input, Select } from '../../ui/form'
import { useNow } from '../../ui/useNow'
import { formatMetric, goalUnit, goalValue } from './metric'
import { SafetyMenu } from './safety'
import { RiderFace } from './shared'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const DAY = 86_400_000

/** A label over its control: the dialog is too narrow for Settings' side-by-side fields. */
function Stacked({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-faint">{hint}</span>}
    </label>
  )
}

function Bar({ value, goal }: { value: number; goal: number }) {
  const pct = Math.min(100, (value / goal) * 100)
  return (
    <div className="h-2 overflow-hidden rounded-full bg-panel-3" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={pct >= 100 ? 'h-full bg-good' : 'h-full bg-accent'} style={{ width: `${pct}%` }} />
    </div>
  )
}

function ChallengeCard({ c, me }: { c: CustomChallenge; me: string }) {
  const units = useSettings((s) => s.units)
  const now = useNow(60_000)
  const [board, setBoard] = useState<ChallengeRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // after a report or a block from the board
  const [bump, setBump] = useState(0)
  // again after joining or leaving, or anyone else's coming or going
  useEffect(() => {
    let live = true
    community
      .challengeBoard(c.id)
      .then((b) => live && setBoard(b))
      .catch(() => live && setBoard([]))
    return () => {
      live = false
    }
  }, [c.id, c.myStatus, c.members, bump])
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      await refreshCommunity()
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const reload = () => setBump((b) => b + 1)
  const joined = (board ?? []).filter((r) => r.status === 'joined').sort((a, b) => b.value - a.value)
  const started = now >= c.startsAt
  const over = now >= c.endsAt
  const daysLeft = Math.max(0, Math.ceil((c.endsAt - now) / DAY))
  const when = over ? 'Finished' : !started ? `Starts ${new Date(c.startsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : daysLeft === 1 ? 'Last day' : `${daysLeft} days left`
  return (
    <section className="flex flex-col rounded-2xl border border-line bg-panel p-5" data-testid="custom-challenge">
      <div className="flex items-start justify-between gap-2">
        <div className="eyebrow">{when}</div>
        {c.owner !== me && (
          <button type="button" onClick={() => openReport({ kind: 'challenge', id: c.id, rider: { userId: c.owner, name: c.ownerName } }, () => void refreshCommunity())} className="p-1 text-ink-faint hover:text-bad" aria-label="Report this challenge’s name">
            <Flag className="size-3.5" />
          </button>
        )}
      </div>
      <h3 className="mt-1 font-display text-2xl font-bold">{c.title}</h3>
      <p className="text-sm text-ink-dim">
        {formatMetric(c.metric, c.goal, units)} of {METRIC_LABEL[c.metric].toLowerCase()}, {new Date(c.startsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} to{' '}
        {new Date(c.endsAt - 1).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}. Set by {c.owner === me ? 'you' : c.ownerName}.
      </p>
      <ul className="mt-4 space-y-2">
        {!board && <li className="text-sm text-ink-dim">Loading…</li>}
        {joined.map((r) => (
          <li key={r.userId} className="flex items-center gap-2 text-sm">
            <RiderFace rider={r} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between">
                <span className="truncate">{r.userId === me ? 'You' : r.name}</span>
                <span className="font-display font-bold tabular-nums">{formatMetric(c.metric, r.value, units)}</span>
              </div>
              <Bar value={r.value} goal={c.goal} />
            </div>
            {r.userId !== me && <SafetyMenu rider={{ userId: r.userId, name: r.name }} onReported={reload} onBlocked={reload} />}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {c.myStatus === 'invited' ? (
          <>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => void act(() => community.answerChallenge(c.id, true))}>
              <Check className="size-3.5" /> Join
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => community.answerChallenge(c.id, false))}>
              <X className="size-3.5" /> No thanks
            </Button>
          </>
        ) : c.owner === me ? (
          confirm ? (
            <>
              <Button size="sm" variant="danger" disabled={busy} onClick={() => void act(() => community.deleteChallenge(c.id))}>
                Delete challenge
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
              <Trash2 className="size-3.5" /> Delete
            </Button>
          )
        ) : (
          !over && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => community.answerChallenge(c.id, false))}>
              Leave
            </Button>
          )
        )}
      </div>
      {msg && (
        <p className="pt-2 text-sm text-bad" role="alert">
          {msg}
        </p>
      )}
    </section>
  )
}

function NewChallenge({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const units = useSettings((s) => s.units)
  const everyone = useCommunity((s) => s.friends)
  const friends = everyone.filter((f) => f.direction === 'friend')
  const now = useNow(60_000)
  const [title, setTitle] = useState('')
  const [metric, setMetric] = useState<SocialMetric>('distance')
  const [goal, setGoal] = useState('200')
  const [from, setFrom] = useState(dateKey(now))
  const [to, setTo] = useState(dateKey(now + 13 * DAY))
  const [invite, setInvite] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const create = async () => {
    const t = title.trim()
    const g = Number(goal)
    const startsAt = new Date(`${from}T00:00:00`).getTime()
    const endsAt = new Date(`${to}T00:00:00`).getTime() + DAY
    if (!t) return setMsg('Give it a name.')
    if (hasBlockedWords(t)) return setMsg(WORDS_REFUSED)
    if (!(g > 0)) return setMsg('Set a goal above zero.')
    if (!(endsAt > startsAt)) return setMsg('It has to end after it starts.')
    if (endsAt <= Date.now()) return setMsg('It has to end today or later.')
    if (endsAt - startsAt > 93 * DAY) return setMsg('Three months is the longest a challenge can run.')
    setBusy(true)
    setMsg(null)
    try {
      await community.createChallenge({ title: t, metric, goal: goalValue(metric, g, units), startsAt, endsAt, invite })
      await refreshCommunity()
      setTitle('')
      setInvite([])
      onOpenChange(false)
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Set a challenge"
      description="Pick a goal and the dates, and ask friends. Rides they share count towards it."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void create()} data-testid="challenge-create">
            Set challenge
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Stacked label="Name">
          <Input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 60))} placeholder="Festive 500" aria-label="Challenge name" />
        </Stacked>
        <div className="grid grid-cols-2 gap-3">
          <Stacked label="What counts">
            <Select value={metric} onChange={(e) => setMetric(e.target.value as SocialMetric)} aria-label="What counts">
              {CHALLENGE_METRICS.map((m) => (
                <option key={m} value={m}>
                  {METRIC_LABEL[m]}
                </option>
              ))}
            </Select>
          </Stacked>
          <Stacked label={`Goal (${goalUnit(metric, units)})`}>
            <Input type="number" min={1} value={goal} onChange={(e) => setGoal(e.target.value)} aria-label="Goal" />
          </Stacked>
          <Stacked label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          </Stacked>
          <Stacked label="To (the whole day)">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
          </Stacked>
        </div>
        <Stacked label="Ask friends" {...(friends.length === 0 ? { hint: 'Add friends first, from the Friends tab.' } : {})}>
          <div className="flex flex-wrap gap-2 pt-1">
            {friends.map((f) => {
              const on = invite.includes(f.userId)
              return (
                <button
                  key={f.userId}
                  type="button"
                  onClick={() => setInvite((xs) => (on ? xs.filter((x) => x !== f.userId) : [...xs, f.userId]))}
                  aria-pressed={on}
                  className={`flex items-center gap-2 rounded-full border px-2 py-1 text-sm ${on ? 'border-accent bg-panel-3' : 'border-line hover:bg-panel-2'}`}
                >
                  <RiderFace rider={f} size="sm" /> {f.name}
                </button>
              )
            })}
          </div>
        </Stacked>
        {msg && (
          <p className="text-sm text-bad" role="alert">
            {msg}
          </p>
        )}
      </div>
    </Dialog>
  )
}

/** Challenges riders set themselves, below the monthly three. */
export function CustomChallenges() {
  const challenges = useCommunity((s) => s.challenges)
  const me = useCommunity((s) => s.profile?.userId ?? '')
  const now = useNow(60_000)
  const [open, setOpen] = useState(false)
  const live = challenges.filter((c) => c.endsAt > now - 7 * DAY)
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">Your challenges</h2>
          <p className="text-sm text-ink-dim">Set your own goal, for any dates up to three months, and ask friends.</p>
        </div>
        <Button size="sm" variant="primary" onClick={() => setOpen(true)} data-testid="challenge-new">
          <Plus className="size-3.5" /> Set a challenge
        </Button>
      </div>
      {live.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong bg-panel px-6 py-6 text-center text-sm text-ink-dim">None running. A Festive 500, a climbing month, ten rides in two weeks: set one and ask your friends.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {live.map((c) => (
            <ChallengeCard key={c.id} c={c} me={me} />
          ))}
        </div>
      )}
      <NewChallenge open={open} onOpenChange={setOpen} />
    </section>
  )
}
