import 'fake-indexeddb/auto'
import { gunzipSync, strFromU8 } from 'fflate'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordsToStreams } from '@core/ride/streams'
import type { RideRecord } from '@core/ride/recorder'
import type { ActivityPush } from '@core/community/activity'
import { DEFAULT_SHARE, type SharePrefs } from '@core/community/share'
import type { ProfilePush } from '@cloud/community'
import { db } from '../db/db'
import { decodeStreams } from '../db/backup'
import { publishCommunity } from './publish'

const now = new Date(2026, 11, 10, 12).getTime()
const ride = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: `Ride ${id}`, kind: 'free', simulated: false, startedAt: now - 86_400_000, endedAt: now, movingS: 3600, elapsedS: 3600, distanceM: 30_000, elevationGainM: 120, kj: 700, tss: 60, avgPower: 200, np: 210, intensityFactor: 0.84, wkg: 2.5, avgHr: 140, maxHr: 170, hrZonesS: [1, 2], powerZonesS: [3, 4], mmp: [{ durationS: 5, watts: 600 }], laps: [{ index: 0, avgHr: 141, maxHr: 160, avgPower: 200 }], athlete: { ftpW: 250, weightKg: 80, maxHr: 190 }, notes: 'legs ok', rpe: 6, debrief: 'Solid.', fit: { fileName: 'a.fit', path: '/Users/ray/a.fit', bytes: 1 }, uploads: { strava: { status: 'done' } }, workoutJson: '{}', createdAt: 1, updatedAt: 1, ...extra,
})
const records = (n: number): RideRecord[] => Array.from({ length: n }, (_, t) => ({ t, ts: t * 1000, power: 100 + (t % 2) * 100, cadence: 90, hr: 140, speed: 9, distance: t * 9, altitude: null, grade: null, targetW: null, lrBalance: null, coreTemp: null, skinTemp: null, smo2: null, lap: 0, rr: [0.43], lat: 51.5, lon: -0.1 }))

const profile: ProfilePush = { displayName: 'Ray', photo: null, ftpW: 250, weightKg: 80, shareRides: true, status: null, card: null }

function fakes() {
  const published = new Map<string, ActivityPush>()
  const blobs = new Map<string, Uint8Array>()
  return {
    published,
    blobs,
    client: {
      saveProfile: vi.fn(async (p: ProfilePush) => ({ ...p, userId: 'me', friendCode: 'ABCDEFGH' })),
      publish: vi.fn(async (acts: ActivityPush[]) => void acts.forEach((a) => published.set(a.rideId, a))),
      unpublish: vi.fn(async (ids: string[]) => void ids.forEach((id) => published.delete(id))),
    },
    store: {
      put: vi.fn(async (path: string, bytes: Uint8Array) => void blobs.set(path, bytes)),
      remove: vi.fn(async (paths: string[]) => void paths.forEach((p) => blobs.delete(p))),
    },
  }
}

const run = (f: ReturnType<typeof fakes>, prefs: SharePrefs = DEFAULT_SHARE, p: ProfilePush = profile) =>
  publishCommunity({ db: db(), client: f.client, blobs: f.store, profile: async () => p, prefs: () => prefs, now: () => now })

const chartsOf = (f: ReturnType<typeof fakes>, rideId: string) => decodeStreams(JSON.parse(strFromU8(gunzipSync(f.blobs.get(`community/${rideId}.json.gz`)!))))

beforeEach(async () => {
  await db().delete()
  await db().open()
})

describe('publishing to the feed', () => {
  it('by default sends the whole ride page and its charts, never file paths, uploads or positions', async () => {
    await db().rides.bulkPut([ride('a'), ride('sim', { simulated: true }), ride('old', { startedAt: now - 60 * 86_400_000 })] as never)
    await db().rideStreams.put(recordsToStreams('a', records(600)))
    const f = fakes()
    expect(await run(f)).toEqual({ published: 1, removed: 0 })
    expect(f.client.saveProfile).toHaveBeenCalledWith(profile)
    const a = f.published.get('a')!
    expect(a).toEqual(expect.objectContaining({ name: 'Ride a', avgPower: 200, avgHr: 140, climbM: 120, streamsPath: 'community/a.json.gz' }))
    expect(a.powerTrace).toHaveLength(60)
    expect(a.detail).toEqual(expect.objectContaining({ laps: [expect.objectContaining({ avgHr: 141 })], mmp: [{ durationS: 5, watts: 600 }], notes: 'legs ok', rpe: 6, debrief: 'Solid.', intensityFactor: 0.84 }))
    for (const k of ['id', 'fit', 'uploads', 'workoutJson', 'createdAt', 'simulated']) expect(a.detail).not.toHaveProperty(k)
    const charts = chartsOf(f, 'a')
    expect(charts.length).toBe(600)
    expect(Array.from(charts.power.slice(0, 2))).toEqual([100, 200])
    expect(Array.from(charts.hr.slice(0, 1))).toEqual([140])
    expect(charts.lat).toBeUndefined()
    expect(charts.rr).toHaveLength(0)
  })

  it('leaves out what the rider turned off', async () => {
    await db().rides.put(ride('a') as never)
    await db().rideStreams.put(recordsToStreams('a', records(60)))
    const f = fakes()
    await run(f, { details: true, charts: true, heartRate: false, ftpWeight: false, notes: false })
    const a = f.published.get('a')!
    expect(a).toEqual(expect.objectContaining({ avgHr: null, ftpW: null, weightKg: null }))
    expect(a.detail).toEqual(expect.objectContaining({ avgHr: null, maxHr: null, hrZonesS: [], wkg: null, intensityFactor: null, athlete: { ftpW: 0, weightKg: 0 }, laps: [expect.objectContaining({ avgHr: null })] }))
    expect(a.detail).not.toHaveProperty('notes')
    expect(a.detail).not.toHaveProperty('debrief')
    expect(chartsOf(f, 'a').hr).toHaveLength(0)

    // charts and details off: the feed card only, and the copy of the charts goes
    await run(f, { details: false, charts: false, heartRate: false, ftpWeight: false, notes: false })
    expect(f.published.get('a')).toEqual(expect.objectContaining({ detail: null, streamsPath: null }))
    expect(f.blobs.size).toBe(0)
  })

  it('sends nothing the second time, then only what changed, and takes deleted rides off', async () => {
    await db().rides.bulkPut([ride('a'), ride('b')] as never)
    await db().rideStreams.put(recordsToStreams('b', records(60)))
    const f = fakes()
    await run(f)
    f.client.publish.mockClear()
    f.client.saveProfile.mockClear()
    expect(await run(f)).toEqual({ published: 0, removed: 0 })
    expect(f.client.saveProfile).not.toHaveBeenCalled()

    await db().rides.update('a', { name: 'Renamed' })
    await db().rides.delete('b')
    expect(await run(f, DEFAULT_SHARE, { ...profile, shareRides: false })).toEqual({ published: 1, removed: 1 })
    expect(f.published.get('a')?.name).toBe('Renamed')
    expect(f.published.has('b')).toBe(false)
    expect(f.blobs.has('community/b.json.gz')).toBe(false)
    expect(f.client.saveProfile).toHaveBeenCalledWith(expect.objectContaining({ shareRides: false }))
  })

  it('puts the rides up even when the cloud refuses the profile card, and tries the card again next time', async () => {
    await db().rides.put(ride('a') as never)
    const f = fakes()
    const card = { v: 1 } as unknown as NonNullable<ProfilePush['card']>
    f.client.saveProfile.mockImplementation(async (p: ProfilePush) => {
      if (p.card) throw new Error('profile card too big')
      return { ...p, userId: 'me', friendCode: 'ABCDEFGH' }
    })
    expect(await run(f, DEFAULT_SHARE, { ...profile, card })).toEqual({ published: 1, removed: 0 })
    // the second try leaves the card out, so the one already up stays
    expect(f.client.saveProfile).toHaveBeenLastCalledWith(expect.objectContaining({ displayName: 'Ray', card: undefined }))
    expect(f.published.has('a')).toBe(true)
    f.client.saveProfile.mockClear()
    await run(f, DEFAULT_SHARE, { ...profile, card })
    expect(f.client.saveProfile).toHaveBeenCalledWith(expect.objectContaining({ card }))

    // without a card to blame, a failure still stops the publish
    f.client.saveProfile.mockRejectedValue(new Error('offline'))
    await expect(run(f, DEFAULT_SHARE, { ...profile, shareRides: false })).rejects.toThrow('offline')
  })
})
