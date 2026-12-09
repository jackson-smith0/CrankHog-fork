import { useState, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { agreedToTerms, COMMUNITY_TERMS } from '@core/community/safety'
import { TERMS_URL } from '@core/support/contact'
import { answerCommunityTerms } from '../../community/runtime'
import { bridge } from '../../platform/bridge'
import { useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'

/** The terms as a list, with the link to the full text. */
export function TermsList() {
  return (
    <>
      <ul className="space-y-3">
        {COMMUNITY_TERMS.map((t) => (
          <li key={t} className="flex gap-3 text-sm">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
            <span>{t}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="mt-4 inline-flex items-center gap-1 text-sm text-accent underline underline-offset-2" onClick={() => void bridge().invoke('files.openUrl', { url: TERMS_URL })}>
        Read the full terms <ExternalLink className="size-3.5" />
      </button>
    </>
  )
}

/**
 * Community until the rider agrees to its terms: the terms. Riders agree as
 * they sign up, and riders already signed in are asked once when the app opens
 * (TermsPrompt), so this is for a rider who said "Not now" there, or when the
 * terms change (COMMUNITY_TERMS_VERSION). On a page of its own (a profile, a
 * crew, a friend's ride), pass `back`: the terms then get the page's margins,
 * start below the window's drag strip, and have the way back above them.
 */
export function TermsGate({ children, back }: { children: ReactNode; back?: ReactNode }) {
  const agreed = useSettings((s) => s.community.termsAgreed)
  if (agreedToTerms(agreed)) return <>{children}</>
  if (back === undefined) return <CommunityTerms />
  return (
    // below the window's drag strip (AppShell), which would swallow the clicks
    <div className="mx-auto max-w-5xl px-4 pb-12 pt-12 md:px-8 md:pt-14">
      {back}
      <div className="mt-4">
        <CommunityTerms />
      </div>
    </div>
  )
}

function CommunityTerms() {
  const paused = useSettings((s) => s.community.sharingPaused)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const agree = async () => {
    setBusy(true)
    setError(null)
    try {
      await answerCommunityTerms(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="mx-auto max-w-2xl rounded-2xl border border-line bg-panel p-5 md:p-7" data-testid="community-terms">
      <div className="eyebrow">Before you start</div>
      <h2 className="mt-1 font-display text-2xl font-bold">Community terms</h2>
      <p className="mt-2 text-sm text-ink-dim">
        Community is for riders who know each other. Agree to these before you add friends, share your rides or comment.
        {paused && ' Agreeing starts sharing your rides with your friends again.'}
      </p>
      <div className="mt-5">
        <TermsList />
      </div>
      {error && (
        <p className="mt-4 text-sm text-bad" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void agree()} data-testid="agree-terms">
          I agree
        </Button>
      </div>
    </section>
  )
}
