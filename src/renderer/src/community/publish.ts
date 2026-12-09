// Puts this rider's profile and recent rides in front of their friends, after
// each cloud sync. A ride goes up as its feed card and, unless the rider
// turned them off (Settings → Community), its full page and a small copy of
// its charts; all of it comes down again when the ride is deleted here. Like
// sync, it finds changes by hash, kept in syncState under its own
// '#community' kind (never synced).
import { gzipSync, strToU8 } from 'fflate'
import { activityFromRide, powerTrace, shouldShare, type ActivityPush } from '@core/community/activity'
import { DEFAULT_SHARE, sharedStreams, sharedStreamsPath, type SharePrefs } from '@core/community/share'
import { hashValue } from '@core/cloud/hash'
import type { ProfilePush } from '@cloud/community'
import { encodeStreams } from '../db/backup'
import type { CrankHogDb, SyncStateRow } from '../db/db'
import type { CommunityClient } from './client'

const KIND = '#community'
const stateId = (key: string) => `${KIND}|${key}`
const RIDE = 'ride:'

export interface PublishResult {
  published: number
  removed: number
}

/** Where the charts' copies go: this rider's own Storage folder (cloud.putBlob / removeBlobs). */
export interface ChartBlobs {
  put(path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>
  remove(paths: string[]): Promise<void>
}

export async function publishCommunity(deps: {
  db: CrankHogDb
  client: Pick<CommunityClient, 'saveProfile' | 'publish' | 'unpublish'>
  blobs: ChartBlobs
  profile: () => Promise<ProfilePush>
  prefs?: () => SharePrefs
  /** Whether the coach's shout-outs go with rides (Settings → Community). */
  shoutouts?: () => boolean
  now?: () => number
}): Promise<PublishResult> {
  const { db, client, blobs } = deps
  const now = (deps.now ?? Date.now)()
  const prefs = deps.prefs?.() ?? DEFAULT_SHARE
  const state = new Map(((await db.syncState.where('kind').equals(KIND).toArray()) as SyncStateRow[]).map((s) => [s.key, s]))
  const next: SyncStateRow[] = []

  // the profile first: a ride needs its rider
  const profile = await deps.profile()
  // the card is worked out afresh each time: only a change in what it says sends it again
  const ph = hashValue(profile.card ? { ...profile, card: { ...profile.card, updatedAt: 0 } } : profile)
  if (state.get('profile')?.hash !== ph) {
    try {
      await client.saveProfile(profile)
      next.push({ id: stateId('profile'), kind: KIND, key: 'profile', hash: ph, rev: 0 })
    } catch (e) {
      // a card the cloud won't take (too big, say) mustn't keep the rides back: the rest of the profile goes up,
      // the card already there stays, and the new one is tried again next time (no hash saved)
      if (!profile.card) throw e
      await client.saveProfile({ ...profile, card: undefined })
    }
  }

  const rides = await db.rides.toArray()
  const ups: ActivityPush[] = []
  const dropCharts: string[] = []
  for (const ride of rides) {
    if (!shouldShare(ride, now)) continue
    const shared = activityFromRide(ride, null, prefs, { shoutouts: deps.shoutouts?.() ?? true })
    const h = hashValue({ shared, charts: prefs.charts, heartRate: prefs.heartRate })
    const key = RIDE + ride.id
    if (state.get(key)?.hash === h) continue
    const streams = await db.rideStreams.get(ride.id)
    const charts = streams ? sharedStreams(streams, prefs) : null
    let streamsPath: string | null = null
    if (charts) {
      streamsPath = sharedStreamsPath(ride.id)
      await blobs.put(streamsPath, gzipSync(strToU8(JSON.stringify(encodeStreams(charts)))) as Uint8Array<ArrayBuffer>)
    } else if (state.has(key)) {
      dropCharts.push(sharedStreamsPath(ride.id))
    }
    ups.push({ ...shared, powerTrace: streams ? powerTrace(streams.power) : null, streamsPath })
    next.push({ id: stateId(key), kind: KIND, key, hash: h, rev: 0 })
  }
  for (let i = 0; i < ups.length; i += 50) await client.publish(ups.slice(i, i + 50))
  if (dropCharts.length > 0) await blobs.remove(dropCharts).catch(() => undefined)

  // rides deleted here come off the feed, charts and all
  const here = new Set(rides.map((r) => r.id))
  const gone = [...state.keys()].filter((k) => k.startsWith(RIDE) && !here.has(k.slice(RIDE.length))).map((k) => k.slice(RIDE.length))
  if (gone.length > 0) {
    await client.unpublish(gone)
    await blobs.remove(gone.map(sharedStreamsPath)).catch(() => undefined)
  }

  await db.syncState.bulkPut(next)
  if (gone.length > 0) await db.syncState.bulkDelete(gone.map((id) => stateId(RIDE + id)))
  return { published: ups.length, removed: gone.length }
}
