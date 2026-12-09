import { useRef, useState } from 'react'
import { DropdownMenu } from 'radix-ui'
import { Ban, Flag, MoreHorizontal } from 'lucide-react'
import { REPORT_NOTE_MAX, REPORT_PROMISE, REPORT_REASONS, type ReportReason } from '@core/community/safety'
import { community } from '../../community/client'
import { refreshCommunity } from '../../community/runtime'
import { openBlock, openReport, safetyStore, useSafety, type ReportTarget, type RiderRef } from '../../community/safety'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { cn } from '../../ui/cn'
import { ContactEmail } from '../support/ContactEmail'

const area =
  'no-drag w-full resize-y rounded-xl border border-line bg-panel-2 px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

function titleFor(t: ReportTarget): string {
  if (t.kind === 'ride') return 'Report this ride'
  if (t.kind === 'comment') return 'Report this comment'
  if (t.kind === 'cheer') return 'Report this cheer'
  if (t.kind === 'gift') return 'Report this workout'
  if (t.kind === 'crew') return 'Report this crew’s name'
  if (t.kind === 'challenge') return 'Report this challenge’s name'
  return `Report ${t.rider.name}`
}

function ReportForm({ target, onClose }: { target: ReportTarget & { onDone?: (blocked: boolean) => void }; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')
  const [alsoBlock, setAlsoBlock] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  // whether the rider was blocked too, once the report is in
  const [sent, setSent] = useState<{ blocked: boolean } | null>(null)
  /**
   * Closes the form, then hides what was reported. In that order: `onDone` can leave the page (a profile goes back
   * to Community), and the page it lands on mounts its own dialogs, which would show a form still in the store.
   */
  const close = () => {
    onClose()
    if (sent) target.onDone?.(sent.blocked)
  }

  const send = async () => {
    if (!reason) return
    setBusy(true)
    setError(null)
    try {
      await community.report(target.kind, target.id, reason, note.trim() || null)
      if (alsoBlock) await community.block(target.rider.userId)
      // friends and names again: a reported rider shows as "Rider" now, a blocked one not at all
      await refreshCommunity()
      // what was reported is hidden once the rider has read this and closed it (close)
      setSent({ blocked: alsoBlock })
      setDone(
        alsoBlock
          ? `Thanks. It’s hidden, ${target.rider.name} is blocked, and the developer will act on your report within 24 hours.`
          : 'Thanks. It’s hidden for you now, and the developer will act on your report within 24 hours.',
      )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && close()}
      title={titleFor(target)}
      description={done ? undefined : REPORT_PROMISE}
      footer={
        done ? (
          <Button variant="primary" onClick={close} data-testid="report-close">
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="danger" disabled={!reason || busy} onClick={() => void send()} data-testid="report-send">
              <Flag className="size-4" /> Report
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="space-y-3 text-sm" role="status" data-testid="report-done">
          <p>{done}</p>
          <p className="text-ink-dim">
            Anything else: <ContactEmail subject="CrankHog report" />.
          </p>
        </div>
      ) : (
        <div className="space-y-4" data-testid="report-form">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">What’s wrong with it?</legend>
            <div className="space-y-1">
              {REPORT_REASONS.map((r) => (
                <label key={r.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm', reason === r.id ? 'border-accent bg-accent/5' : 'border-line hover:bg-panel-2')}>
                  <input type="radio" name="report-reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="accent-accent" />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-medium">
            Anything the developer should know <span className="font-normal text-ink-faint">(optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, REPORT_NOTE_MAX))} rows={3} className={cn(area, 'mt-1')} />
          </label>
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" checked={alsoBlock} onChange={(e) => setAlsoBlock(e.target.checked)} className="mt-0.5 accent-accent" data-testid="report-also-block" />
            <span>
              Block {target.rider.name} too
              <span className="block text-xs text-ink-faint">You stop being friends and stop seeing each other’s rides and comments.</span>
            </span>
          </label>
          {error && (
            <p className="text-sm text-bad" role="alert">
              {error}
            </p>
          )}
          <p className="text-xs text-ink-faint">
            Or write to <ContactEmail subject="CrankHog report" />.
          </p>
        </div>
      )}
    </Dialog>
  )
}

function BlockQuestion({ rider, onClose }: { rider: RiderRef & { onDone?: () => void }; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const block = async () => {
    setBusy(true)
    setError(null)
    try {
      await community.block(rider.userId)
      await refreshCommunity()
      // closed first: onDone can leave the page, and the next page's dialogs read the same store
      onClose()
      rider.onDone?.()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Block ${rider.name}?`}
      description="You stop being friends, and neither of you sees the other’s rides, comments or kudos, here or on a friend you share. They can’t find or add you again. CrankHog doesn’t tell them. You can unblock them in Settings → Community."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void block()} data-testid="block-confirm">
            <Ban className="size-4" /> Block
          </Button>
        </>
      }
    >
      {error ? (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      ) : (
        <p className="text-sm text-ink-dim">
          If they did something that breaks the Community terms, report it as well, so the developer can act on it.
        </p>
      )}
    </Dialog>
  )
}

/** The report form and the block question, for whatever asked for them (community/safety.ts). Mount once per page. */
export function SafetyDialogs() {
  const report = useSafety((s) => s.report)
  const block = useSafety((s) => s.block)
  return (
    <>
      {report && <ReportForm key={`${report.kind}:${report.id}`} target={report} onClose={() => safetyStore.setState({ report: null })} />}
      {block && <BlockQuestion key={block.userId} rider={block} onClose={() => safetyStore.setState({ block: null })} />}
    </>
  )
}

const item = 'flex cursor-default select-none items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink outline-none data-[highlighted]:bg-panel-2'

/**
 * The "…" menu by another rider's ride, name or request: report the ride (when
 * there is one), report the rider, block them.
 */
export function SafetyMenu({
  rider,
  activityId,
  onReported,
  onBlocked,
  className,
}: {
  rider: RiderRef
  activityId?: string
  /** After a report (and not a block): hide what was reported. */
  onReported?: (kind: 'ride' | 'rider') => void
  /** After a block, from the menu or the report form: hide everything of theirs. */
  onBlocked?: () => void
  className?: string
}) {
  // A dialog opened while the menu closes loses to the menu handing focus back to its button, which the dialog
  // takes for a click outside it. So a choice waits for the menu to close, and keeps the focus from going back.
  const chosen = useRef<(() => void) | null>(null)
  const choose = (fn: () => void) => {
    chosen.current = fn
  }
  const afterClose = (e: Event) => {
    const fn = chosen.current
    if (!fn) return
    chosen.current = null
    e.preventDefault()
    fn()
  }
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button size="iconSm" variant="ghost" className={className} aria-label={`Report or block ${rider.name}`} data-testid="safety-menu">
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} onCloseAutoFocus={afterClose} className="z-50 min-w-52 rounded-xl border border-line-strong bg-panel p-1 shadow-xl">
          {activityId && (
            <DropdownMenu.Item className={item} onSelect={() => choose(() => openReport({ kind: 'ride', id: activityId, rider }, (blocked) => (blocked ? onBlocked?.() : onReported?.('ride'))))} data-testid="report-ride">
              <Flag className="size-4 text-ink-faint" /> Report this ride
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item className={item} onSelect={() => choose(() => openReport({ kind: 'rider', id: rider.userId, rider }, (blocked) => (blocked ? onBlocked?.() : onReported?.('rider'))))} data-testid="report-rider">
            <Flag className="size-4 text-ink-faint" /> Report {rider.name}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={cn(item, 'text-bad')} onSelect={() => choose(() => openBlock(rider, onBlocked))} data-testid="block-rider">
            <Ban className="size-4" /> Block {rider.name}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** The small flag on another rider's comment. */
export function ReportCommentButton({ commentId, rider, onDone }: { commentId: string; rider: RiderRef; onDone: (blocked: boolean) => void }) {
  return (
    <button type="button" onClick={() => openReport({ kind: 'comment', id: commentId, rider }, onDone)} className="p-1 text-ink-faint hover:text-bad" aria-label="Report comment" data-testid="report-comment">
      <Flag className="size-3.5" />
    </button>
  )
}
