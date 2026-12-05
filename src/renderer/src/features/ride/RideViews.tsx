import { useCallback, useEffect, useState } from 'react'
import { isShortcut } from '../../app/hotkeys'
import { RideAlongClock } from '../../coach/ride-along/GapReadout'
import { useRide } from '../../stores/ride'
import { patchSettings, settingsStore, useSettings } from '../../stores/settings'
import { Segmented } from '../../ui/Segmented'
import { JourneyMap } from '../journeys/JourneyMap'
import { PixelRoad } from '../pixel-road/PixelRoad'
import { ExpandedRide } from './ExpandedRide'
import { canExpand, VIEW_LABELS, type PanelView } from './ride-views'
import { usePanelView } from './use-panel-view'

const choose = (view: PanelView) => void patchSettings({ journeys: { ...settingsStore.getState().journeys, view } })

/** Whether the whole window is open, kept so the next ride can start the same way (Settings → Full-window view). */
const keepExpanded = (lastExpanded: boolean) => {
  const hud = settingsStore.getState().hud
  if (hud.cockpit.lastExpanded !== lastExpanded) void patchSettings({ hud: { ...hud, cockpit: { ...hud.cockpit, lastExpanded } } })
}

/**
 * The ride screen's panel: the Pixel Road, and on a journey the map, flat or
 * in 3D, one at a time behind tabs. The choice is kept for
 * the next ride. The map and 3D can be blown up to the whole window (F, or the
 * expand button); a ride starts that way if the last one ended that way, unless
 * the rider would rather always start on the ride screen.
 */
export function RideViews() {
  const { views, shown } = usePanelView()
  const rideId = useRide((s) => s.rideId)
  const startIn = useSettings((s) => s.hud.cockpit.startIn)
  const lastExpanded = useSettings((s) => s.hud.cockpit.lastExpanded)
  // the rider's own open or close this ride; until then, what the last ride ended in
  const [choice, setChoice] = useState<{ rideId: string | null; expanded: boolean } | null>(null)
  // the whole window is the real map: with it off, the panel stays as it is
  const expandable = canExpand(shown, views)
  const expanded = expandable && (choice && choice.rideId === rideId ? choice.expanded : startIn === 'last' && lastExpanded)
  const setExpanded = useCallback(
    (open: boolean) => {
      setChoice({ rideId, expanded: open })
      keepExpanded(open)
    },
    [rideId],
  )
  const close = useCallback(() => setExpanded(false), [setExpanded])

  // F opens the expanded view (the expanded view closes itself)
  useEffect(() => {
    if (!expandable || expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (!isShortcut(e) || (e.key !== 'f' && e.key !== 'F')) return
      e.preventDefault()
      setExpanded(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expandable, expanded, setExpanded])

  if (shown === null) return null
  const switcher = views.length > 1 ? <Segmented ariaLabel="Ride view" value={shown} onChange={choose} options={views.map((v) => ({ value: v, ...VIEW_LABELS[v] }))} /> : null
  if (shown === 'road') return <PixelRoad switcher={switcher} />
  return (
    <>
      {/* the coach keeps their place on the road while the map or 3D has the panel */}
      <RideAlongClock />
      {expanded ? <ExpandedRide view={shown} views={views} onView={choose} onClose={close} /> : <JourneyMap view={shown} switcher={switcher} onExpand={expandable ? () => setExpanded(true) : undefined} />}
    </>
  )
}
