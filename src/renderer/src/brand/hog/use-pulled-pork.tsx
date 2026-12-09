// The pulled pork on demand, from wherever it's asked for: smoking a hog on
// the Pixel Road, or asking "pulled pork?" in the coach chat or a workout
// search (`@core/pixel-road/smoker`). The picture is only fetched when it's
// shown, and never in the iPhone build, where `show` does nothing.
import { useCallback, useState, type ReactNode } from 'react'
import { isNative } from '../../platform/native'
import { PulledPorkOnDemand } from './PulledPorkOnDemand'

export function usePulledPork(onClosed?: () => void): { allowed: boolean; show: () => void; reveal: ReactNode } {
  const [allowed] = useState(() => !isNative())
  const [open, setOpen] = useState(false)
  const show = useCallback(() => {
    if (allowed) setOpen(true)
  }, [allowed])
  const close = useCallback(() => {
    setOpen(false)
    onClosed?.()
  }, [onClosed])
  return { allowed, show, reveal: open ? <PulledPorkOnDemand onClose={close} /> : null }
}
