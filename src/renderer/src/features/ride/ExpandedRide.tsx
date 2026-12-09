import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Minimize2 } from 'lucide-react'
import { isShortcut } from '../../app/hotkeys'
import { useRide } from '../../stores/ride'
import { useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { Segmented } from '../../ui/Segmented'
import { cn } from '../../ui/cn'
import { formatDuration } from '../../ui/format'
import { CueBanner } from './CueBanner'
import { RideButtons } from './RideButtons'
import { useIdle } from '../../ui/use-idle'
import { Cockpit, glass, IntervalCard, RoadAhead } from './ExpandedHud'
import { VIEW_LABELS, type PanelView } from './ride-views'

const TileMap = lazy(() => import('../journeys/TileMap').then((m) => ({ default: m.TileMap })))

// The ride panel blown up to the whole window: the map, or in 3D the rider
// (and the coach, where Settings → Coach puts them) seen from behind, with the
// instruments over it (ExpandedHud.tsx): a cockpit
// along the bottom, the interval top centre on a workout, the road ahead top
// right on a journey. What they show is the rider's choice (Settings → Full-window
// view). Mute, lap, pause and finish sit under the view switcher, fading with
// it when the mouse is still. Esc or F goes back to the ride screen.

export function ExpandedRide({ view, views, onView, onClose }: { view: 'map' | '3d'; views: PanelView[]; onView: (v: PanelView) => void; onClose: () => void }) {
  const course = useRide((s) => s.journeyCourse)
  const tick = useRide((s) => s.plan?.journey ?? null)
  const workout = useRide((s) => s.workout !== null)
  const prefs = useSettings((s) => s.hud.cockpit)
  const idle = useIdle(3_000)
  const controls = useRef<HTMLDivElement>(null)
  const controlsH = useHeight(controls)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc that closed the finish dialog (it marks the key handled), or a key pressed in it, stays with the dialog;
      // a held F is one press, not open-close-open
      if (e.defaultPrevented || !isShortcut(e)) return
      if (e.key === 'Escape' || e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!course || !tick) return null
  const mapViews = views.filter((v): v is 'map' | '3d' => v === 'map' || v === '3d')
  return createPortal(
    <div className={cn('fixed inset-0 z-50 bg-bg text-ink', idle && 'cursor-none')} data-testid="ride-expanded" data-idle={idle || undefined}>
      <Suspense fallback={<div className="size-full bg-panel-2" />}>
        <TileMap course={course} tick={tick} zoom="today" tilt={view === '3d'} height={0} fill labels={!idle} onFail={onClose} />
      </Suspense>

      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-2 p-3">
        {/* a phone: the title and the controls on one row, the interval under them; wider: the interval between them */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3">
          <div className="flex min-w-0 flex-col items-start gap-2">
            <TitleChip />
          </div>
          <div className="col-span-2 row-start-2 flex justify-center sm:col-span-1 sm:col-start-2 sm:row-start-1">{workout && prefs.interval && <IntervalCard />}</div>
          <div className="col-start-2 row-start-1 flex flex-col items-end gap-2 sm:col-start-3">
            {/* the view switcher and the ride's buttons: they fade when the mouse is still, and the road ahead slides up into the corner */}
            <div ref={controls} className={cn('flex flex-col items-end gap-2 transition-opacity duration-500', idle ? 'pointer-events-none opacity-0' : 'pointer-events-auto')}>
              <div className="flex items-center gap-2">
                {mapViews.length > 1 && (
                  <div className="rounded-xl bg-panel/85 shadow-lg backdrop-blur-sm">
                    <Segmented
                      ariaLabel="Ride view"
                      value={view}
                      onChange={onView}
                      options={mapViews.map((v) => ({
                        value: v,
                        ...VIEW_LABELS[v],
                      }))}
                    />
                  </div>
                )}
                <Button
                  size="iconSm"
                  variant="secondary"
                  className="bg-panel/85 shadow-lg backdrop-blur-sm"
                  onClick={onClose}
                  aria-label="Leave the expanded view"
                  title="Back to the ride screen (Esc or F)"
                  data-testid="ride-collapse"
                >
                  <Minimize2 className="size-4" />
                </Button>
              </div>
              <div className="flex items-center gap-2" data-testid="expanded-ride-buttons">
                <RideButtons overlay />
              </div>
            </div>
            {prefs.roadAhead && (
              <div
                className="hidden transition-transform duration-500 ease-out motion-reduce:transition-none sm:block"
                // up by the controls and the gap under them (gap-2)
                style={idle ? { transform: `translateY(-${controlsH + 8}px)` } : undefined}
                data-testid="road-ahead-slot"
              >
                <RoadAhead />
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-auto mx-auto flex w-full max-w-3xl flex-col gap-1.5">
          <CueBanner />
          <Cockpit idle={idle} />
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** An element's height as it changes, px. */
function useHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // told once straight away, then on every change
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight))
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref])
  return height
}

function TitleChip() {
  const name = useRide((s) => s.snapshot?.name ?? s.workout?.plan.name ?? s.journeyCourse?.name ?? '')
  const elapsed = useRide((s) => s.snapshot?.elapsedS ?? 0)
  const remaining = useRide((s) => s.plan?.remainingS ?? null)
  const active = useRide((s) => s.active)
  const state = useRide((s) => s.snapshot?.state ?? 'idle')
  return (
    <div className={cn(glass, 'pointer-events-auto flex max-w-full items-center gap-1.5 px-3 py-1 text-xs')} data-testid="expanded-title">
      {/* the recording bar's dot: recording, paused (and said so, as the buttons fade), or waiting for the first pedal stroke */}
      {active && (
        <span
          className={cn('size-2 shrink-0 rounded-full', state === 'waiting' ? 'bg-ink-faint' : state === 'paused' ? 'bg-warn' : 'animate-pulse bg-bad')}
          title={state === 'waiting' ? 'Start pedaling to begin' : state === 'paused' ? 'Paused' : 'Recording'}
        />
      )}
      {active && state === 'paused' && <span className="shrink-0 font-semibold text-warn">Paused ·</span>}
      <span className="truncate">
        <span className="font-semibold">{name}</span>
        <span className="tabular text-ink-dim">
          {' '}
          · {formatDuration(elapsed)}
          {remaining !== null && ` · ${formatDuration(remaining)} to go`}
        </span>
      </span>
    </div>
  )
}
