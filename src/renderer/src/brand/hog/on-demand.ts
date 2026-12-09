// A picture fetched only once it's shown (the two wolves, the pulled pork).
// If its code can't be fetched, say a web rider offline (the service worker
// only keeps what it has fetched before) or a new version deployed since the
// page loaded, it closes at once, rather than taking the page it was asked for
// on down with it, mid-ride or mid-chat.
import { lazy, useEffect, type ComponentType } from 'react'

interface Closes {
  onClose: () => void
}

function ClosesAtOnce({ onClose }: Closes) {
  useEffect(() => {
    onClose()
  }, [onClose])
  return null
}

/** `React.lazy` for a picture that closes: a failed fetch closes it instead of throwing. */
export function onDemand(load: () => Promise<ComponentType<Closes>>) {
  return lazy<ComponentType<Closes>>(() => load().then((C) => ({ default: C }), () => ({ default: ClosesAtOnce })))
}
