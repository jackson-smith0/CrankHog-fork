// Whether the pulled pork is on the page right now: its picture, or the ripple
// it puts on the app while it washes in. For whatever takes a picture of the
// window (ride moments), which must never take one of it.

/** The pulled pork's own element (`PulledPork`). */
export const PULLED_PORK_TESTID = 'pulled-pork'
/** Its SVG filters' ids all start with this, the one on `#root` included. */
export const PULLED_PORK_FILTER = 'pulled-pork-'

export function pulledPorkOnPage(): boolean {
  if (document.querySelector(`[data-testid="${PULLED_PORK_TESTID}"]`)) return true
  return (document.getElementById('root')?.style.filter ?? '').includes(PULLED_PORK_FILTER)
}
