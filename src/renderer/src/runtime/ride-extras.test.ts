import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { JourneyCourse } from '@core/journeys/course'
import type { JourneyTick } from '@core/journeys/types'
import { HOG_RACE_START, stepHogRace, type HogRaceState } from '@core/mascot/race'
import type { PlanTick } from '@core/ride/plan'
import { buildRoute } from '@core/routes/route'
import type { RoutePoint } from '@core/routes/model'
import type { RideJourney } from '../journeys/ride'
import { rideStore } from '../stores/ride'
import { trackRideExtras } from './ride-extras'

const hog = vi.hoisted(() => ({ state: null as HogRaceState | null }))
vi.mock('../brand/hog/useHogRace', () => ({ hogRaceState: () => hog.state }))

/** 12 km north: flat to 3 km, 3 km at 6 %, flat after; a bridge at 1 km. */
function testCourse(): JourneyCourse {
  const pts: RoutePoint[] = []
  for (let m = 0; m <= 12_000; m += 25) pts.push({ lat: 45 + m / 111_195, lon: 7, ele: 300 + 0.06 * Math.min(Math.max(m - 3000, 0), 3000), distM: m })
  const route = buildRoute(pts, { id: 'journey:hill', name: 'Hill', source: 'journey' })
  return { id: 'hill', name: 'Hill', kind: 'drop', start: 'A', end: 'B', route, lengthM: 12_000, milestones: [], bridges: [{ fromM: 1000, toM: 1040 }] }
}

const journeyOf = (course: JourneyCourse, o: { terrain?: 'real' | 'flat'; scenery?: boolean; startM?: number } = {}) =>
  ({ course, journey: null, scenery: o.scenery ?? false, layer: { opts: { startM: o.startM ?? 0, terrain: o.terrain ?? 'real' } } }) as unknown as RideJourney

/** Rides the store's journey tick from 0 to `toM` at 10 m/s, a tick a second. */
function ride(course: JourneyCourse, clock: { s: number }, toM: number, scenery = false): void {
  for (let m = 10; m <= toM; m += 10) {
    clock.s++
    const journey = { courseId: course.id, positionM: m, rideM: m, startM: 0, reversed: false, scenery } as JourneyTick
    rideStore.setState({ plan: { journey } as PlanTick })
  }
}

beforeEach(() => {
  hog.state = HOG_RACE_START
  rideStore.setState({ plan: null, rideId: null })
})

describe('trackRideExtras', () => {
  it('records the stretch ridden, the bridges and the climbs, from the store’s journey ticks', () => {
    const course = testCourse()
    const clock = { s: 0 }
    const t = trackRideExtras({ journey: journeyOf(course), movingS: () => clock.s })
    ride(course, clock, 7000)
    const x = t.stop()!
    expect(x.journey).toEqual({ courseId: 'hill', fromM: 0, toM: 7000 })
    expect(x.bridges).toBe(1)
    expect(x.climbs).toHaveLength(1)
    // about 3 km at 10 m/s
    expect(x.climbs![0]!.seconds).toBeGreaterThan(250)
    expect(x.climbs![0]!.seconds).toBeLessThan(350)
    expect(x.hog).toBeUndefined()
    // stopped: no more counting, and the same answer again
    ride(course, clock, 12_000)
    expect(t.stop()).toEqual(x)
  })

  it('times no climbs on flat terrain, and keeps nothing of a journey just for the view', () => {
    const course = testCourse()
    const clock = { s: 0 }
    const flat = trackRideExtras({ journey: journeyOf(course, { terrain: 'flat' }), movingS: () => clock.s })
    ride(course, clock, 7000)
    expect(flat.stop()).toEqual({ journey: { courseId: 'hill', fromM: 0, toM: 7000 }, bridges: 1 })
    const view = trackRideExtras({ journey: journeyOf(course, { scenery: true }), movingS: () => clock.s })
    ride(course, clock, 7000, true)
    expect(view.stop()).toBeUndefined()
  })

  it('records Sir Loin’s race when it ran this ride, and keeps nothing for a ride with no extras', () => {
    const clock = { s: 0 }
    const none = trackRideExtras({ journey: null, movingS: () => clock.s })
    rideStore.setState({ rideId: 'r1' })
    expect(none.stop()).toBeUndefined()

    // left over from the last ride: not this one's
    hog.state = stepHogRace(HOG_RACE_START, 0.5, { watts: 200, kmh: null }, 250)
    const t = trackRideExtras({ journey: null, movingS: () => clock.s })
    rideStore.setState({ rideId: 'r2' })
    // the new ride starts the race over, and it runs for 30 s
    hog.state = HOG_RACE_START
    for (let i = 0; i < 60; i++) {
      hog.state = stepHogRace(hog.state, 0.5, { watts: 300, kmh: null }, 250)
      clock.s = Math.floor(i / 2)
      rideStore.setState({ snapshot: null })
    }
    const x = t.stop()!
    expect(x.hog).toMatchObject({ seconds: 30, waited: false })
    expect(x.hog!.gapM).toBe(hog.state.gapM)
  })

  it('loses only the extras, never the ride, when watching for them goes wrong', () => {
    const course = testCourse()
    const clock = { s: 0 }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const t = trackRideExtras({
      journey: journeyOf(course),
      movingS: () => {
        if (clock.s > 3) throw new Error('boom')
        return clock.s
      },
    })
    // the store's other subscribers (the ride screen), here one after the tracker's, still get every change
    const seen: unknown[] = []
    const off = rideStore.subscribe((st) => void seen.push(st.plan))
    expect(() => ride(course, clock, 100)).not.toThrow()
    off()
    expect(seen).toHaveLength(10)
    expect(new Set(seen).size).toBe(10)
    expect(t.stop()).toBeUndefined()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

