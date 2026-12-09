// The race against a friend's ghost, in words, on the ride screen: whose ghost,
// how far and how long ahead or behind it is. A readout, not a tile, like Sir
// Loin's: the numbers grid is the product (docs/BRAND.md). The arrow always has
// a word beside it, so the direction is never colour alone. Before the ride,
// it says the ghost is waiting, and lets the rider call the race off.
import { ChevronDown, ChevronUp, Ghost, Minus } from 'lucide-react'
import { ghostGap, type GhostGap } from '@core/community/ghost'
import { formatSpan, type UnitSystem } from '@core/units'
import { clearFriendGhost, useFriendGhost } from '../../community/ghost'
import { useRide } from '../../stores/ride'
import { useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { cn } from '../../ui/cn'
import { formatDuration } from '../../ui/format'

/** Closer than this is level. */
const LEVEL_M = 5

const Num = ({ children }: { children: string }) => <span className="tabular font-display text-base font-semibold text-ink">{children}</span>

function seconds(s: number): string {
  const v = Math.round(Math.abs(s))
  return v < 60 ? `${v} s` : formatDuration(v)
}

function GapWords({ g, units }: { g: GhostGap; units: UnitSystem }) {
  if (g.gapS === null && g.gapM < 0) return <span>you’ve ridden past the end of their ride</span>
  if (Math.abs(g.gapM) < LEVEL_M) {
    return (
      <span className="flex items-center gap-1">
        <Minus className="size-3.5 text-ink-faint" aria-hidden /> level
      </span>
    )
  }
  const ahead = g.gapM > 0
  const Icon = ahead ? ChevronUp : ChevronDown
  return (
    <>
      <span className="flex items-center gap-1">
        <Icon className={cn('size-3.5', ahead ? 'text-warn' : 'text-good')} aria-hidden />
        <Num>{formatSpan(g.gapM, units)}</Num> {ahead ? 'ahead' : 'behind'}
      </span>
      {g.gapS !== null && Math.round(Math.abs(g.gapS)) > 0 && (
        <>
          <span aria-hidden>·</span>
          <Num>{seconds(g.gapS)}</Num>
        </>
      )}
    </>
  )
}

export function FriendGhostReadout({ className }: { className?: string }) {
  const ghost = useFriendGhost()
  const rideId = useRide((s) => s.rideId)
  const recording = useRide((s) => s.active)
  const riding = useRide((s) => s.active && !s.saving && s.snapshot?.state !== 'finished')
  const distM = useRide((s) => s.snapshot?.distanceM ?? 0)
  const movingS = useRide((s) => s.snapshot?.movingS ?? 0)
  const units = useSettings((s) => s.units)
  if (!ghost) return null
  const shell = cn('flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-line bg-panel px-4 py-2 text-sm text-ink-dim', className)
  const label = (
    <span className="flex items-center gap-1.5 eyebrow text-ink-faint">
      <Ghost className="size-3.5" aria-hidden /> Ghost race
    </span>
  )

  // armed, waiting for the next free ride or workout (community/ghost.ts ghostRacesKind)
  if (ghost.rideId === null && !recording) {
    return (
      <div className={shell} data-testid="friend-ghost" data-state="armed">
        {label}
        <span className="min-w-0 flex-1 truncate">
          {ghost.riderName}’s ghost from {ghost.rideName} races your next free ride or workout.
        </span>
        <Button size="sm" variant="ghost" onClick={clearFriendGhost} data-testid="friend-ghost-cancel">
          Don’t race
        </Button>
      </div>
    )
  }
  if (ghost.rideId !== rideId || !riding) return null

  const g = ghostGap(ghost.samples, distM, movingS)
  return (
    <div className={shell} data-testid="friend-ghost" data-state="racing" aria-live="off" title={ghost.rideName}>
      {label}
      <span className="truncate">{ghost.riderName}’s ghost{g.finished && g.gapM > 0 ? ' has finished' : ''}</span>
      <span aria-hidden>·</span>
      <GapWords g={g} units={units} />
    </div>
  )
}
