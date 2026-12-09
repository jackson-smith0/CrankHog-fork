// Racing a friend's ghost: their shared ride, ridden again beside yours. Armed
// from their ride's page, it races the next free ride or workout that starts
// (the screens that show the gap) and goes when that ride is saved or thrown
// away; a ride too short to keep leaves it armed for the next one. The Pixel
// Road draws it and the ride screen shows the gap
// (features/ride/FriendGhostReadout.tsx); the maths is core/community/ghost.ts.
import { createStore, useStore } from 'zustand'
import { gunzipSync, strFromU8 } from 'fflate'
import { ghostFromAverage, ghostFromSpeed, ghostRaceable, type GhostSample } from '@core/community/ghost'
import type { RideKind } from '@core/ride/types'
import { decodeStreams } from '../db/backup'
import { community } from './client'

export interface FriendGhost {
  activityId: string
  riderName: string
  rideName: string
  samples: GhostSample[]
  /** The ride it races: null until the next ride starts. */
  rideId: string | null
}

export const friendGhostStore = createStore<{ ghost: FriendGhost | null }>(() => ({ ghost: null }))

/** Sets a friend's ride up to race the next ride that starts (replacing any ghost already waiting). */
export function armFriendGhost(g: { activityId: string; riderName: string; rideName: string; samples: GhostSample[] }): void {
  friendGhostStore.setState({ ghost: { ...g, rideId: null } })
}

export function clearFriendGhost(): void {
  if (friendGhostStore.getState().ghost) friendGhostStore.setState({ ghost: null })
}

export function useFriendGhost(): FriendGhost | null {
  return useStore(friendGhostStore, (s) => s.ghost)
}

/** The kinds of ride whose screen shows the race (FreeRidePage and WorkoutRideView): a route or an FTP test would use a ghost up unseen. */
export const ghostRacesKind = (kind: RideKind): boolean => kind === 'free' || kind === 'workout'

/** A ride started (ride-runner.ts): a ghost waiting for one races it, if it's a kind that shows the race. */
export function bindFriendGhost(rideId: string, kind: RideKind): void {
  const g = friendGhostStore.getState().ghost
  if (g && g.rideId === null && ghostRacesKind(kind)) friendGhostStore.setState({ ghost: { ...g, rideId } })
}

/**
 * A ride ended, saved or thrown away (ride-runner.ts): the ghost that raced it goes; one armed since waits for the
 * next. With `keep` (a ride too short to save), the ghost that raced it waits for the next ride instead.
 */
export function releaseFriendGhost(rideId: string, opts: { keep?: boolean } = {}): void {
  const g = friendGhostStore.getState().ghost
  if (g?.rideId !== rideId) return
  friendGhostStore.setState({ ghost: opts.keep ? { ...g, rideId: null } : null })
}

/** The ghost racing this ride, for code outside React (the Pixel Road's frame loop). */
export function friendGhostFor(rideId: string | null): FriendGhost | null {
  const g = friendGhostStore.getState().ghost
  return g && rideId !== null && g.rideId === rideId ? g : null
}

/**
 * Races a friend's shared ride: its speed chart when they share charts, else its average pace, armed for the next
 * ride, then off to the free-ride screen to start it. Throws when the ride has nothing to race (no distance).
 */
export async function startGhostRace(activityId: string, riderName: string, fallback: { rideName: string; distanceM: number; movingS: number }): Promise<void> {
  let samples: GhostSample[] = []
  try {
    const bytes = await community.rideStreams(activityId)
    if (bytes) samples = ghostFromSpeed(decodeStreams(JSON.parse(strFromU8(gunzipSync(bytes))) as Record<string, unknown>).speed)
  } catch {
    // no charts to hand: the average will do
  }
  if (!ghostRaceable(samples)) samples = ghostFromAverage(fallback.distanceM, fallback.movingS)
  if (!ghostRaceable(samples)) throw new Error('This ride has no distance to race.')
  armFriendGhost({ activityId, riderName, rideName: fallback.rideName, samples })
  // loaded here rather than at the top: the router's pages import this module
  const { router } = await import('../app/router')
  await router.navigate({ to: '/ride', search: { choose: 'free' } })
}
