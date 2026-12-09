// Crews: small groups (a family, a team, the Tuesday lot) with their own
// board, and a journey they can ride together. A member asks their friends in.
import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Check, Flag, Plus, Users, X } from 'lucide-react'
import { hasBlockedWords } from '@core/community/filter'
import { WORDS_REFUSED, type Crew } from '@cloud/community'
import { community } from '../../community/client'
import { refreshCommunity } from '../../community/runtime'
import { openReport } from '../../community/safety'
import { Button } from '../../ui/Button'
import { Input } from '../../ui/form'
import { Empty } from './shared'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Your crews, invitations to others, and starting one. */
export function CrewsTab() {
  const [crews, setCrews] = useState<Crew[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  // each said where it happened: starting a crew, or answering an invitation
  const [msg, setMsg] = useState<string | null>(null)
  const [answerMsg, setAnswerMsg] = useState<string | null>(null)

  const load = () =>
    community
      .crews()
      .then(setCrews)
      .catch((e: unknown) => setError(errorText(e)))
  useEffect(() => {
    void load()
  }, [])

  const create = async () => {
    const n = name.trim()
    if (!n) return
    if (hasBlockedWords(n)) return setMsg(WORDS_REFUSED)
    setBusy(true)
    setMsg(null)
    try {
      await community.createCrew(n)
      setName('')
      await load()
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const answer = async (c: Crew, accept: boolean) => {
    setBusy(true)
    setAnswerMsg(null)
    try {
      await community.answerCrew(c.id, accept)
      // the badge and the inbox count the invitation until the store hears
      await Promise.all([load(), refreshCommunity()])
    } catch (e) {
      setAnswerMsg(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const reported = () => void Promise.all([load(), refreshCommunity()])

  if (error) return <Empty title="Couldn’t load your crews">{error}</Empty>
  if (!crews) return <div className="py-10 text-center text-sm text-ink-dim">Loading…</div>
  const invites = crews.filter((c) => c.myStatus === 'invited')
  const mine = crews.filter((c) => c.myStatus === 'member')
  return (
    <div className="space-y-4">
      {invites.length > 0 && (
        <section className="rounded-2xl border border-line bg-panel p-5">
          <div className="eyebrow mb-2">Asked to join</div>
          <ul className="divide-y divide-line">
            {invites.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2" data-testid="crew-invite">
                <Users className="size-4 text-ink-faint" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="truncate font-semibold">{c.name}</div>
                  <div className="text-xs text-ink-faint">
                    {c.invitedBy ? `${c.invitedBy} asked you in` : 'You were asked in'} · {c.members} {c.members === 1 ? 'member' : 'members'}
                  </div>
                </div>
                <Button size="sm" variant="primary" disabled={busy} onClick={() => void answer(c, true)}>
                  <Check className="size-3.5" /> Join
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void answer(c, false)} aria-label={`Turn down ${c.name}`}>
                  <X className="size-3.5" />
                </Button>
                <button
                  type="button"
                  onClick={() => openReport({ kind: 'crew', id: c.id, rider: { userId: c.owner, name: 'the crew’s founder' } }, reported)}
                  className="p-1 text-ink-faint hover:text-bad"
                  aria-label="Report this crew’s name"
                  data-testid="crew-invite-report"
                >
                  <Flag className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {answerMsg && (
            <p className="mt-2 text-sm text-bad" role="alert">
              {answerMsg}
            </p>
          )}
        </section>
      )}
      {mine.length === 0 ? (
        <Empty title="Ride as a crew">A crew is a small group with its own board and a journey you ride together. Start one and ask your friends in.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {mine.map((c) => (
            <li key={c.id}>
              <Link to="/community/crew/$crewId" params={{ crewId: c.id }} className="block rounded-2xl border border-line bg-panel p-5 hover:border-line-strong" data-testid="crew">
                <div className="font-display text-xl font-bold">{c.name}</div>
                <div className="text-sm text-ink-dim">
                  {c.members} {c.members === 1 ? 'member' : 'members'}
                  {c.journeyCourse ? ' · riding a journey together' : ''}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section className="rounded-2xl border border-line bg-panel p-5">
        <div className="eyebrow mb-2">Start a crew</div>
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} onKeyDown={(e) => e.key === 'Enter' && void create()} placeholder="The Tuesday lot" aria-label="Crew name" />
          <Button size="md" variant="primary" disabled={busy || !name.trim()} onClick={() => void create()} data-testid="crew-create">
            <Plus className="size-4" /> Start crew
          </Button>
        </div>
        {msg && (
          <p className="mt-2 text-sm text-bad" role="alert">
            {msg}
          </p>
        )}
      </section>
    </div>
  )
}
