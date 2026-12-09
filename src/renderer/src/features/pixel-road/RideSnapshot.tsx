import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { ART_H, Raster, renderFrame, SpriteCache, type FrameCaches } from '@core/pixel-road'
import { snapshotLayout, snapshotScene, type SnapshotLayout, type SnapshotRide, type ViewerZone } from '@core/pixel-road/snapshot'
import { cn } from '../../ui/cn'

// A still of the Pixel Road where a ride ended, for a ride in the Community
// feed. The world comes from the ride id's seed and its distance, so nothing
// but the numbers ever goes up. Drawn once when it scrolls into view and again
// after a resize; it never moves, so Reduce Motion has nothing to hold still.

/** One set of drawn sprites and skies for every still on screen, let go when the last one goes. */
const caches: FrameCaches = { sprites: new SpriteCache(), sky: new Map() }
/** The frame each still is drawn into before its strip is copied out: drawing is synchronous, so one does for all. */
let scratch: { image: ImageData; raster: Raster } | null = null
let mounted = 0

const RESIZE_MS = 150
const DEFAULT_H = 72

const canWatch = (): boolean => typeof IntersectionObserver !== 'undefined'

function holdCaches(): () => void {
  mounted++
  return () => {
    mounted--
    if (mounted > 0) return
    caches.sprites.clear()
    caches.sky.clear()
    scratch = null
  }
}

function scratchFor(artW: number): { image: ImageData; raster: Raster } {
  if (scratch?.raster.w !== artW) {
    const image = new ImageData(artW, ART_H)
    scratch = { image, raster: new Raster(artW, ART_H, new Uint32Array(image.data.buffer)) }
  }
  return scratch
}

/** The viewer's own zone at the moment the ride ended, the way the live view finds its place. */
function viewerZone(at: number): ViewerZone {
  let timeZone: string | undefined
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    timeZone = undefined
  }
  return { timeZone, offsetMin: new Date(Number.isFinite(at) ? at : 0).getTimezoneOffset() }
}

function drawStill(el: HTMLCanvasElement, ride: SnapshotRide, layout: SnapshotLayout): void {
  const ctx = el.getContext('2d')
  if (!ctx) return
  const { scene, top } = snapshotScene(ride, layout, viewerZone(ride.endedAt))
  const { image, raster } = scratchFor(layout.artW)
  raster.fill(0)
  renderFrame(raster, scene, caches)
  // sized here rather than by React, so a resize swaps one still for the next without a blank frame between
  if (el.width !== layout.artW) el.width = layout.artW
  if (el.height !== layout.rows) el.height = layout.rows
  ctx.putImageData(image, 0, -top, 0, top, layout.artW, layout.rows)
}

export function RideSnapshot({
  rideId,
  distanceM,
  movingS,
  endedAt,
  hog = false,
  className,
  height = DEFAULT_H,
}: {
  rideId: string
  distanceM: number
  movingS: number
  endedAt: number
  hog?: boolean
  className?: string
  /** CSS px. */
  height?: number
}): JSX.Element {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawn = useRef('')
  const [width, setWidth] = useState(0)
  // where nothing can say when it's on screen (a test page), it just draws
  const [inView, setInView] = useState(() => !canWatch())
  const [seen, setSeen] = useState(() => !canWatch())
  const h = Number.isFinite(height) && height > 0 ? height : DEFAULT_H

  useEffect(holdCaches, [])

  // the strip's width now, and again once a resize settles; a strip that's hidden keeps the width it had
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.clientWidth)
      if (w > 0) setWidth(w)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const ro = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(measure, RESIZE_MS)
    })
    ro.observe(el)
    return () => {
      clearTimeout(timer)
      ro.disconnect()
    }
  }, [])

  // nothing is drawn, or even made, until the card comes near the screen
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    if (!canWatch()) return
    const io = new IntersectionObserver(
      (entries) => {
        const near = entries[entries.length - 1]?.isIntersecting ?? false
        setInView(near)
        if (near) setSeen(true)
      },
      { rootMargin: '200px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const layout = useMemo(() => (width > 0 ? snapshotLayout(width, h, window.devicePixelRatio || 1) : null), [width, h])

  useEffect(() => {
    const el = canvas.current
    if (!el || !layout || !inView) return
    const key = [rideId, distanceM, movingS, endedAt, hog, layout.artW, layout.rows, layout.riderX].join('|')
    if (drawn.current === key) return
    drawn.current = key
    try {
      drawStill(el, { rideId, distanceM, movingS, endedAt, hog }, layout)
    } catch {
      // a still that can't be drawn leaves the panel's ground showing
    }
  }, [layout, inView, seen, rideId, distanceM, movingS, endedAt, hog])

  return (
    <div ref={wrap} className={cn('relative overflow-hidden rounded-xl bg-panel-2', className)} style={{ height: h }} aria-hidden data-testid="ride-snapshot">
      {layout && seen && (
        <canvas
          ref={canvas}
          // every art pixel the same whole number of device pixels, as in the live view: the canvas overhangs the
          // strip by under one art pixel, centred, rather than stretching to fit
          className="absolute top-0 block max-w-none [image-rendering:pixelated]"
          style={{ width: layout.canvasCssW, height: layout.rows * layout.cssPerArt, left: layout.offsetX }}
        />
      )}
    </div>
  )
}
