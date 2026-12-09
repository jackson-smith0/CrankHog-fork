import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { ChevronDown, ChevronUp, Volume2, VolumeX } from 'lucide-react'
import { ART_H, pixelLayout, SMOKE_HOLD_MS, type PixelLayout } from '@core/pixel-road'
import { usePulledPork } from '../../brand/hog/use-pulled-pork'
import { avatarHue } from '../../coach/avatar'
import { useCoachPack } from '../../coach/custom'
import { GapReadout } from '../../coach/ride-along/GapReadout'
import { useCoachTalk } from '../../coach/talk'
import { useFtp } from '../../db/use-athlete'
import { getRuntime } from '../../runtime/composition'
import { useRide } from '../../stores/ride'
import { patchSettings, settingsStore, useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { useReducedMotion } from '../../ui/use-reduced-motion'
import { PixelBubble } from './PixelBubble'
import { PixelHud } from './PixelHud'
import { useBubblePlace } from './use-bubble-place'
import { clearSmoke, smokeHogAt, usePixelLoop, type Place } from './use-pixel-loop'

// The Pixel Road: you, your coach and Sir Loin on an endless 16-bit road
// through five biomes, under weather from the ride's seed and the sky your own
// clock says it is. It is the ride screen's 2D view: the coach rides along and
// says their lines in a speech bubble, and like the rest of the panel it never
// touches the trainer: the hills are drawn for looks.

const toggleMute = () => getRuntime().rides.command({ type: 'muteCoach' })

export function PixelRoad({ switcher = null }: { switcher?: ReactNode }) {
  const mode = useSettings((s) => s.coach.rideAlong)
  const coachOn = useSettings((s) => s.coach.enabled)
  const personaId = useSettings((s) => s.coach.personaId)
  const muted = useCoachTalk((s) => s.muted)
  const riding = useRide((s) => s.active && !s.saving && s.snapshot?.state !== 'finished')
  const { ftpW } = useFtp()
  const meta = useCoachPack(personaId).meta
  if (mode === 'off') return null
  const setMode = (rideAlong: 'open' | 'minimized') => void patchSettings({ coach: { ...settingsStore.getState().coach, rideAlong } })

  return (
    <section className="rounded-2xl border border-line bg-panel" aria-label="Pixel road" data-testid="pixel-road-panel" data-mode={mode} data-snap>
      <div className="flex items-center justify-between gap-3 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {switcher ? <div data-snap-hide>{switcher}</div> : <span className="eyebrow text-ink-faint">Pixel road</span>}
          <GapReadout name={meta.name} ftpW={ftpW} />
        </div>
        <div className="flex items-center gap-1" data-snap-hide>
          {coachOn && riding && (
            <Button size="sm" variant="ghost" onClick={toggleMute} aria-pressed={muted} data-testid="pixel-road-mute" title={muted ? 'Muted for this ride. Press again, or C, to unmute.' : 'Mute the coach for this ride (C)'}>
              {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
              Mute coach
            </Button>
          )}
          <Button
            size="iconSm"
            variant="ghost"
            onClick={() => setMode(mode === 'open' ? 'minimized' : 'open')}
            aria-label={mode === 'open' ? 'Minimize pixel road' : 'Show pixel road'}
            aria-expanded={mode === 'open'}
            data-testid="pixel-road-toggle"
          >
            {mode === 'open' ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </Button>
        </div>
      </div>
      {mode === 'open' && <Scene ftpW={ftpW} coachHue={avatarHue(meta.id)} personaId={meta.id} coachOn={coachOn} muted={muted} />}
    </section>
  )
}

function Scene({ ftpW, coachHue, personaId, coachOn, muted }: { ftpW: number; coachHue: number; personaId: string; coachOn: boolean; muted: boolean }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const reduced = useReducedMotion()
  const [layout, setLayout] = useState<PixelLayout | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const onPlace = useCallback((p: Place) => setPlace(p), [])

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.clientWidth)
      if (w <= 0) return
      setLayout((prev) => {
        const next = pixelLayout(w, window.devicePixelRatio || 1)
        return prev && prev.artW === next.artW && prev.cssW === next.cssW ? prev : next
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // the bubble rides over the coach's head, and a new one starts there
  const { bubbleRef, onCoachHead } = useBubblePlace(layout)
  usePixelLoop(canvas, layout, { ftpW, coachHue, reduced, onPlace, onCoachHead })
  const { onRoadClick, reveal } = useSmoker(canvas, layout)

  return (
    <div ref={wrap} className="relative overflow-hidden rounded-b-2xl" style={{ height: layout ? layout.cssH : 216 }}>
      {layout && (
        <>
          <canvas
            ref={canvas}
            width={layout.artW}
            height={ART_H}
            // every art pixel the same whole number of device pixels: the canvas overhangs the panel by under one
            // art pixel, centred, rather than stretching to fit
            className="absolute top-0 block h-full max-w-none [image-rendering:pixelated]"
            style={{ width: layout.canvasCssW, left: layout.offsetX }}
            role="img"
            aria-label="You, your coach and Sir Loin riding through a pixel-art world"
            data-testid="pixel-road"
            onClick={onRoadClick}
            // quick clicks would select the page's text
            onMouseDown={(e) => e.detail > 1 && e.preventDefault()}
          />
          <PixelHud layout={layout} place={place} />
          <PixelBubble ref={bubbleRef} personaId={personaId} coachOn={coachOn} muted={muted} />
        </>
      )}
      {reveal}
    </div>
  )
}

/**
 * Smoking a hog on a billboard (`@core/pixel-road/smoker`), and the pulled pork when a board is full of smoke. The
 * loop only lets it happen where the joke boards are, so never in the iPhone build.
 */
function useSmoker(canvas: RefObject<HTMLCanvasElement | null>, layout: PixelLayout | null) {
  // from the click that fills a board until the pulled pork is closed, so it can't go off twice
  const going = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const closed = useCallback(() => {
    going.current = false
    clearSmoke()
  }, [])
  const { show, reveal } = usePulledPork(closed)

  const onRoadClick = useCallback(
    (e: MouseEvent<HTMLCanvasElement>) => {
      const el = canvas.current
      if (!el || !layout || going.current) return
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return
      if (!smokeHogAt(((e.clientX - r.left) / r.width) * layout.artW, ((e.clientY - r.top) / r.height) * ART_H)) return
      going.current = true
      // a moment with the board full of smoke, then the curtain
      timer.current = setTimeout(show, SMOKE_HOLD_MS)
    },
    [canvas, layout, show],
  )

  return { onRoadClick, reveal }
}
