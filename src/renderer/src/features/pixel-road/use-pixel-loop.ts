// The Pixel Road's frame loop. It reads the ride from the stores (never React
// state), hands a scene to the pure renderer in core and copies the pixels to
// the canvas. Capped at 30 fps; under Reduce Motion the camera holds still and
// a frame comes once a second, for the riders, numbers, sky and weather; and
// nothing at all while nobody can see the window. It never touches the trainer.
// A friend's ghost, when one races the ride (community/ghost.ts), rides along
// see-through at its gap.
import { useEffect, type RefObject } from 'react'
import {
  ART_H,
  BIOMES,
  biomeAt,
  castScreenX,
  createWorld,
  describeWeather,
  FLAT_ROAD,
  followCamera,
  GHOST_IN_SHOT_M,
  hillsRoad,
  HOG_IN_SHOT_M,
  nightAmount,
  onTheClock,
  placeForZone,
  Raster,
  reliefRoad,
  renderFrame,
  seedFromId,
  smokeClick,
  smokeOn,
  SMOKER_IDLE,
  SpriteCache,
  standingNext,
  weatherNow,
  weatherTimeline,
  PX_PER_M,
  LANE,
  ROAD_BASE,
  type BillboardContext,
  type CastInput,
  type CastKind,
  type FrameShown,
  type PixelLayout,
  type Smoker,
  type WeatherKind,
  type World,
  type WeatherTimeline,
} from '@core/pixel-road'
import { ghostDistAt } from '@core/community/ghost'
import { advanceHogRace } from '../../brand/hog/useHogRace'
import { friendGhostFor } from '../../community/ghost'
import { isNative } from '../../platform/native'
import { currentPace } from '../journeys/frame-pace'
import { advanceRideAlong } from '../../coach/ride-along/race'
import { liveStore } from '../../stores/live'
import { rideStore, riderSpeedKmh } from '../../stores/ride'
import { settingsStore } from '../../stores/settings'
import { wardrobeStore } from '../../wardrobe/store'
import { rideRise } from './ride-relief'

const FRAME_MS = 1000 / 30
/** How often to ask the clock whether it is night (a sunset fades over DUSK_S either side, in five palette steps), and whether the rider is on the clock. */
const NIGHT_CHECK_MS = 5_000
const COACH_RPM = 88
const HOG_RPM = 94
const GHOST_RPM = 90
const TAU = Math.PI * 2

export interface Place {
  biome: string
  weather: WeatherKind
}

/**
 * Where the view is, kept across remounts and tab switches so the world
 * doesn't jump: one per ride, started over when the ride changes.
 */
const view = {
  rideId: '' as string,
  world: null as World | null,
  weather: null as WeatherTimeline | null,
  cameraM: 0,
  animS: 0,
  crank: { rider: 0, coach: 0, hog: 0, ghost: 0 } as Record<CastKind, number>,
  standing: { rider: false, coach: false, hog: false, ghost: false } as Record<CastKind, boolean>,
  caches: { sprites: new SpriteCache(), sky: new Map<string, Uint32Array>() },
  /** A hog rider's board being smoked (`@core/pixel-road/smoker`). */
  smoker: SMOKER_IDLE as Smoker,
  /** What the last frame showed, for working out what a click landed on. */
  shown: null as (FrameShown & { billboards: BillboardContext }) | null,
  /** The boards it showed, by stretch, so a board never changes while it's on screen (`BillboardContext.keep`). */
  kept: new Map() as NonNullable<BillboardContext['keep']>,
}

/**
 * A click on the road at (x, y), art px: it smokes the hog rider's board it lands on, or keeps one smoking, unless it
 * lands on a rider in front of it. True on the click that fills a board. Only where the joke boards are (never the
 * iPhone build).
 */
export function smokeHogAt(x: number, y: number): boolean {
  const s = view.shown
  if (!s || s.billboards.set !== 'all') return false
  const r = smokeClick(view.smoker, s.boards, x, y, performance.now(), s.cast)
  view.smoker = r.smoker
  return r.fired
}

/** The smoke clears (once the pulled pork has been seen). */
export function clearSmoke(): void {
  view.smoker = SMOKER_IDLE
}

/**
 * Lets the drawn sprites and skies go: when the view closes and when a new ride starts, so the ~20 MB they can
 * grow to doesn't stay for the app's whole life.
 */
export function releasePixelCaches(): void {
  view.caches.sprites.clear()
  view.caches.sky.clear()
}

/** How much the caches hold right now (for tests). */
export function pixelCacheSizes(): { sprites: number; skies: number } {
  return { sprites: view.caches.sprites.size, skies: view.caches.sky.size }
}

function forRide(rideId: string, distanceM: number): void {
  if (view.rideId === rideId && view.world) return
  if (view.world) releasePixelCaches()
  const seed = seedFromId(rideId)
  view.rideId = rideId
  view.world = createWorld(seed)
  view.weather = weatherTimeline(seed)
  view.cameraM = distanceM
  view.animS = 0
  view.smoker = SMOKER_IDLE
  view.kept = new Map()
}

/** The world the ride screen shows before recording starts. */
const PREVIEW_RIDE = 'preview'

/**
 * Which billboards stand by the road: the hog riders everywhere, and the boards that are only the joke everywhere
 * but the App Store build, like the two wolves on Home. The company truck comes out on a weekday between nine and five.
 * Before recording, a hog rider's board also stands at the start of the road, so there's one to smoke off the bike.
 */
function billboardsNow(): { riding: BillboardContext; before: BillboardContext } {
  const now = new Date()
  const riding: BillboardContext = { set: isNative() ? 'tame' : 'all', onTheClock: onTheClock(now.getDay(), now.getHours()) }
  return { riding, before: { ...riding, start: true } }
}

function clockNight(): number {
  const zone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone
    } catch {
      return undefined
    }
  })()
  const now = Date.now()
  return nightAmount(now, placeForZone(zone, new Date(now).getTimezoneOffset()))
}

export function usePixelLoop(
  canvas: RefObject<HTMLCanvasElement | null>,
  layout: PixelLayout | null,
  o: { ftpW: number; coachHue: number; reduced: boolean; onPlace: (p: Place) => void; onCoachHead?: (head: { x: number; y: number }) => void },
): void {
  const { ftpW, coachHue, reduced, onPlace, onCoachHead } = o
  useEffect(() => {
    const el = canvas.current
    if (!el || !layout) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    // the raster draws straight into the image's pixels: no copy per frame
    const image = new ImageData(layout.artW, ART_H)
    const raster = new Raster(layout.artW, ART_H, new Uint32Array(image.data.buffer))
    let night = clockNight()
    let billboards = billboardsNow()
    let lastNightCheck = performance.now()
    let last = 0
    let lastPlace = ''
    // when the ride's distance last changed: it comes about once a second, and the camera aims past it by the time since
    let reading: { m: number | null; at: number } = { m: null, at: 0 }
    // and its moving time, which a friend's ghost is placed by, the same way
    let clock: { s: number; at: number } = { s: 0, at: 0 }

    const draw = (now: number) => {
      const ride = rideStore.getState()
      const live = liveStore.getState()
      forRide(ride.rideId ?? PREVIEW_RIDE, ride.snapshot?.distanceM ?? 0)
      const world = view.world!
      const dt = last === 0 ? 0 : Math.min(0.5, (now - last) / 1000)
      last = now
      // often enough that a sunset fades through all its steps rather than jumping
      if (now - lastNightCheck > NIGHT_CHECK_MS) {
        night = clockNight()
        billboards = billboardsNow()
        lastNightCheck = now
      }

      const state = ride.snapshot?.state
      const power = live.power3s ?? live.power ?? 0
      const moving = state === 'riding' || (!ride.active && power > 0)
      const speedMps = moving ? (riderSpeedKmh(ride.plan, live.speedKmh) ?? 0) / 3.6 : 0
      const target = ride.active && ride.snapshot ? ride.snapshot.distanceM : null
      if (target !== reading.m) reading = { m: target, at: now }
      const movingS = ride.snapshot?.movingS ?? 0
      if (movingS !== clock.s) clock = { s: movingS, at: now }
      if (!reduced) {
        view.cameraM = followCamera(view.cameraM, target, speedMps, dt, (now - reading.at) / 1000)
        view.animS += dt
        if (moving) {
          view.crank.rider += ((live.cadence ?? 0) / 60) * TAU * dt
          view.crank.coach += (COACH_RPM / 60) * TAU * dt
          view.crank.hog += (HOG_RPM / 60) * TAU * dt
        }
      }
      // under Reduce Motion the camera stays put, so nothing scrolls: the riders, numbers, sky and weather still update

      // a ride with a real grade draws its own road, never one that climbs where the grade box says it falls; held
      // flat under Reduce Motion, where following it would mean moving it. A ride with no grade gets the seed's hills
      const rise = rideRise(view.cameraM)
      const road = rise ? (reduced ? FLAT_ROAD : reliefRoad(rise, view.cameraM)) : hillsRoad(world)

      const coachGap = advanceRideAlong(now, ftpW).gapM
      const hogGap = advanceHogRace(now, ftpW).gapM
      // a friend's ghost, from the ride's moving time and distance: smoothed between readings like the camera, except
      // under Reduce Motion, where the camera holds still and the ghost goes by the once-a-second numbers
      const ghost = ride.active && ride.snapshot ? friendGhostFor(ride.rideId) : null
      let ghostGap: number | null = null
      if (ghost) {
        const t = movingS + (moving && !reduced ? Math.min(1, (now - clock.at) / 1000) : 0)
        const ghostM = ghostDistAt(ghost.samples, t)
        ghostGap = ghostM - (reduced ? (ride.snapshot?.distanceM ?? 0) : view.cameraM)
        const rolling = moving && t < (ghost.samples.at(-1)?.tS ?? 0)
        if (rolling && !reduced) view.crank.ghost += (GHOST_RPM / 60) * TAU * dt
      }
      const mix = biomeAt(world, view.cameraM)
      const weather = weatherNow(view.weather!, ride.snapshot?.movingS ?? 0, mix)

      const cast: CastInput[] = []
      const add = (kind: CastKind, gapM: number) => {
        const x = castScreenX(layout, kind, gapM)
        const m = view.cameraM + (x - layout.riderX) / PX_PER_M
        view.standing[kind] = standingNext(view.standing[kind], road.poseGradePct(m))
        const crank = view.crank[kind]
        cast.push({
          kind,
          x,
          crankRad: crank,
          wheelM: view.cameraM + gapM,
          standing: view.standing[kind],
          bob: view.standing[kind] && !reduced && Math.sin(crank * 2) > 0 ? 1 : 0,
          jerseyHue: kind === 'coach' ? coachHue : undefined,
          // the rider in their wardrobe (the sprites are cached by look, so this costs nothing per frame)
          look: kind === 'rider' ? wardrobeStore.getState().look : undefined,
        })
      }
      // the far lane first, so you ride in front of them
      add('coach', coachGap)
      if (Math.abs(hogGap) <= HOG_IN_SHOT_M) add('hog', hogGap)
      if (ghostGap !== null && Math.abs(ghostGap) <= GHOST_IN_SHOT_M) add('ghost', ghostGap)
      add('rider', 0)

      const imperial = settingsStore.getState().units === 'imperial'
      const boards = view.rideId === PREVIEW_RIDE ? billboards.before : billboards.riding
      const shown = renderFrame(
        raster,
        {
          world,
          artW: layout.artW,
          riderX: layout.riderX,
          cameraM: view.cameraM,
          animS: view.animS,
          weather,
          night,
          cast,
          // a board stuck on a still screen would soon say the wrong distance
          boards: reduced ? null : imperial ? { unitM: 1609.344, label: 'mi' } : { unitM: 1000, label: 'km' },
          road,
          billboards: { ...boards, keep: view.kept },
          smoke: view.smoker.n !== null ? { n: view.smoker.n, amount: smokeOn(view.smoker, view.smoker.n, now) } : null,
        },
        view.caches,
      )
      view.shown = { ...shown, billboards: boards }
      view.kept = new Map(shown.boards.map((b) => [b.n, b.id]))
      ctx.putImageData(image, 0, 0)

      // where the coach's head is on screen, in CSS px, for their speech bubble to ride over
      const coach = cast.find((c) => c.kind === 'coach')
      if (onCoachHead && coach) {
        const s = layout.cssPerArt
        const m = view.cameraM + (coach.x - layout.riderX) / PX_PER_M
        onCoachHead({ x: layout.offsetX + (coach.x + 6) * s, y: (ROAD_BASE - road.height(m) + LANE.coach - 48) * s })
      }

      const here = mix.t < 0.5 ? mix.a : mix.b
      const place = `${here}|${describeWeather(weather)}`
      if (place !== lastPlace) {
        lastPlace = place
        onPlace({ biome: BIOMES[here].name, weather: describeWeather(weather) })
      }
    }

    let raf = 0
    let timer: ReturnType<typeof setInterval> | null = null
    let prev = 0
    // Nothing is drawn while nobody can see the window: the Mac app keeps background throttling off so a ride ticks
    // on, so the page never hears it is hidden and main says so instead (the same pace the 3D view rests by)
    if (reduced) {
      draw(performance.now())
      timer = setInterval(() => {
        if (currentPace() !== 'paused') draw(performance.now())
      }, 1000)
    } else {
      const step = (now: number) => {
        raf = requestAnimationFrame(step)
        if (currentPace() === 'paused' || now - prev < FRAME_MS - 1) return
        prev = now
        draw(now)
      }
      raf = requestAnimationFrame(step)
    }
    // and while it rests, both races go on, so the coach and Sir Loin are where they should be when it's back
    const races = setInterval(() => {
      if (currentPace() !== 'paused') return
      advanceRideAlong(performance.now(), ftpW)
      advanceHogRace(performance.now(), ftpW)
    }, 500)
    return () => {
      cancelAnimationFrame(raf)
      if (timer) clearInterval(timer)
      clearInterval(races)
    }
  }, [canvas, layout, ftpW, coachHue, reduced, onPlace, onCoachHead])

  // the view closing lets its drawn sprites and skies go
  useEffect(() => releasePixelCaches, [])
}
