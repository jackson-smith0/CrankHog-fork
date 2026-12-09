import { useEffect, useRef } from 'react'
import { ART_H, CLEAR, Raster, renderFrame, SpriteCache, type FrameCaches } from '@core/pixel-road'
import { snapshotLayout, snapshotScene } from '@core/pixel-road/snapshot'
import { rasterSprite } from '@core/pixel-road/sprites'
import type { Look } from '@core/wardrobe'

// The Pixel Road's rider in a look, for the Wardrobe page and the wardrobe
// lab: on the real road, by day or by night, cropped round the rider; or the
// sprite alone, blown up, to see every pixel.

const caches: FrameCaches = { sprites: new SpriteCache(512), sky: new Map() }
/** The crop round the rider, art px. */
const CROP = { w: 150, h: 84, before: 70 }

/** Draws `src` (art px) into the canvas at a whole-number scale, without smoothing. */
function blit(el: HTMLCanvasElement, src: ImageData, scale: number): void {
  const off = document.createElement('canvas')
  off.width = src.width
  off.height = src.height
  off.getContext('2d')!.putImageData(src, 0, 0)
  el.width = src.width * scale
  el.height = src.height * scale
  const ctx = el.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(off, 0, 0, el.width, el.height)
}

/** The rider in `look` on a stretch of the Pixel Road, `night` 0 by day to 1. */
export function PixelScene({ look, night, scale = 2, className }: { look: Look; night: number; scale?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const layout = snapshotLayout(288, ART_H, 1)
    const { scene } = snapshotScene({ rideId: 'wardrobe-study', distanceM: 3_400, movingS: 0, endedAt: 0 }, layout, { timeZone: 'UTC', offsetMin: 0 })
    const image = new ImageData(layout.artW, ART_H)
    const raster = new Raster(layout.artW, ART_H, new Uint32Array(image.data.buffer))
    renderFrame(raster, { ...scene, night, weather: CLEAR, cast: scene.cast.map((c) => (c.kind === 'rider' ? { ...c, look } : c)) }, caches)
    // the rider's wheels are about 184 px down the frame: crop round them
    const crop = new ImageData(CROP.w, CROP.h)
    const x0 = layout.riderX - CROP.before
    const y0 = 190 - CROP.h
    for (let y = 0; y < CROP.h; y++) crop.data.set(image.data.subarray(((y0 + y) * layout.artW + x0) * 4, ((y0 + y) * layout.artW + x0 + CROP.w) * 4), y * CROP.w * 4)
    blit(el, crop, scale)
  }, [look, night, scale])
  return <canvas ref={ref} className={className} style={{ borderRadius: 6, display: 'block', imageRendering: 'pixelated', maxWidth: '100%', height: 'auto' }} aria-hidden />
}

/** The rider's sprite alone, blown up `scale` times, on a clear ground. */
export function PixelSprite({ look, standing = false, scale = 4, className }: { look: Look; standing?: boolean; scale?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const s = rasterSprite({ kind: 'rider', frame: 1, spoke: 0, tilt: 0, standing, look })
    const image = new ImageData(s.w, s.h)
    new Uint32Array(image.data.buffer).set(s.px)
    blit(el, image, scale)
  }, [look, standing, scale])
  return <canvas ref={ref} className={className} style={{ display: 'block', imageRendering: 'pixelated' }} aria-hidden />
}
