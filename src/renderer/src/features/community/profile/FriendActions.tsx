// Things to do from a friend's profile: start a weekly duel, cheer them on
// before their race, and send them a workout.
import { useEffect, useState } from 'react'
import { Gift, Megaphone, Swords } from 'lucide-react'
import { hasBlockedWords } from '@core/community/filter'
import { giftPayload, workoutHasBlockedWords } from '@core/community/gift'
import { DUEL_METRICS, METRIC_LABEL, duelWeek, type DuelMetric } from '@core/community/social'
import { GIFT_WORDS_REFUSED, WORDS_REFUSED } from '@cloud/community'
import { community } from '../../../community/client'
import { refreshCommunity } from '../../../community/runtime'
import { currentFtp } from '../../../db/athlete-repo'
import { loadLibrary, type LibraryEntry } from '../../../workouts/library'
import { Button } from '../../../ui/Button'
import { Dialog } from '../../../ui/Dialog'
import { Field, Input, Select } from '../../../ui/form'
import { formatDurationShort } from '../../../ui/format'

const area =
  'no-drag w-full resize-y rounded-xl border border-line bg-panel-2 px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none'
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

const METRIC_HINT: Record<DuelMetric, string> = {
  distance: 'Most distance by Monday wins.',
  time: 'Most time in the saddle by Monday wins.',
  climb: 'Most climbing by Monday wins.',
  kj: 'Most work (kJ) by Monday wins.',
  tss: 'Most training load (TSS) by Monday wins.',
}

/** Challenge a friend to this week: one metric, Monday to Monday. Loser owes a coffee. */
export function DuelDialog({ open, onOpenChange, friend }: { open: boolean; onOpenChange: (o: boolean) => void; friend: { userId: string; name: string } }) {
  const [metric, setMetric] = useState<DuelMetric>('distance')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      const { startsAt, endsAt } = duelWeek(Date.now())
      await community.startDuel(friend.userId, metric, startsAt, endsAt)
      await refreshCommunity()
      onOpenChange(false)
    } catch (e) {
      const m = errorText(e)
      setError(/duplicate|unique/i.test(m) ? `You and ${friend.name} already have a duel this week.` : m)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Duel ${friend.name} this week`}
      description="Monday to Monday, from your shared rides. The loser owes the winner a coffee, and their profile says so until the next duel."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void send()} data-testid="duel-send">
            <Swords className="size-4" /> Send the challenge
          </Button>
        </>
      }
    >
      <Field label="What counts" hint={METRIC_HINT[metric]}>
        <Select value={metric} onChange={(e) => setMetric(e.target.value as DuelMetric)} aria-label="What counts">
          {DUEL_METRICS.map((m) => (
            <option key={m} value={m}>
              {METRIC_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}

/** A few words for a friend's race, waiting for them on race day. */
export function CheerDialog({
  open,
  onOpenChange,
  friend,
  race,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  friend: { userId: string; name: string }
  race: { name: string; date: string }
}) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const send = async () => {
    if (hasBlockedWords(body)) return setMsg(WORDS_REFUSED)
    setBusy(true)
    setMsg(null)
    try {
      await community.sendCheer(friend.userId, race.date, race.name, body.trim())
      setBody('')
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
      title={`Cheer ${friend.name} on`}
      description={`For ${race.name}. They’ll see it on their Home screen in the days before, and on race day.`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !body.trim()} onClick={() => void send()} data-testid="cheer-send">
            <Megaphone className="size-4" /> Send the cheer
          </Button>
        </>
      }
    >
      <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, 280))} rows={3} className={area} placeholder="Legs of steel. Pace it, then send it." aria-label="Your cheer" />
      <div className="text-right text-xs text-ink-faint">{280 - body.length} left</div>
      {msg && (
        <p className="text-sm text-bad" role="alert">
          {msg}
        </p>
      )}
    </Dialog>
  )
}

/** Send a friend one of your workouts, with a note. It lands in their library once they take it. */
export function GiftDialog({ open, onOpenChange, friend }: { open: boolean; onOpenChange: (o: boolean) => void; friend: { userId: string; name: string } }) {
  const [library, setLibrary] = useState<LibraryEntry[] | null>(null)
  const [pick, setPick] = useState<string>('')
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    if (!open || library) return
    let live = true
    void currentFtp()
      .then((f) => loadLibrary(f?.ftpW ?? 200))
      .then((l) => live && setLibrary(l.filter((e) => !e.workout.ftpTest)))
    return () => {
      live = false
    }
  }, [open, library])
  const shown = (library ?? []).filter((e) => !query.trim() || e.workout.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 60)
  const chosen = library?.find((e) => e.workout.id === pick) ?? null
  const send = async () => {
    if (!chosen) return
    if (hasBlockedWords(note)) return setMsg(WORDS_REFUSED)
    // its name, description, tags, step names and cues show (and the cues speak) on the friend's ride
    if (workoutHasBlockedWords(chosen.workout)) return setMsg(GIFT_WORDS_REFUSED)
    setBusy(true)
    setMsg(null)
    try {
      await community.sendGift(friend.userId, giftPayload(chosen.workout, chosen.stats.durationS) as unknown as Record<string, unknown>, chosen.workout.name, note.trim() || null)
      setNote('')
      setPick('')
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
      title={`Send ${friend.name} a workout`}
      description="They choose a day for it, and it goes into their library and calendar."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !chosen} onClick={() => void send()} data-testid="gift-send">
            <Gift className="size-4" /> Send it
          </Button>
        </>
      }
    >
      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a workout" aria-label="Find a workout" />
      <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto rounded-xl border border-line" role="listbox" aria-label="Your workouts">
        {!library && <li className="px-3 py-2 text-sm text-ink-dim">Loading your workouts…</li>}
        {library && shown.length === 0 && <li className="px-3 py-2 text-sm text-ink-dim">No workouts by that name.</li>}
        {shown.map((e) => (
          <li key={e.workout.id}>
            <button
              type="button"
              role="option"
              aria-selected={pick === e.workout.id}
              onClick={() => setPick(e.workout.id)}
              className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-panel-2 ${pick === e.workout.id ? 'bg-panel-3' : ''}`}
            >
              <span className="truncate">{e.workout.name}</span>
              <span className="shrink-0 font-display tabular-nums text-ink-dim">
                {formatDurationShort(e.stats.durationS)}{e.stats.tss !== null ? ` · ${Math.round(e.stats.tss)} TSS` : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} rows={2} className={`${area} mt-3`} placeholder="A note, if you like" aria-label="A note" />
      {msg && (
        <p className="text-sm text-bad" role="alert">
          {msg}
        </p>
      )}
    </Dialog>
  )
}
