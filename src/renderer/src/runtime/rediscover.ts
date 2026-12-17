// Finding a device again after it has been gone a while, without the rider
// going to the computer. The device manager retries a dropped link on its own,
// but Chromium forgets a device it hasn't heard from in a few minutes (a Zwift
// Click asleep through a long ERG block), and after that the old link never
// comes back however often it's tried. So while a device stays lost, main runs
// a quiet scan for it now and then (no chooser; main's BluetoothChooser picks
// only the remembered device), which needs a user gesture as any
// requestDevice does: the page asks main, and main calls the fixed hook below
// with userGesture=true, as it does for launch auto-connect.
import type { DeviceManager } from '@core/devices/manager'
import type { DeviceRole } from '@core/devices/types'
import type { Clock } from '@core/time/clock'

/** How long a device stays lost before the first scan: the manager's own retries get the easy cases. */
export const LOST_BEFORE_SCAN_MS = 20_000
/** The pause between one scan ending and the next, so the radio isn't scanning the whole time. */
export const SCAN_GAP_MS = 10_000
/** How often the loop looks. */
const CHECK_MS = 5_000

export interface RediscoverDeps {
  devices: Pick<DeviceManager, 'lostFor' | 'rediscover' | 'canRediscover'>
  clock: Pick<Clock, 'every' | 'now'>
  /** Asks main to run the hook with a user gesture; false where it can't (a browser). */
  requestScan: () => Promise<boolean>
  /** True while the rider has a chooser open or is connecting something: never scan over that. */
  busy: () => boolean
}

/** The hook main calls: one quiet scan, for the lost device whose turn it is. */
export function rediscoverHook(devices: RediscoverDeps['devices']): () => Promise<void> {
  let last: DeviceRole | null = null
  return async () => {
    const lost = devices.lostFor(LOST_BEFORE_SCAN_MS)
    if (lost.length === 0) return
    // take turns when several are lost; the longest lost first
    const role = lost[(last === null ? -1 : lost.indexOf(last)) + 1] ?? lost[0]!
    last = role
    await devices.rediscover(role)
  }
}

/** Starts the loop; returns a stop. Does nothing where the transport can't scan quietly. */
export function startRediscover(deps: RediscoverDeps): () => void {
  if (!deps.devices.canRediscover) return () => undefined
  let scanning = false
  let nextAt = 0
  let stopped = false
  const stop = deps.clock.every(CHECK_MS, () => {
    if (stopped || scanning || deps.clock.now() < nextAt || deps.busy()) return
    if (deps.devices.lostFor(LOST_BEFORE_SCAN_MS).length === 0) return
    scanning = true
    deps
      .requestScan()
      .then((ok) => {
        // a bridge that can't (the browser build) won't later: stop asking
        if (!ok) stopped = true
      })
      .catch(() => undefined)
      .finally(() => {
        scanning = false
        nextAt = deps.clock.now() + SCAN_GAP_MS
      })
  })
  return () => {
    stopped = true
    stop()
  }
}
