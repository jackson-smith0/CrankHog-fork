import { useEffect, useState } from 'react'
import { gapLabel } from '@core/coach'
import { useFtp } from '../../db/use-athlete'
import { useSettings } from '../../stores/settings'
import { advanceRideAlong, rideAlongState } from './race'

/** The gap in words, updated a few times a second from the shared race (advanced here too when the panel is folded). */
export function GapReadout({ name, ftpW }: { name: string; ftpW: number }) {
  const units = useSettings((s) => s.units)
  const [label, setLabel] = useState(() => gapLabel(rideAlongState().gapM, name, units))
  useEffect(() => {
    const id = setInterval(() => {
      setLabel(gapLabel(advanceRideAlong(performance.now(), ftpW).gapM, name, units))
    }, 500)
    return () => clearInterval(id)
  }, [name, ftpW, units])
  return (
    <span className="truncate text-sm text-ink-dim" aria-live="off" data-testid="ride-along-gap">
      {label}
    </span>
  )
}

/** Keeps the race going while another view (the journey map or 3D) has the panel, so the coach is where they should be on the way back. */
export function RideAlongClock() {
  const { ftpW } = useFtp()
  useEffect(() => {
    const id = setInterval(() => advanceRideAlong(performance.now(), ftpW), 500)
    return () => clearInterval(id)
  }, [ftpW])
  return null
}
