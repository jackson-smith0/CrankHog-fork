// Runs one community op (CommunityOpSchema) against the signed-in rider's
// cloud client. Main (the Mac) and the page (web, iPhone) both answer the
// 'community' channel through here.
import type { CommunityOp } from '@shared/ipc/contract'
import type { ActivityPush } from '@core/community/activity'
import type { CommunityApi, ProfilePush } from './community'

export async function runCommunityOp(api: CommunityApi, op: CommunityOp): Promise<unknown> {
  switch (op.op) {
    case 'profile':
      return api.profile()
    case 'saveProfile':
      // the card's shape is the rider's own (core/community/profile-card.ts); friends read it through readCard
      // (left out, the card already in the cloud stays as it is)
      return api.saveProfile({ ...op.profile, status: op.profile.status ?? null, card: op.profile.card as unknown as ProfilePush['card'] })
    case 'friends':
      return api.friends()
    case 'addFriend':
      return api.addFriend(op.who)
    case 'answerFriend':
      return api.answerFriend(op.from, op.accept)
    case 'removeFriend':
      return api.removeFriend(op.other)
    case 'publish':
      // the shape and size are checked by CommunityOpSchema; the ride page is the rider's own
      return api.publish(op.activities as unknown as ActivityPush[])
    case 'unpublish':
      return api.unpublish(op.rideIds)
    case 'activities':
      return api.activities(op.from, op.to)
    case 'feed':
      return api.feed(op.limit, op.before)
    case 'ride':
      return api.ride(op.activityId)
    case 'rideStreams':
      return api.rideStreams(op.activityId)
    case 'kudos':
      return api.kudos(op.activityId, op.on)
    case 'comment':
      return api.comment(op.activityId, op.body)
    case 'deleteComment':
      return api.deleteComment(op.id)
    case 'entries':
      return api.entries(op.challengeIds)
    case 'join':
      return api.join(op.challengeId, op.on)
    case 'report':
      return api.report(op.kind, op.targetId, op.reason, op.note)
    case 'block':
      return api.block(op.other)
    case 'unblock':
      return api.unblock(op.other)
    case 'blocks':
      return api.blocks()
    case 'agreeToTerms':
      return api.agreeToTerms(op.version)
    case 'setRiding':
      return api.setRiding(op.on)
    case 'riderProfile':
      return api.riderProfile(op.userId)
    case 'friendsNow':
      return api.friendsNow()
    case 'kudosCounts':
      return api.kudosCounts(op.other)
    case 'react':
      return api.react(op.activityId, op.kind, op.on)
    case 'duels':
      return api.duels()
    case 'startDuel':
      return api.startDuel(op.opponent, op.metric, op.startsAt, op.endsAt)
    case 'answerDuel':
      return api.answerDuel(op.id, op.accept)
    case 'cancelDuel':
      return api.cancelDuel(op.id)
    case 'duelScores':
      return api.duelScores(op.ids)
    case 'cheers':
      return api.cheers()
    case 'sendCheer':
      return api.sendCheer(op.to, op.raceOn, op.raceName, op.body)
    case 'deleteCheer':
      return api.deleteCheer(op.id)
    case 'gifts':
      return api.gifts()
    case 'sendGift':
      return api.sendGift(op.to, op.workout, op.name, op.note)
    case 'answerGift':
      return api.answerGift(op.id, op.accept)
    case 'deleteGift':
      return api.deleteGift(op.id)
    case 'crews':
      return api.crews()
    case 'createCrew':
      return api.createCrew(op.name)
    case 'inviteToCrew':
      return api.inviteToCrew(op.crew, op.user)
    case 'answerCrew':
      return api.answerCrew(op.crew, op.accept)
    case 'leaveCrew':
      return api.leaveCrew(op.crew)
    case 'renameCrew':
      return api.renameCrew(op.crew, op.name)
    case 'setCrewJourney':
      return api.setCrewJourney(op.crew, op.courseId)
    case 'deleteCrew':
      return api.deleteCrew(op.crew)
    case 'crewBoard':
      return api.crewBoard(op.crew, op.from, op.to)
    case 'challenges':
      return api.challenges()
    case 'createChallenge':
      return api.createChallenge(op.challenge)
    case 'answerChallenge':
      return api.answerChallenge(op.id, op.join)
    case 'deleteChallenge':
      return api.deleteChallenge(op.id)
    case 'challengeBoard':
      return api.challengeBoard(op.id)
  }
}
