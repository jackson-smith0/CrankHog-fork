import { computeAchievements, type AchievementFtp } from '@core/metrics/achievements'
import type { RideSummary } from '@core/ride/types'
import { computeUnlocks, type UnlockInput, type Unlocks } from '@core/wardrobe'

// What the wardrobe's unlocks are worked out from, gathered from the rider's
// database and settings; kept whole so a ride can be taken back out (to say
// what that ride unlocked).

export interface UnlockData {
  rides: readonly RideSummary[]
  ftp: readonly AchievementFtp[]
  weightKg: number
  journeysFinished: number
  secrets: readonly string[]
}

const offsetAt = (t: number) => -new Date(t).getTimezoneOffset()

/** The unlock input, optionally as if one ride had never happened. */
export function unlockInput(data: UnlockData, withoutRideId?: string): UnlockInput {
  const rides = data.rides.filter((r) => r.id !== withoutRideId)
  const achievements = computeAchievements({
    rides: rides.map((r) => ({ startedAt: r.startedAt, movingS: r.movingS, kj: r.kj, tss: r.tss, kind: r.kind, simulated: r.simulated, mmp: r.mmp ?? [], utcOffsetMin: offsetAt(r.startedAt) })),
    ftp: data.ftp,
    weightKg: data.weightKg,
  })
  return {
    rides: rides.map((r) => ({
      id: r.id,
      startedAt: r.startedAt,
      movingS: r.movingS,
      distanceM: r.distanceM,
      climbM: r.elevationGainM,
      kind: r.kind,
      simulated: r.simulated,
      utcOffsetMin: offsetAt(r.startedAt),
    })),
    achievements: new Set(achievements.filter((a) => a.unlockedAt !== null).map((a) => a.id)),
    journeysFinished: data.journeysFinished,
    secrets: data.secrets,
  }
}

export const unlocksOf = (data: UnlockData, withoutRideId?: string): Unlocks => computeUnlocks(unlockInput(data, withoutRideId))
