import { useEffect } from 'react'
import { SHIFT_EVENT, type ShiftDetail } from '../../runtime/shifting'

/**
 * Calls `onShift` for a shift that isn't a virtual gear change (ERG, a level,
 * SIM with gears off), so the view nudges by its own step, as ↑/↓ do.
 */
export function useShift(onShift: (dir: 1 | -1) => void): void {
  // resubscribed every render, as the views' own key handlers are, so it always sees the current mode
  useEffect(() => {
    const listener = (e: Event) => onShift((e as CustomEvent<ShiftDetail>).detail.dir)
    window.addEventListener(SHIFT_EVENT, listener)
    return () => window.removeEventListener(SHIFT_EVENT, listener)
  })
}
