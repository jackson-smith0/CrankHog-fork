// Pulled pork: what's at the end of smoking a hog on the Pixel Road, or of
// asking for it (`@core/pixel-road/smoker`). No captions of ours and no
// curtain: the whole app swells, leans and churns away like water, its
// colours running, and the picture comes up through it, sloshing about until
// it lies flat and still, filling the screen (`porkWaveAt`). Once it has
// settled, a click closes it, or Esc at any point. Clicks that are still part
// of the run that smoked the board don't count (`WOLVES_CALM_MS`). Under
// Reduce Motion nothing moves: the picture fades in. Tab stays on it (on a
// workout, Tab is the key that skips an interval), and once it closes, focus
// goes back where it was: the chat box or the search field it was asked in.
//
// Nothing happens until the picture has loaded, so a slow or failed fetch can
// never wash the app away into a broken image: if it can't load, it closes.
// Loaded on demand (`PulledPorkOnDemand`), and never in the iPhone build.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { WOLVES_CALM_MS } from '@core/mascot/crank'
import { PORK_WAVE, porkWaveAt, PULLED_PORK, type WaveLayer } from '@core/pixel-road/smoker'
import { useReducedMotion } from '../../ui/use-reduced-motion'
import { PULLED_PORK_FILTER, PULLED_PORK_TESTID } from './pulled-pork-on-page'
import pulledPork from './pulled-pork.jpg'

const APP_RIPPLE = `${PULLED_PORK_FILTER}app-ripple`
const PICTURE_RIPPLE = `${PULLED_PORK_FILTER}picture-ripple`

/** One SVG filter's moving parts: the swell, the ripple it pushes the pixels by, and the colour turn. */
interface Ripple {
  swell: RefObject<SVGFETurbulenceElement | null>
  wave: RefObject<SVGFEDisplacementMapElement | null>
  hue: RefObject<SVGFEColorMatrixElement | null>
}

function setRipple(r: Ripple, layer: WaveLayer, swell: string): void {
  r.swell.current?.setAttribute('baseFrequency', swell)
  r.wave.current?.setAttribute('scale', layer.ripple.toFixed(1))
  r.hue.current?.setAttribute('values', layer.hue.toFixed(1))
}

const lean = (l: WaveLayer) => `rotate(${l.tilt.toFixed(2)}deg) scale(${l.zoom.toFixed(3)})`

export function PulledPork({ onClose }: { onClose: () => void }) {
  const reduced = useReducedMotion()
  // the picture has loaded, and it can start
  const [ready, setReady] = useState(false)
  // the picture has settled, and a click may close it
  const [settled, setSettled] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  const app: Ripple = { swell: useRef(null), wave: useRef(null), hue: useRef(null) }
  const pic: Ripple = { swell: useRef(null), wave: useRef(null), hue: useRef(null) }
  // the last click, with the wave starting counted as one
  const lastClick = useRef(0)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  // where focus was when it was asked for, to go back to however it closes
  useEffect(() => {
    const before = document.activeElement
    return () => {
      if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    let live = true
    const img = new Image()
    img.src = pulledPork
    const load = typeof img.decode === 'function' ? img.decode() : new Promise((ok, fail) => Object.assign(img, { onload: ok, onerror: fail }))
    load.then(
      () => live && setReady(true),
      () => live && close.current(),
    )
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    lastClick.current = Date.now()
    ref.current?.focus()
    const t = setTimeout(() => setSettled(true), reduced ? PORK_WAVE.fadeMs : PORK_WAVE.pictureAtMs + PORK_WAVE.settleMs)
    return () => clearTimeout(t)
  }, [ready, reduced])

  // the wave: the app churns away and the picture sloshes up out of it. The app's own ripple and lean come off as
  // soon as the picture has covered it, and are put back however this ends.
  useEffect(() => {
    if (!ready || reduced) return
    const root = document.getElementById('root')
    const before = { filter: root?.style.filter ?? '', transform: root?.style.transform ?? '' }
    const restore = () => {
      if (!root) return
      root.style.filter = before.filter
      root.style.transform = before.transform
    }
    if (root) root.style.filter = `url(#${APP_RIPPLE})`
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = now - start
      const f = porkWaveAt(t)
      const swell = `${f.swell[0].toFixed(5)} ${f.swell[1].toFixed(5)}`
      setRipple(app, f.app, swell)
      setRipple(pic, f.picture, swell)
      if (picture.current) picture.current.style.transform = lean(f.picture)
      if (root) {
        if (t > PORK_WAVE.pictureAtMs + PORK_WAVE.fadeMs) restore()
        else root.style.transform = lean(f.app)
      }
      if (!f.done) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      restore()
    }
    // the refs are stable; it runs once the picture is ready
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, reduced])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // nothing behind it is in reach: Tab stays on the picture
      if (e.key === 'Tab' && ref.current) {
        e.preventDefault()
        ref.current.focus()
        return
      }
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!ready) return null

  const onClick = () => {
    const now = Date.now()
    const calm = now - lastClick.current >= WOLVES_CALM_MS
    lastClick.current = now
    // still clicking from smoking the board, or still washing in: let it play
    if (calm && settled) onClose()
  }

  const comeUp = reduced ? `wolves-fade ${PORK_WAVE.fadeMs}ms ease-out both` : `wolves-fade ${PORK_WAVE.fadeMs}ms ease-in ${PORK_WAVE.pictureAtMs}ms both`
  const start = porkWaveAt(0)

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Pulled pork"
      tabIndex={-1}
      className="fixed inset-0 z-[100] cursor-pointer select-none overflow-hidden outline-none"
      onClick={onClick}
      data-settled={settled || undefined}
      data-testid={PULLED_PORK_TESTID}
    >
      {!reduced && (
        <svg aria-hidden width="0" height="0" className="absolute">
          <defs>
            {[
              { id: APP_RIPPLE, r: app, layer: start.app },
              { id: PICTURE_RIPPLE, r: pic, layer: start.picture },
            ].map(({ id, r, layer }) => (
              <filter key={id} id={id} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
                <feTurbulence ref={r.swell} type="fractalNoise" baseFrequency={`${start.swell[0]} ${start.swell[1]}`} numOctaves={1} seed={7} result="swell" />
                <feDisplacementMap ref={r.wave} in="SourceGraphic" in2="swell" scale={layer.ripple} xChannelSelector="R" yChannelSelector="G" result="rippled" />
                <feColorMatrix ref={r.hue} in="rippled" type="hueRotate" values={String(layer.hue)} />
              </filter>
            ))}
          </defs>
        </svg>
      )}
      {/* the picture fills the screen: a dimmed, blurred copy behind it, the picture itself in the middle */}
      <div className="absolute inset-0 overflow-hidden bg-night" style={{ animation: comeUp, filter: reduced || settled ? undefined : `url(#${PICTURE_RIPPLE})` }} data-testid="pulled-pork-wash">
        <div ref={picture} className="absolute inset-0 flex items-center justify-center p-6" style={reduced ? undefined : { transform: lean(start.picture) }}>
          <img src={pulledPork} alt="" aria-hidden draggable={false} className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-2xl" />
          <img src={pulledPork} alt={PULLED_PORK} draggable={false} className="relative aspect-square w-[min(90vw,84vh,760px)] rounded-2xl shadow-2xl" data-testid="pulled-pork-picture" />
        </div>
      </div>
    </div>,
    document.body,
  )
}
