import { gzipSync, strToU8 } from 'fflate'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordsToStreams } from '@core/ride/streams'
import type { RideRecord } from '@core/ride/recorder'
import { encodeStreams } from '../db/backup'
import { community } from './client'
import { armFriendGhost, bindFriendGhost, clearFriendGhost, friendGhostFor, friendGhostStore, releaseFriendGhost, startGhostRace } from './ghost'

vi.mock('./client', () => ({ community: { rideStreams: vi.fn() } }))
const navigate = vi.fn(async () => undefined)
vi.mock('../app/router', () => ({ router: { navigate } }))

/** A friend's shared chart: speed kept, distance left out, as publish.ts shares it. */
function sharedChart(speeds: number[]): Uint8Array {
  const records = speeds.map((speed, t) => ({ t, ts: 1000 * (t + 1), power: 200, cadence: 90, hr: null, speed, distance: 0, altitude: null, grade: null, targetW: null, lrBalance: null, coreTemp: null, skinTemp: null, smo2: null, lap: 0, rr: [] }) as RideRecord)
  const s = recordsToStreams('r1', records)
  s.distance.fill(Number.NaN)
  return gzipSync(strToU8(JSON.stringify(encodeStreams(s))))
}

const SAMPLES = [
  { tS: 0, distM: 0 },
  { tS: 10, distM: 100 },
]

beforeEach(() => {
  friendGhostStore.setState({ ghost: null })
  navigate.mockClear()
  vi.mocked(community.rideStreams).mockReset()
})

describe('the friend ghost store', () => {
  it('races the next ride that starts, and goes when that ride ends', () => {
    armFriendGhost({ activityId: 'a1', riderName: 'Sam', rideName: 'Box Hill', samples: SAMPLES })
    expect(friendGhostFor('r1')).toBeNull()
    bindFriendGhost('r1', 'free')
    expect(friendGhostFor('r1')?.riderName).toBe('Sam')
    // a second ride starting doesn't take it over
    bindFriendGhost('r2', 'free')
    expect(friendGhostFor('r2')).toBeNull()
    releaseFriendGhost('r1')
    expect(friendGhostStore.getState().ghost).toBeNull()
  })

  it('keeps a ghost armed during a ride for the one after', () => {
    armFriendGhost({ activityId: 'a1', riderName: 'Sam', rideName: 'Box Hill', samples: SAMPLES })
    bindFriendGhost('r1', 'workout')
    armFriendGhost({ activityId: 'a2', riderName: 'Alex', rideName: 'Ventoux', samples: SAMPLES })
    releaseFriendGhost('r1')
    expect(friendGhostStore.getState().ghost?.riderName).toBe('Alex')
    clearFriendGhost()
    expect(friendGhostStore.getState().ghost).toBeNull()
  })

  it('waits for a free ride or workout: a route or an FTP test doesn’t show the race, so doesn’t use it up', () => {
    armFriendGhost({ activityId: 'a1', riderName: 'Sam', rideName: 'Box Hill', samples: SAMPLES })
    bindFriendGhost('route', 'route')
    bindFriendGhost('test', 'ftp-test')
    expect(friendGhostStore.getState().ghost?.rideId).toBeNull()
    releaseFriendGhost('route')
    releaseFriendGhost('test')
    expect(friendGhostStore.getState().ghost?.riderName).toBe('Sam')
    bindFriendGhost('r1', 'workout')
    expect(friendGhostFor('r1')?.riderName).toBe('Sam')
  })

  it('stays armed after a ride too short to keep', () => {
    armFriendGhost({ activityId: 'a1', riderName: 'Sam', rideName: 'Box Hill', samples: SAMPLES })
    bindFriendGhost('r1', 'free')
    releaseFriendGhost('r1', { keep: true })
    expect(friendGhostStore.getState().ghost).toMatchObject({ riderName: 'Sam', rideId: null })
    bindFriendGhost('r2', 'free')
    expect(friendGhostFor('r2')?.riderName).toBe('Sam')
    releaseFriendGhost('r2')
    expect(friendGhostStore.getState().ghost).toBeNull()
  })
})

describe('startGhostRace', () => {
  const fallback = { rideName: 'Box Hill', distanceM: 36_000, movingS: 3600 }

  it('builds the ghost from the shared speed chart, arms it and opens the free ride', async () => {
    vi.mocked(community.rideStreams).mockResolvedValue(sharedChart([10, 10, 12]))
    await startGhostRace('a1', 'Sam', fallback)
    const g = friendGhostStore.getState().ghost!
    expect(g).toMatchObject({ activityId: 'a1', riderName: 'Sam', rideName: 'Box Hill', rideId: null })
    expect(g.samples.at(-1)).toEqual({ tS: 3, distM: 32 })
    expect(navigate).toHaveBeenCalledWith({ to: '/ride', search: { choose: 'free' } })
  })

  it('races the average pace when there are no charts, or they don’t load', async () => {
    vi.mocked(community.rideStreams).mockResolvedValue(null)
    await startGhostRace('a1', 'Sam', fallback)
    expect(friendGhostStore.getState().ghost!.samples).toEqual([
      { tS: 0, distM: 0 },
      { tS: 3600, distM: 36_000 },
    ])
    vi.mocked(community.rideStreams).mockRejectedValue(new Error('offline'))
    await startGhostRace('a2', 'Alex', fallback)
    expect(friendGhostStore.getState().ghost!.activityId).toBe('a2')
    // a chart with no speed in it is no better than none
    vi.mocked(community.rideStreams).mockResolvedValue(sharedChart([Number.NaN, Number.NaN]))
    await startGhostRace('a3', 'Jo', fallback)
    expect(friendGhostStore.getState().ghost!.samples.at(-1)!.distM).toBe(36_000)
  })

  it('refuses a ride with nothing to race, and arms nothing', async () => {
    vi.mocked(community.rideStreams).mockResolvedValue(null)
    await expect(startGhostRace('a1', 'Sam', { rideName: 'Spin', distanceM: 0, movingS: 600 })).rejects.toThrow(/no distance/)
    expect(friendGhostStore.getState().ghost).toBeNull()
    expect(navigate).not.toHaveBeenCalled()
  })
})
