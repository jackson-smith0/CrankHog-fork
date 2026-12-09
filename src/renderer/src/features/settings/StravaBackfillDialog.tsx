import { useState } from 'react'
import { STRAVA_BACKFILL_DAYS } from '@core/ride/upload-policy'
import type { RideSummary } from '@core/ride/types'
import { sendRidesToStrava } from '../../db/rides-repo'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { formatDateTime, formatDuration } from '../../ui/format'

const rides = (n: number) => `${n} ride${n === 1 ? '' : 's'}`

/** What the Strava section says once the rider has chosen. */
function sentNotice(queued: number, failed: number): string {
  if (queued === 0) return 'Couldn’t queue those rides for Strava. Open one in History and send it from there to see why.'
  const done = `Queued ${rides(queued)} for Strava. They go up one at a time; each ride’s page in History shows how it went.`
  return failed === 0 ? done : `${done} ${rides(failed)} couldn’t be queued; send ${failed === 1 ? 'it' : 'them'} from History.`
}

/**
 * Right after Strava is connected: the rides of the last 30 days that never
 * went (`stravaBackfillRides`), all ticked, for the rider to send or not.
 * Open while `earlier` is set; `onClose` gets what to tell the rider, or null.
 */
export function StravaBackfillDialog({ earlier, onClose }: { earlier: RideSummary[] | null; onClose: (notice: string | null) => void }) {
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const picked = (earlier ?? []).filter((r) => !unticked.has(r.id))

  const close = (notice: string | null) => {
    setUnticked(new Set())
    onClose(notice)
  }
  const send = async () => {
    setBusy(true)
    const { queued, failed } = await sendRidesToStrava(picked)
    setBusy(false)
    close(sentNotice(queued, failed))
  }
  const tick = (id: string, on: boolean) =>
    setUnticked((prev) => {
      const next = new Set(prev)
      if (on) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <Dialog
      open={earlier !== null}
      onOpenChange={(open) => !open && !busy && close(null)}
      title="Send your earlier rides to Strava?"
      description={`These rides from the last ${STRAVA_BACKFILL_DAYS} days haven’t gone to Strava. Untick any you’d rather keep off it.`}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={() => close(null)}>
            Not now
          </Button>
          <Button variant="primary" disabled={busy || picked.length === 0} onClick={() => void send()} data-testid="strava-backfill-send">
            {busy ? 'Sending…' : `Send ${rides(picked.length)}`}
          </Button>
        </>
      }
    >
      <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line" data-testid="strava-backfill">
        {(earlier ?? []).map((r) => (
          <li key={r.id}>
            <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 text-sm hover:bg-panel-2">
              <input type="checkbox" className="mt-1 accent-accent" checked={!unticked.has(r.id)} disabled={busy} onChange={(e) => tick(r.id, e.target.checked)} />
              <span>
                <span className="block font-semibold">{r.name}</span>
                <span className="block text-xs text-ink-dim">
                  {formatDateTime(r.startedAt)} · {formatDuration(r.movingS)}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
