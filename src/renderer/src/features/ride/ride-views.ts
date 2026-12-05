// The ride screen's big panel: on a journey the 3D view or the map, and on
// every ride the 2D view, the 16-bit Pixel Road. One shows at a time, switched
// by tabs, and the choice is kept in settings. Pure, so it is tested without a DOM.
import type { AppSettings } from '@shared/settings'

/**
 * A panel view as stored. 'road' is the 2D view: once the coach's little flat road, now the Pixel Road, so a
 * rider who chose 2D before still gets it and an older build still knows the value.
 */
export type PanelView = AppSettings['journeys']['view']
type RealMap = AppSettings['journeys']['realMap']

/** Whether a course gets the real map: imported routes ("route:<id>") are the rider's own and stay offline unless they say so. */
export function realMapAllowed(setting: RealMap, courseId: string): boolean {
  if (setting === 'off') return false
  return setting === 'all' || !courseId.startsWith('route:')
}

/** The views this ride can show, in tab order: 3D first (the default), the map, then the Pixel Road. */
export function panelViews(o: { rideAlong: boolean; journey: boolean; tiles: boolean }): PanelView[] {
  const views: PanelView[] = []
  if (o.journey && o.tiles) views.push('3d')
  if (o.journey) views.push('map')
  // the coach rides along on the Pixel Road, so the ride-along switch in Settings offers it
  if (o.rideAlong) views.push('road')
  return views
}

/** What goes in the chosen view's place when the ride can't show it: the nearest thing to it. */
const STAND_INS: Record<PanelView, PanelView[]> = {
  road: ['3d', 'map'],
  map: ['3d', 'road'],
  '3d': ['map', 'road'],
}

/** The view to show: the rider's choice when this ride has it, otherwise its nearest stand-in, or null for none at all. */
export function shownView(chosen: PanelView, views: readonly PanelView[]): PanelView | null {
  if (views.includes(chosen)) return chosen
  return STAND_INS[chosen].find((v) => views.includes(v)) ?? null
}

/**
 * Whether the view on screen can open to the whole window. That's the real map, so only where the real map is allowed
 * (with it off, or for a route kept offline, the map is drawn on its own and nothing is downloaded).
 */
export function canExpand(shown: PanelView | null, views: readonly PanelView[]): boolean {
  return (shown === 'map' || shown === '3d') && views.includes('3d')
}

export const VIEW_LABELS: Record<PanelView, { label: string; hint: string }> = {
  road: { label: 'Pixel road', hint: 'You, your coach and Sir Loin in a 16-bit world' },
  map: { label: 'Map', hint: 'The journey on a map' },
  '3d': { label: '3D', hint: 'The journey in 3D, hills and all' },
}
