// The coach's shout-out: after a ride that set a best, the coach writes one
// line about it (AI, in their own voice) and it goes on the ride for friends.
// Off until the rider turns it on (Settings → Community), and only with AI set
// up and the rider signed in. Never during a ride: it runs once the ride is saved.
import { bestSet, cleanShoutOut } from '@core/community/shoutout'
import { coachVoiceForFriends } from '../ai/client'
import { cloudStore } from '../cloud/runtime'
import { coachPack } from '../coach/custom'
import { aiReady } from '../coach/quips'
import { db } from '../db/db'
import { bridge } from '../platform/bridge'
import { rideStore } from '../stores/ride'
import { settingsStore } from '../stores/settings'

/** Writes and saves the shout-out for one saved ride, if it set a best. */
export async function shoutOutFor(rideId: string): Promise<void> {
  const prefs = settingsStore.getState()
  if (!prefs.community.shoutouts || !prefs.coach.enabled || !cloudStore.getState().status.signedIn) return
  const ride = await db().rides.get(rideId)
  if (!ride || ride.simulated || ride.extras?.shoutout) return
  const earlier = await db().rides.where('startedAt').between(ride.startedAt - 366 * 86_400_000, ride.startedAt).toArray()
  const best = bestSet(ride, earlier)
  if (!best || !(await aiReady())) return
  const pack = coachPack(prefs.coach.personaId)
  // friends read it: the coach's voice without the rider's private notes
  const r = await bridge().invoke('ai.complete', { purpose: 'shout-out', input: `${coachVoiceForFriends()}\n\nThe best: ${best.fact}.` })
  const text = r.ok && r.text ? cleanShoutOut(r.text) : null
  if (!text) return
  const now = await db().rides.get(rideId)
  if (!now || now.extras?.shoutout) return
  await db().rides.update(rideId, { extras: { ...now.extras, shoutout: { coachId: pack.meta.id, coachName: pack.meta.name, text, for: best.for } } })
}

/** Watches for saved rides and writes their shout-outs, one at a time. */
export function startShoutOuts(): void {
  let last: string | null = null
  rideStore.subscribe((s) => {
    const id = s.lastSaved?.summary.id ?? null
    if (!id || id === last) return
    last = id
    // after the save settles (an FTP test is recorded on the ride just after)
    setTimeout(() => void shoutOutFor(id).catch(() => undefined), 5_000)
  })
}
