// A ride's place in the upload queue on this Mac, kept current, and what the
// ride page offers for Strava because of it.
import { useEffect, useState } from 'react'
import { stravaSendState, type StravaSend } from '@core/ride/upload-policy'
import type { RideSummary } from '@core/ride/types'
import type { OutboxItemDto } from '@shared/ipc/contract'
import { sendRideToStrava } from '../../db/rides-repo'
import { bridge } from '../../platform/bridge'

/** The queue's item for this ride and provider, or null when it has none. */
export function useUpload(rideId: string, provider: OutboxItemDto['provider']): OutboxItemDto | null {
  const [item, setItem] = useState<OutboxItemDto | null>(null)
  useEffect(() => {
    // the list and the change events can cross: keep whichever is newer
    const take = (next: OutboxItemDto) => {
      if (next.rideId === rideId && next.provider === provider) setItem((prev) => (prev && prev.updatedAt > next.updatedAt ? prev : next))
    }
    void bridge()
      .invoke('uploads.list', {})
      .then((r) => r.items.forEach(take))
      .catch(() => undefined)
    return bridge().on('uploads.changed', take)
  }, [rideId, provider])
  // one held over from the ride the page showed before isn't this one's
  return item && item.rideId === rideId && item.provider === provider ? item : null
}

export interface StravaSendControl {
  state: StravaSend
  busy: boolean
  send: () => Promise<void>
}

/** IPC errors come wrapped by Electron: the rider only needs main's own words. */
export const ipcErrorText = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': /, '').replace(/^Error: /, '')

/** Sending a saved ride to Strava from its page in History; the ride is null while the page loads it. */
export function useStravaSend(rideId: string, ride: RideSummary | null | undefined): StravaSendControl {
  const upload = useUpload(rideId, 'strava')
  const [connected, setConnected] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<{ rideId: string; reason: string | null } | null>(null)
  useEffect(() => {
    let live = true
    bridge()
      .invoke('strava.status', {})
      .then(
        (st) => live && setConnected(st.connected),
        () => live && setConnected(false),
      )
    return () => {
      live = false
    }
  }, [])

  const send = async () => {
    if (!ride) return
    setBusy(true)
    setRefused(null)
    try {
      const res = await sendRideToStrava(ride)
      if (res.status === 'error') setRefused({ rideId: ride.id, reason: null })
    } catch (e) {
      setRefused({ rideId: ride.id, reason: ipcErrorText(e) })
    } finally {
      setBusy(false)
    }
  }
  const state: StravaSend = ride
    ? stravaSendState({
        simulated: ride.simulated,
        imported: !!ride.imported,
        hasFit: !!ride.fit?.path,
        connected,
        upload,
        refused: refused?.rideId === ride.id ? refused : null,
      })
    : { kind: 'none' }
  return { state, busy, send }
}
