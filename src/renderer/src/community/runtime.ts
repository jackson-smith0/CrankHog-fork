// Community for the life of the page: after each cloud sync, the profile and
// recent rides go up (publish.ts) and the friends list is refreshed, so the
// nav can show a request waiting. Nothing runs signed out.
import { createStore, useStore } from 'zustand'
import type { Crew, CustomChallenge, FriendNow, FriendRow, Gift, KudosCounts, MyProfile, ProfilePush } from '@cloud/community'
import type { AwardSocial } from '@core/awards/evaluate'
import { cleanText } from '@core/community/filter'
import { answerTerms, COMMUNITY_TERMS_VERSION } from '@core/community/safety'
import { duelsWon, hillBoard, hillsHeld, type Duel, type DuelScore } from '@core/community/social'
import { currentFtp, currentProfile } from '../db/athlete-repo'
import { db } from '../db/db'
import { readRider } from '../db/rider'
import { afterEachSync, bridgeCloud, cloudStore } from '../cloud/runtime'
import { rideStore } from '../stores/ride'
import { patchSettings, settingsStore } from '../stores/settings'
import { community } from './client'
import { myCard } from './awards-data'
import { publishCommunity } from './publish'
import { startShoutOuts } from './shoutout'

export interface CommunityState {
  profile: MyProfile | null
  friends: FriendRow[]
  /** Friends' status lines, riding-now and climb times. */
  now: FriendNow[]
  /** Duels this rider can see (theirs, and accepted ones between friends), with scores. */
  duels: Duel[]
  scores: Map<string, DuelScore>
  kudos: KudosCounts | null
  /** Workouts friends sent, waiting for an answer, and sent ones. */
  gifts: Gift[]
  crews: Crew[]
  challenges: CustomChallenge[]
  loaded: boolean
  /** The cloud's counts (kudos, duels, friends' climbs) have come in at least once since sign-in: `loaded` comes first. */
  counted: boolean
  error: string | null
}

const EMPTY: CommunityState = { profile: null, friends: [], now: [], duels: [], scores: new Map(), kudos: null, gifts: [], crews: [], challenges: [], loaded: false, counted: false, error: null }

/** Things waiting on this rider: friend requests, duels, gifts, crew and challenge invitations. */
export function waitingCount(s: CommunityState): number {
  const me = s.profile?.userId
  return (
    s.friends.filter((f) => f.direction === 'incoming').length +
    s.duels.filter((d) => d.status === 'pending' && d.opponent === me && d.endsAt > Date.now()).length +
    s.gifts.filter((g) => g.status === 'pending' && g.to === me).length +
    s.crews.filter((c) => c.myStatus === 'invited').length +
    s.challenges.filter((c) => c.myStatus === 'invited' && c.endsAt > Date.now()).length
  )
}
export const communityStore = createStore<CommunityState>(() => ({ ...EMPTY }))
export const useCommunity = <T>(selector: (s: CommunityState) => T): T => useStore(communityStore, selector)

const MAX_PHOTO = 60_000

/** A rider is riding now while their dot is less than six hours old. */
export const RIDING_STALE_MS = 6 * 3600_000
export const ridingNow = (ridingAt: number | null, now: number) => ridingAt !== null && now - ridingAt < RIDING_STALE_MS

/** What the cloud counts towards the friends awards, from the last refresh; null before one. */
export function socialCounts(s: CommunityState, myHills: Parameters<typeof hillBoard>[0][number]['hills'], now = Date.now()): AwardSocial | null {
  if (!s.profile || !s.kudos) return null
  const me = s.profile.userId
  const board = hillBoard([{ userId: me, hills: myHills }, ...s.now.map((f) => ({ userId: f.userId, hills: f.hills }))])
  return { kudosGiven: s.kudos.given, kudosReceived: s.kudos.received, recruits: s.kudos.recruits, duelsWon: duelsWon(s.duels, s.scores, me, now), hillsHeld: hillsHeld(board, me) }
}

/** This rider's best time up each journey climb, from their rides here. */
export async function myHillTimes(): Promise<Parameters<typeof hillBoard>[0][number]['hills']> {
  const best = new Map<string, { courseId: string; climbId: string; seconds: number; at: number }>()
  for (const r of await db().rides.toArray()) {
    if (r.simulated) continue
    for (const c of r.extras?.climbs ?? []) {
      const k = `${c.courseId}|${c.climbId}`
      const had = best.get(k)
      if (!had || c.seconds < had.seconds) best.set(k, { ...c, at: r.startedAt })
    }
  }
  return [...best.values()]
}

/** What friends see of this rider: the profile, and the profile card worked out from History here. */
export async function myProfile(): Promise<ProfilePush> {
  const [rider, ftp, profile] = await Promise.all([readRider(), currentFtp(), currentProfile()])
  const prefs = settingsStore.getState().community
  const show = prefs.share.ftpWeight
  // until the cloud's counts are in, the card would go up without the friends awards: leave the one up there as it is
  // (a card turned off goes at once)
  const counted = communityStore.getState().counted
  const card = !prefs.awards ? null : counted ? await myCard(socialCounts(communityStore.getState(), await myHillTimes())).catch(() => null) : undefined
  const ftpW = ftp && show ? Math.round(ftp.ftpW) : null
  const weightKg = show ? (profile?.weightKg ?? null) : null
  return {
    displayName: cleanText(rider.name?.trim().slice(0, 40) ?? '') || 'Rider',
    photo: rider.photo && rider.photo.length <= MAX_PHOTO ? rider.photo : null,
    ftpW: ftpW !== null && ftpW >= 30 && ftpW <= 800 ? ftpW : null,
    weightKg: weightKg !== null && weightKg >= 25 && weightKg <= 250 ? Math.round(weightKg * 10) / 10 : null,
    shareRides: prefs.shareRides,
    status: cleanText(prefs.status?.trim() ?? '').slice(0, 80) || null,
    card,
  }
}

/** Friends and requests, and this rider's own profile (friend code included). */
export async function refreshCommunity(): Promise<void> {
  if (!cloudStore.getState().status.signedIn) return
  try {
    const [profile, friends] = await Promise.all([community.profile(), community.friends()])
    communityStore.setState({ profile, friends, loaded: true, error: null })
    // the newer parts each come on their own, so one failing (an older database, say) leaves the rest
    const was = communityStore.getState()
    const [now, duels, kudos, gifts, crews, challenges] = await Promise.all([
      community.friendsNow().catch(() => was.now),
      community.duels().catch(() => was.duels),
      community.kudosCounts().catch(() => was.kudos),
      community.gifts().catch(() => was.gifts),
      community.crews().catch(() => was.crews),
      community.challenges().catch(() => was.challenges),
    ])
    const scores = await community
      .duelScores(duels.filter((d) => d.status === 'accepted').map((d) => d.id))
      .then((ss) => new Map(ss.map((x) => [x.id, x])))
      .catch(() => communityStore.getState().scores)
    communityStore.setState({ now, duels, kudos, scores, gifts, crews, challenges, counted: true })
  } catch (e) {
    communityStore.setState({ loaded: true, error: e instanceof Error ? e.message : String(e) })
  }
}

const publish = () =>
  publishCommunity({
    db: db(),
    client: community,
    blobs: { put: bridgeCloud.putBlob, remove: bridgeCloud.removeBlobs },
    profile: myProfile,
    prefs: () => settingsStore.getState().community.share,
    shoutouts: () => settingsStore.getState().community.shoutouts,
  })

/** Publishes now, then refreshes: after a change in Settings → Community, say. */
export async function publishNow(): Promise<void> {
  if (!cloudStore.getState().status.signedIn) return
  await publish()
  await refreshCommunity()
}

/**
 * The rider's answer to the Community terms, from the question at launch or the
 * Community page (signing up agrees in Settings → Account). Agreeing is
 * recorded in the cloud too, and friends get any change to sharing at once.
 */
export async function answerCommunityTerms(agree: boolean): Promise<void> {
  await patchSettings({ community: answerTerms(settingsStore.getState().community, agree) })
  // the cloud keeps when each rider agreed; Community works on if it can't be reached just now
  if (agree) await community.agreeToTerms(COMMUNITY_TERMS_VERSION).catch(() => undefined)
  await publishNow().catch(() => undefined)
}

/** Tells friends this rider is riding now (a dot on their Friends list), or not. Real rides only, and only when sharing. */
function markRiding(on: boolean): void {
  if (!cloudStore.getState().status.signedIn) return
  if (on && !settingsStore.getState().community.shareRides) return
  void community.setRiding(on).catch(() => undefined)
}

export function startCommunity(opts: { simulated?: boolean } = {}): void {
  startShoutOuts()
  rideStore.subscribe((s, prev) => {
    if (s.active === prev.active || opts.simulated) return
    if (s.active) markRiding(true)
    else if (!s.active && prev.active) markRiding(false)
  })
  afterEachSync(async () => {
    // the card counts kudos, recruits, duels won and climbs held, which only the cloud knows: after a launch (or a
    // sign-in), read them once before the first publish, or the card would go up without those awards. Only once: a
    // database without those counts would otherwise mean two refreshes every sync.
    if (!communityStore.getState().loaded) await refreshCommunity()
    await publish()
    await refreshCommunity()
  })
  cloudStore.subscribe((s, prev) => {
    if (prev.status.signedIn && !s.status.signedIn) communityStore.setState({ ...EMPTY, scores: new Map() })
  })
}
