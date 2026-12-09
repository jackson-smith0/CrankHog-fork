import type { ReactNode } from 'react'
import { bigClimb, bigDistance, bigHours, groupThousands, MONTH_NAMES, type WrappedSummary } from '@core/community/wrapped'
import { useSettings } from '../../stores/settings'
import { formatDurationShort } from '../../ui/format'

/** A friend's year in review, for their profile: the headline numbers, in your units. */
export function WrappedCard({ summary, name }: { summary: WrappedSummary; name: string }) {
  const units = useSettings((s) => s.units)
  const year = summary.year
  const heading = `${name}’s ${year}`
  if (summary.rides === 0) {
    return (
      <section className="rounded-2xl border border-line bg-panel px-5 py-4" aria-label={heading} data-testid="wrapped-card">
        <div className="eyebrow text-ink-faint">Year in review</div>
        <h2 className="mt-1 font-display text-lg font-semibold">{heading}</h2>
        <p className="mt-2 text-sm text-ink-dim">No rides in {year} yet.</p>
      </section>
    )
  }

  const dist = bigDistance(summary.distanceM, units)
  const climb = bigClimb(summary.climbM, units)
  const best20 = summary.bestPower?.find((p) => p.s === 1200)?.w ?? null
  const longest = summary.longest
  return (
    <section className="rounded-2xl border border-line bg-panel px-5 py-4" aria-label={heading} data-testid="wrapped-card">
      <div className="eyebrow text-ink-faint">Year in review</div>
      <h2 className="mt-1 font-display text-lg font-semibold">{heading}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Num label="Distance" value={dist.value} unit={dist.unit} />
        <Num label="Time" value={bigHours(summary.movingS)} unit="h" />
        <Num label="Climbing" value={climb.value} unit={climb.unit} />
        <Num label="Rides" value={groupThousands(summary.rides)} />
      </dl>
      <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 border-t border-line pt-3 text-sm sm:grid-cols-3">
        {summary.topMonth && (
          <Fact label="Top month">
            {MONTH_NAMES[summary.topMonth.month]}, <span className="tabular">{bigDistance(summary.topMonth.distanceM, units).value}</span> {dist.unit}
          </Fact>
        )}
        {longest && (
          <Fact label="Longest ride">
            <span className="tabular">{bigDistance(longest.distanceM, units).value}</span> {dist.unit} in <span className="tabular">{formatDurationShort(longest.movingS)}</span>
          </Fact>
        )}
        {best20 !== null && (
          <Fact label="Best 20 minutes">
            <span className="tabular">{best20}</span> W
          </Fact>
        )}
      </dl>
    </section>
  )
}

function Num({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div>
      <dt className="eyebrow text-ink-faint">{label}</dt>
      <dd className="tabular mt-0.5 font-display text-2xl font-bold">
        {value}
        {unit && <span className="ml-1 text-sm font-medium text-ink-dim">{unit}</span>}
      </dd>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="eyebrow text-ink-faint">{label}</dt>
      <dd className="mt-0.5 truncate text-ink">{children}</dd>
    </div>
  )
}
