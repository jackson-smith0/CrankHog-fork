import { Minus, Plus } from 'lucide-react'
import { GEAR_COUNT } from '@core/control/virtual-gears'
import { getRuntime } from '../../runtime/composition'
import { shift } from '../../runtime/shifting'
import { useLive } from '../../stores/live'
import { Button } from '../../ui/Button'
import { cn } from '../../ui/cn'

/** The virtual gear, with buttons to shift, while virtual gears are on and the trainer is in SIM. */
export function GearControl({ compact, className }: { compact?: boolean; className?: string }) {
  const gear = useLive((f) => f.trainer.gear)
  const mode = useLive((f) => f.trainer.mode)
  if (gear === null || mode !== 'sim') return null
  const press = (dir: 1 | -1) => shift(getRuntime().controller, dir)
  return (
    <div className={cn('flex items-center gap-2', className)} data-testid="gear-control">
      <Button size="iconSm" variant="ghost" aria-label="Shift down" onClick={() => press(-1)} disabled={gear <= 1}>
        <Minus className="size-4" />
      </Button>
      <div className="text-center">
        {!compact && <div className="eyebrow text-ink-faint">Gear</div>}
        <span className={cn('tabular font-display font-bold', compact ? 'text-lg' : 'text-3xl')} data-testid="gear-value">
          {gear}
        </span>
        <span className="ml-1 text-xs text-ink-dim">/ {GEAR_COUNT}</span>
      </div>
      <Button size="iconSm" variant="ghost" aria-label="Shift up" onClick={() => press(1)} disabled={gear >= GEAR_COUNT}>
        <Plus className="size-4" />
      </Button>
    </div>
  )
}
