// Watches the ride on screen and captures its best moments: the hardest
// effort so far, and a coach line picked at random from the whole ride, in the
// coach's speech bubble on the Pixel Road, or for a caricature coach in the
// banner with their talking head.
import { useEffect } from 'react'
import { MomentPicker, HARD_WINDOW_S } from '@core/ride/moment-picker'
import { PRIORITY } from '@core/persona'
import { pulledPorkOnPage } from '../brand/hog/pulled-pork-on-page'
import { coachPack } from '../coach/custom'
import { coachTalkStore } from '../coach/talk'
import { liveStore } from '../stores/live'
import { rideStore } from '../stores/ride'
import { settingsStore } from '../stores/settings'
import { formatDuration } from '../ui/format'
import { toonFor } from '../coach/toon/heads'
import { ENTER_MS } from '../coach/toon/motion'
import { composeMoment } from './compose'
import { keepMoment } from './store'

/** How long after a line appears before its bubble is on screen and worth a picture. */
export const BUBBLE_SETTLE_MS = 700
/** A caricature coach rides into the banner with their line: the picture waits this long after the banner shows it. */
export const TOON_SETTLE_MS = ENTER_MS + 150
/** How often to look again for a line that isn't on screen yet, and for how long before letting it go. */
const LOOK_EVERY_MS = 150
export const GIVE_UP_MS = 4000

const roadOpen = () => document.querySelector('[data-testid="pixel-road-panel"][data-mode="open"]') !== null

/** The line is on screen: in the bubble, placed over the coach (use-bubble-place), or in a caricature coach's banner. */
const shown = (lineId: number, toon: boolean) =>
  document.querySelector(toon ? `[data-snap-toon][data-line="${lineId}"]` : `[data-testid="pixel-bubble"][data-placed][data-line="${lineId}"]`) !== null

export function useRideMoments(): void {
  useEffect(() => {
    if (__CRANKHOG_WEB__) return
    let picker = new MomentPicker()
    let rideId: string | null = null
    let lastS = -1
    let busy = false
    const timers = new Set<ReturnType<typeof setTimeout>>()

    const capture = (kind: 'hard' | 'coach', caption: string, toonBanner = false) => {
      const id = rideId
      // the window's picture would be of the pulled pork, or the app rippling away into it: this moment goes by
      if (busy || !id || !settingsStore.getState().rideSnapshots || pulledPorkOnPage()) return
      busy = true
      const title = rideStore.getState().snapshot?.name ?? 'Ride'
      void composeMoment(title, caption, { toonBanner })
        .then((bytes) => {
          if (bytes && rideStore.getState().rideId === id) keepMoment(id, { kind, bytes, caption })
        })
        .catch(() => undefined)
        .finally(() => (busy = false))
    }

    const offRide = rideStore.subscribe((s) => {
      if (s.rideId !== rideId) {
        rideId = s.rideId
        picker = new MomentPicker()
        lastS = -1
      }
      const snap = s.snapshot
      if (!rideId || !snap || snap.state !== 'riding' || snap.movingS === lastS) return
      lastS = snap.movingS
      if (picker.onTick(snap.movingS, liveStore.getState().power3s)) {
        capture('hard', `Hardest ${HARD_WINDOW_S} s · ${picker.hardestW} W · ${formatDuration(snap.movingS)} in`)
      }
    })

    const later = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t)
        fn()
      }, ms)
      timers.add(t)
    }

    const offTalk = coachTalkStore.subscribe((s, prev) => {
      const line = s.line
      if (!line || line.id === prev.line?.id || line.personaId === null || line.priority >= PRIORITY.safety) return
      const snap = rideStore.getState().snapshot
      // with the Pixel Road open: the line is in the coach's speech bubble there, or a caricature coach's banner over it
      if (!rideId || !snap || snap.state !== 'riding' || !roadOpen() || !settingsStore.getState().coach.enabled) return
      if (!picker.onCoachLine(snap.movingS, Math.random())) return
      const toon = Boolean(toonFor(line.personaId))
      const caption = `${coachPack(line.personaId).meta.name} · ${formatDuration(snap.movingS)} in`
      const current = () => coachTalkStore.getState().line?.id === line.id
      const since = Date.now()
      // only once the line is on screen and settled, and only while it is still the coach's latest
      const look = () => {
        if (!current() || Date.now() - since > GIVE_UP_MS) return
        if (!shown(line.id, toon)) return later(LOOK_EVERY_MS, look)
        if (!toon) return capture('coach', caption)
        // the banner has only just taken the line: let the caricature ride in (or hop) first
        later(TOON_SETTLE_MS, () => {
          if (current() && shown(line.id, true)) capture('coach', caption, true)
        })
      }
      later(toon ? 0 : BUBBLE_SETTLE_MS, look)
    })

    return () => {
      offRide()
      offTalk()
      for (const t of timers) clearTimeout(t)
    }
  }, [])
}
