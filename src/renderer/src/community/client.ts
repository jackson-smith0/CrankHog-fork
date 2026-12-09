// The community calls, through the bridge: main relays them on the Mac, the
// page makes them itself on the web and iPhone (platform/web-cloud.ts).
import type { ActivityPush, FeedActivity, SharedActivity } from '@core/community/activity'
import type {
  AddFriendResult,
  BlockedRider,
  ChallengeRow,
  Cheer,
  Comment,
  Crew,
  CrewMember,
  CustomChallenge,
  Feed,
  FriendNow,
  FriendRow,
  Gift,
  KudosCounts,
  MyProfile,
  ProfilePush,
  RiderProfile,
} from '@cloud/community'
import type { ReportKind, ReportReason } from '@core/community/safety'
import type { Duel, DuelMetric, DuelScore, ReactionKind, SocialMetric } from '@core/community/social'
import type { CommunityOp } from '@shared/ipc/contract'
import { bridge } from '../platform/bridge'

async function call<T>(op: CommunityOp): Promise<T> {
  const r = await bridge().invoke('community', op)
  if (!r.ok) throw new Error(r.error ?? 'The cloud refused that.')
  return r.data as T
}

export const community = {
  profile: () => call<MyProfile | null>({ op: 'profile' }),
  // the card is checked for size by CommunityOpSchema and read back with readCard
  saveProfile: (profile: ProfilePush) => call<MyProfile>({ op: 'saveProfile', profile: { ...profile, card: profile.card as unknown as Record<string, unknown> | null | undefined } }),
  setRiding: (on: boolean) => call<void>({ op: 'setRiding', on }),
  riderProfile: (userId: string) => call<RiderProfile | null>({ op: 'riderProfile', userId }),
  friendsNow: () => call<FriendNow[]>({ op: 'friendsNow' }),
  kudosCounts: (other?: string) => call<KudosCounts>({ op: 'kudosCounts', ...(other ? { other } : {}) }),
  react: (activityId: string, kind: ReactionKind, on: boolean) => call<void>({ op: 'react', activityId, kind, on }),
  duels: () => call<Duel[]>({ op: 'duels' }),
  startDuel: (opponent: string, metric: DuelMetric, startsAt: number, endsAt: number) => call<Duel>({ op: 'startDuel', opponent, metric, startsAt, endsAt }),
  answerDuel: (id: string, accept: boolean) => call<void>({ op: 'answerDuel', id, accept }),
  cancelDuel: (id: string) => call<void>({ op: 'cancelDuel', id }),
  duelScores: (ids: string[]) => call<DuelScore[]>({ op: 'duelScores', ids }),
  cheers: () => call<Cheer[]>({ op: 'cheers' }),
  sendCheer: (to: string, raceOn: string, raceName: string | null, body: string) => call<void>({ op: 'sendCheer', to, raceOn, raceName, body }),
  deleteCheer: (id: string) => call<void>({ op: 'deleteCheer', id }),
  gifts: () => call<Gift[]>({ op: 'gifts' }),
  sendGift: (to: string, workout: Record<string, unknown>, name: string, note: string | null) => call<void>({ op: 'sendGift', to, workout, name, note }),
  answerGift: (id: string, accept: boolean) => call<void>({ op: 'answerGift', id, accept }),
  deleteGift: (id: string) => call<void>({ op: 'deleteGift', id }),
  crews: () => call<Crew[]>({ op: 'crews' }),
  createCrew: (name: string) => call<string>({ op: 'createCrew', name }),
  inviteToCrew: (crew: string, user: string) => call<'invited' | 'already' | 'full' | 'not_friends'>({ op: 'inviteToCrew', crew, user }),
  answerCrew: (crew: string, accept: boolean) => call<void>({ op: 'answerCrew', crew, accept }),
  leaveCrew: (crew: string) => call<void>({ op: 'leaveCrew', crew }),
  renameCrew: (crew: string, name: string) => call<void>({ op: 'renameCrew', crew, name }),
  setCrewJourney: (crew: string, courseId: string | null) => call<void>({ op: 'setCrewJourney', crew, courseId }),
  deleteCrew: (crew: string) => call<void>({ op: 'deleteCrew', crew }),
  crewBoard: (crew: string, from: number, to: number) => call<CrewMember[]>({ op: 'crewBoard', crew, from, to }),
  challenges: () => call<CustomChallenge[]>({ op: 'challenges' }),
  createChallenge: (challenge: { title: string; metric: SocialMetric; goal: number; startsAt: number; endsAt: number; invite: string[] }) => call<string>({ op: 'createChallenge', challenge }),
  answerChallenge: (id: string, join: boolean) => call<void>({ op: 'answerChallenge', id, join }),
  deleteChallenge: (id: string) => call<void>({ op: 'deleteChallenge', id }),
  challengeBoard: (id: string) => call<ChallengeRow[]>({ op: 'challengeBoard', id }),
  friends: () => call<FriendRow[]>({ op: 'friends' }),
  addFriend: (who: string) => call<AddFriendResult>({ op: 'addFriend', who }),
  answerFriend: (from: string, accept: boolean) => call<void>({ op: 'answerFriend', from, accept }),
  removeFriend: (other: string) => call<void>({ op: 'removeFriend', other }),
  publish: (activities: ActivityPush[]) => call<void>({ op: 'publish', activities }),
  unpublish: (rideIds: string[]) => call<void>({ op: 'unpublish', rideIds }),
  activities: (from: number, to: number) => call<FeedActivity[]>({ op: 'activities', from, to }),
  feed: (limit = 30, before?: number) => call<Feed>({ op: 'feed', limit, ...(before !== undefined ? { before } : {}) }),
  ride: (activityId: string) => call<SharedActivity | null>({ op: 'ride', activityId }),
  rideStreams: (activityId: string) => call<Uint8Array | null>({ op: 'rideStreams', activityId }),
  kudos: (activityId: string, on: boolean) => call<void>({ op: 'kudos', activityId, on }),
  comment: (activityId: string, body: string) => call<Comment>({ op: 'comment', activityId, body }),
  deleteComment: (id: string) => call<void>({ op: 'deleteComment', id }),
  entries: (challengeIds: string[]) => call<{ challengeId: string; userId: string }[]>({ op: 'entries', challengeIds }),
  join: (challengeId: string, on: boolean) => call<void>({ op: 'join', challengeId, on }),
  report: (kind: ReportKind, targetId: string, reason: ReportReason, note: string | null) => call<void>({ op: 'report', kind, targetId, reason, note }),
  block: (other: string) => call<void>({ op: 'block', other }),
  unblock: (other: string) => call<void>({ op: 'unblock', other }),
  blocks: () => call<BlockedRider[]>({ op: 'blocks' }),
  agreeToTerms: (version: string) => call<void>({ op: 'agreeToTerms', version }),
}

export type CommunityClient = typeof community
