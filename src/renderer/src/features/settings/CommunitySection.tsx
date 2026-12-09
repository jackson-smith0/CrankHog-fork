import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ExternalLink } from 'lucide-react'
import type { BlockedRider } from '@cloud/community'
import { hasBlockedWords } from '@core/community/filter'
import { agreedToTerms } from '@core/community/safety'
import { WORDS_REFUSED } from '@cloud/community'
import type { AppSettings } from '@shared/settings'
import type { SharePrefs } from '@core/community/share'
import { TERMS_URL } from '@core/support/contact'
import { community } from '../../community/client'
import { publishNow, refreshCommunity, useCommunity } from '../../community/runtime'
import { aiReady } from '../../coach/quips'
import { useCloud } from '../../cloud/runtime'
import { bridge } from '../../platform/bridge'
import { patchSettings, useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { Field, Input, Section, Switch } from '../../ui/form'
import { RiderFace } from '../community/shared'
import { ContactEmail } from '../support/ContactEmail'

const OPTIONS: { key: keyof SharePrefs; label: string; hint: string }[] = [
  { key: 'details', label: 'The whole ride', hint: 'Friends can open a ride and see what you see in History: every number, the laps, time in zones and the power curve. Off: just the card in their feed.' },
  { key: 'charts', label: 'Charts', hint: 'Power, cadence, heart rate and speed through the ride, second by second.' },
  { key: 'heartRate', label: 'Heart rate', hint: 'Average and max, time in heart-rate zones, and the heart-rate chart.' },
  { key: 'ftpWeight', label: 'FTP and weight', hint: 'Your FTP and weight on your profile and on each ride, and the W/kg and intensity worked out from them. Off also takes you off the W/kg leaderboard.' },
  { key: 'notes', label: 'Notes and debrief', hint: 'Your effort rating, your notes, and the coach’s debrief.' },
]

/** The riders you blocked, each with Unblock. */
function BlockedRiders() {
  const [blocked, setBlocked] = useState<BlockedRider[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    community
      .blocks()
      .then((b) => live && setBlocked(b))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [])
  const unblock = async (r: BlockedRider) => {
    setBusy(r.userId)
    try {
      await community.unblock(r.userId)
      setBlocked((b) => (b ?? []).filter((x) => x.userId !== r.userId))
      await refreshCommunity()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  if (error) return <div className="pt-2 text-sm text-bad">{error}</div>
  if (!blocked) return <div className="pt-2 text-sm text-ink-faint">Loading…</div>
  if (blocked.length === 0) return <div className="pt-2 text-sm text-ink-dim">Nobody. Block a rider from the menu by their name in Community.</div>
  return (
    <ul className="divide-y divide-line" data-testid="blocked-riders">
      {blocked.map((r) => (
        <li key={r.userId} className="flex items-center gap-3 py-2">
          <RiderFace rider={r} size="sm" />
          <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
          <Button size="sm" variant="ghost" disabled={busy === r.userId} onClick={() => void unblock(r)}>
            Unblock
          </Button>
        </li>
      ))}
    </ul>
  )
}

/** Blocked riders, the terms, and how to report something. */
function SafetySection() {
  const signedIn = useCloud((s) => s.status.signedIn)
  const agreed = useSettings((s) => s.community.termsAgreed)
  return (
    <Section title="Blocking and reporting" description="Report a ride, comment or rider from the menu by it in Community. It disappears for you at once, and the developer acts on every report within 24 hours.">
      <Field label="Blocked riders" hint="They can’t see your rides or comments, or find or add you. Unblocking doesn’t make you friends again.">
        {signedIn ? <BlockedRiders /> : <div className="pt-2 text-sm text-ink-dim">Sign in to see them.</div>}
      </Field>
      <Field label="Community terms" hint={agreedToTerms(agreed) ? 'You agreed to these.' : 'You’ll be asked to agree when you open Community.'}>
        <button type="button" className="inline-flex items-center gap-1 pt-2 text-sm text-accent underline underline-offset-2" onClick={() => void bridge().invoke('files.openUrl', { url: TERMS_URL })}>
          Read the terms <ExternalLink className="size-3.5" />
        </button>
      </Field>
      <Field label="Contact" hint="For a report, a question, or anything else.">
        <div className="pt-2 text-sm">
          <ContactEmail subject="CrankHog Community" />
        </div>
      </Field>
    </Section>
  )
}

/** Saves a Community setting and puts it in front of friends; `say` hears how that went, `done` is what it says after. */
type SaveCommunity = (patch: Partial<AppSettings['community']>, say?: (msg: string | null) => void, done?: string) => Promise<void>

/** Your profile page: what's on it, your status line, your race, and the coach's shout-outs. */
function ProfileSection({ save, signedIn }: { save: SaveCommunity; signedIn: boolean }) {
  const prefs = useSettings((s) => s.community)
  const me = useCommunity((s) => s.profile?.userId ?? null)
  const [status, setStatus] = useState(prefs.status ?? '')
  const [statusMsg, setStatusMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const saveProfile = (patch: Partial<AppSettings['community']>) => save(patch, setMsg, 'Your friends see your profile this way now.')
  const [ai, setAi] = useState<boolean | null>(null)
  useEffect(() => {
    let live = true
    void aiReady()
      .then((r) => live && setAi(r))
      .catch(() => live && setAi(false))
    return () => {
      live = false
    }
  }, [])
  const saveStatus = async () => {
    const v = status.trim()
    if (v && hasBlockedWords(v)) return setStatusMsg({ text: WORDS_REFUSED, bad: true })
    setStatusMsg(null)
    // said beside the status line, not in Sharing with friends above
    await save({ status: v || null }, (m) => setStatusMsg(m ? { text: m, bad: false } : null), v ? 'Your friends see your new status now.' : 'Your status line is gone for your friends too.')
  }
  return (
    <Section
      title="Your profile"
      description={
        <>
          What friends see when they open your profile: your awards, lifetime totals, a year of training, your power curve, form, training levels and the journeys you’ve ridden, worked out on this device from your whole History.
          {signedIn && me && (
            <>
              {' '}
              <Link to="/community/rider/$userId" params={{ userId: me }} className="text-accent underline underline-offset-2">
                See your profile
              </Link>
              .
            </>
          )}
        </>
      }
    >
      <Field label="Show my awards and totals" hint="Off: friends see your name, photo and status, and your rides in the feed, but not your profile card. The power curve goes only with “The whole ride” on.">
        <Switch checked={prefs.awards} onChange={(v) => void saveProfile({ awards: v })} label={prefs.awards ? 'On' : 'Off'} />
      </Field>
      <Field label="My next race" hint="Your next A race (or the nearest race) from the calendar, with a countdown, on your profile. Friends can send you a cheer for it, which waits on your Home screen.">
        <Switch checked={prefs.shareRace} disabled={!prefs.awards} onChange={(v) => void saveProfile({ shareRace: v })} label={prefs.shareRace ? 'On' : 'Off'} />
      </Field>
      <Field label="Status line" hint="A few words under your name: what you’re training for, or why you’re quiet.">
        <div className="flex max-w-md gap-2 pt-1">
          <Input value={status} onChange={(e) => setStatus(e.target.value.slice(0, 80))} onKeyDown={(e) => e.key === 'Enter' && void saveStatus()} placeholder="Building for Leadville" aria-label="Status line" />
          <Button size="md" variant="secondary" disabled={(prefs.status ?? '') === status.trim()} onClick={() => void saveStatus()}>
            Save
          </Button>
        </div>
        {statusMsg && (
          <div className={statusMsg.bad ? 'pt-1 text-xs text-bad' : 'pt-1 text-xs text-ink-dim'} role={statusMsg.bad ? 'alert' : 'status'}>
            {statusMsg.text}
          </div>
        )}
      </Field>
      <Field
        label="Coach shout-outs"
        hint={
          ai === false
            ? 'Needs AI set up in Settings → Coach. Then, when you set a best, your coach writes a line about it and friends see it on the ride.'
            : 'When you set a best (a power best, a new FTP, an award), your coach writes a line about it, in their own voice, and friends see it on the ride.'
        }
      >
        <Switch checked={prefs.shoutouts} onChange={(v) => void saveProfile({ shoutouts: v })} label={prefs.shoutouts ? 'On' : 'Off'} />
      </Field>
      {msg && (
        <div className="py-2 text-sm text-ink-dim" role="status">
          {msg}
        </div>
      )}
    </Section>
  )
}


/** What friends get of your rides (everything starts on), and blocking and reporting. */
export function CommunitySection() {
  const signedIn = useCloud((s) => s.status.signedIn)
  const prefs = useSettings((s) => s.community)
  const agreed = agreedToTerms(prefs.termsAgreed)
  const [msg, setMsg] = useState<string | null>(null)

  const save: SaveCommunity = async (patch, say = setMsg, done = 'Your friends see your rides this way now.') => {
    await patchSettings({ community: { ...prefs, ...patch } })
    if (!signedIn) return
    say('Updating what your friends see…')
    try {
      await publishNow()
      say(done)
    } catch {
      say('Saved. Your friends see the change after the next sync.')
    }
  }

  return (
    <>
      <Section
        title="Sharing with friends"
        description="What your friends see of your rides on the Community page. Only friends, only rides from the last five weeks, and never simulated rides or where you rode. Changes reach your rides already shared within a minute."
      >
        <Field
          label="Share my rides with friends"
          hint={
            agreed || prefs.shareRides
              ? 'Off: friends don’t see your rides at all, and you drop off their time, distance and challenge boards.'
              : 'Agree to the Community terms on the Community page first.'
          }
        >
          {/* off any time; back on only once the rider has agreed to the terms */}
          <Switch checked={prefs.shareRides} disabled={!agreed && !prefs.shareRides} onChange={(v) => void save({ shareRides: v, sharingPaused: false })} label={prefs.shareRides ? 'On' : 'Off'} />
        </Field>
        {OPTIONS.map((o) => (
          <Field key={o.key} label={o.label} hint={o.hint}>
            <Switch
              checked={prefs.share[o.key]}
              disabled={!prefs.shareRides}
              onChange={(v) => void save({ share: { ...prefs.share, [o.key]: v } })}
              label={prefs.share[o.key] ? 'On' : 'Off'}
            />
          </Field>
        ))}
        {msg && (
          <div className="py-2 text-sm text-ink-dim" role="status">
            {msg}
          </div>
        )}
      </Section>
      <ProfileSection save={save} signedIn={signedIn} />
      <SafetySection />
    </>
  )
}
