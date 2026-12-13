// Shifting: what a shift up or down does. A Bluetooth shifter (Zwift Click,
// coming) and the ] and [ keys both come through shift().
//
// With virtual gears on and the trainer in SIM, a shift changes gear. Anything
// else (ERG, a level, SIM with gears off) is the ride view's ↑/↓: the view on
// screen hears SHIFT_EVENT and nudges by its own step, as its buttons do.
import type { TrainerController } from '@core/control/trainer-controller'

export const SHIFT_EVENT = 'crankhog:shift'

export interface ShiftDetail {
  /** +1 harder, −1 easier. */
  dir: 1 | -1
}

/** True when a shift would change the virtual gear rather than nudge. */
export function shiftsGear(controller: Pick<TrainerController, 'currentSettings' | 'snapshot'>): boolean {
  return controller.currentSettings.virtualGears.enabled && controller.snapshot.desired.mode === 'sim'
}

export function shift(controller: Pick<TrainerController, 'currentSettings' | 'snapshot' | 'shiftGear'>, dir: 1 | -1): void {
  if (shiftsGear(controller)) {
    controller.shiftGear(dir)
    return
  }
  window.dispatchEvent(new CustomEvent<ShiftDetail>(SHIFT_EVENT, { detail: { dir } }))
}

/** ] shifts up, [ shifts down, anywhere but a text field. */
export function startShiftKeys(controller: Pick<TrainerController, 'currentSettings' | 'snapshot' | 'shiftGear'>): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const t = e.target
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)) return
    if (e.key !== ']' && e.key !== '[') return
    e.preventDefault()
    shift(controller, e.key === ']' ? 1 : -1)
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
