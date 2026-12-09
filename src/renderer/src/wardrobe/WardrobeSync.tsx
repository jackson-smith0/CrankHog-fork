import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { resolveLook, wornOutfit } from '@core/wardrobe'
import { currentProfile, DEFAULT_WEIGHT_KG, ftpHistory } from '../db/athlete-repo'
import { db } from '../db/db'
import { useSettings } from '../stores/settings'
import { freshUnlocks, WARDROBE_ACCENT, wardrobeStore } from './store'
import { finishingRide, unlocksOf } from './unlock-data'

// Keeps the wardrobe store in step with the rider's rides, journeys and
// settings. Mounted once, at the root; draws nothing.

export function WardrobeSync() {
  const wardrobe = useSettings((s) => s.wardrobe)
  const base = useLiveQuery(async () => {
    const [rides, ftp, profile, finished] = await Promise.all([db().rides.toArray(), ftpHistory(), currentProfile(), db().journeys.filter((j) => j.finishedAt !== null).toArray()])
    return { rides, ftp, weightKg: profile?.weightKg ?? DEFAULT_WEIGHT_KG, journeysFinishedBy: finished.map(finishingRide) }
  }, [])

  useEffect(() => {
    if (!base) return
    const data = { ...base, secrets: wardrobe.secrets }
    const unlocks = unlocksOf(data)
    const worn = wornOutfit(wardrobe.outfit, unlocks.unlocked)
    const prev = wardrobeStore.getState()
    // the same look object while nothing changes, so nothing downstream redraws for nothing
    const look = JSON.stringify(worn) === JSON.stringify(prev.worn) ? prev.look : resolveLook(worn, WARDROBE_ACCENT)
    wardrobeStore.setState({ data, unlocks, worn, look, fresh: freshUnlocks(unlocks, wardrobe.seen) })
  }, [base, wardrobe])

  return null
}
