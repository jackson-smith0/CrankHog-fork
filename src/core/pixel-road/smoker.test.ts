import { describe, expect, it } from 'vitest'
import { CRANK_DECAY_PER_S, CRANK_FIRES_AT, WOLVES_CALM_MS } from '../mascot/crank'
import { START_SLOT, type BoardInView } from './billboards'
import type { Rect } from './layout'
import { asksForPulledPork, hogBoardAt, onARider, PORK_WAVE, porkWaveAt, RIDER_MARGIN, smokeClick, SMOKER_IDLE, smokeOn, type Smoker } from './smoker'

const board = (n: number, id: BoardInView['id'], x: number): BoardInView => ({ n, id, x: x + 44, rect: { x, y: 93, w: 88, h: 48 } })
const RIDER = board(3, 'day-6', 100)
const JOKE = board(4, 'rather-be', 300)
const ON_RIDER = [140, 120] as const
const MISS = [20, 200] as const

function clicks(s: Smoker, boards: readonly BoardInView[], at: readonly (readonly [number, number])[], t0 = 1000, gapMs = 150, riders: readonly Rect[] = []) {
  let smoker = s
  const fired: boolean[] = []
  at.forEach(([x, y], i) => {
    const r = smokeClick(smoker, boards, x, y, t0 + i * gapMs, riders)
    smoker = r.smoker
    fired.push(r.fired)
  })
  return { smoker, fired }
}

describe('smoking a hog', () => {
  it('needs the first click to land on a hog rider’s board, not a joke board or the road', () => {
    expect(hogBoardAt([RIDER, JOKE], ...ON_RIDER)).toBe(RIDER)
    expect(hogBoardAt([RIDER, JOKE], 340, 120)).toBeNull()
    expect(smokeClick(SMOKER_IDLE, [RIDER, JOKE], ...MISS, 1000).smoker).toBe(SMOKER_IDLE)
    expect(smokeClick(SMOKER_IDLE, [RIDER, JOKE], 340, 120, 1000).smoker).toBe(SMOKER_IDLE)
    const s = smokeClick(SMOKER_IDLE, [RIDER, JOKE], ...ON_RIDER, 1000).smoker
    expect(s.n).toBe(RIDER.n)
    expect(smokeOn(s, RIDER.n, 1000)).toBeCloseTo(1 / CRANK_FIRES_AT)
    expect(smokeOn(s, JOKE.n, 1000)).toBe(0)
  })

  it('fills the board after a run of quick clicks, and after the first, anywhere on the road counts', () => {
    const run = clicks(SMOKER_IDLE, [RIDER, JOKE], [ON_RIDER, ...Array.from({ length: 15 }, () => MISS)])
    const at = run.fired.indexOf(true) + 1
    // like cranking Sir Loin: never before the eighth, and a quick run gets there
    expect(at).toBeGreaterThanOrEqual(CRANK_FIRES_AT)
    expect(at).toBeLessThanOrEqual(12)
  })

  it('clears when the clicking stops, and a stray click then does nothing', () => {
    const { smoker } = clicks(SMOKER_IDLE, [RIDER], [ON_RIDER, ON_RIDER, ON_RIDER])
    const clear = 1300 + (3 / CRANK_DECAY_PER_S) * 1000 + 1
    expect(smokeOn(smoker, RIDER.n, clear)).toBe(0)
    expect(smokeClick(smoker, [RIDER], ...MISS, clear).fired).toBe(false)
    expect(smokeClick(smoker, [RIDER], ...MISS, clear).smoker).toBe(smoker)
  })

  it('starts over on another board, and stops counting misses once its board has gone by', () => {
    const other = board(9, 'hog-wild', 300)
    const { smoker } = clicks(SMOKER_IDLE, [RIDER, other], [ON_RIDER, ON_RIDER, ON_RIDER])
    const moved = smokeClick(smoker, [RIDER, other], 340, 120, 1500).smoker
    expect(moved.n).toBe(other.n)
    expect(smokeOn(moved, other.n, 1500)).toBeCloseTo(1 / CRANK_FIRES_AT)
    // its board has scrolled off: a miss is just a miss
    expect(smokeClick(smoker, [other], ...MISS, 1500).smoker).toBe(smoker)
  })

  it('smokes the start board like any other', () => {
    const start = board(START_SLOT, 'born-to-crank', 100)
    const { smoker } = clicks(SMOKER_IDLE, [start], [ON_RIDER, MISS, MISS])
    expect(smoker.n).toBe(START_SLOT)
    expect(smokeOn(smoker, START_SLOT, 1300)).toBeGreaterThan(0.25)
    expect(smokeOn(SMOKER_IDLE, START_SLOT, 1300)).toBe(0)
  })

  it('never smokes the board behind a rider: a click on Sir Loin is a click on him', () => {
    // Sir Loin, in the far lane, standing in front of the bottom of the board
    const hog: Rect = { x: 120, y: 130, w: 30, h: 44 }
    const ON_HOG = [135, 138] as const
    expect(hogBoardAt([RIDER], ...ON_HOG)).toBe(RIDER)
    expect(smokeClick(SMOKER_IDLE, [RIDER], ...ON_HOG, 1000, [hog])).toEqual({ smoker: SMOKER_IDLE, fired: false })
    // nor just round his outline
    expect(onARider([hog], hog.x - RIDER_MARGIN, hog.y)).toBe(true)
    expect(onARider([hog], hog.x + hog.w + RIDER_MARGIN - 1, hog.y - RIDER_MARGIN)).toBe(true)
    expect(onARider([hog], hog.x - RIDER_MARGIN - 1, hog.y)).toBe(false)
    // a board already smoking doesn't fill from clicks on him either, however many
    const run = clicks(SMOKER_IDLE, [RIDER], [ON_RIDER, ...Array.from({ length: 20 }, () => ON_HOG)], 1000, 150, [hog])
    expect(run.fired).not.toContain(true)
    expect(smokeOn(run.smoker, RIDER.n, 1000)).toBeCloseTo(1 / CRANK_FIRES_AT)
    // the board round him still smokes
    expect(smokeClick(SMOKER_IDLE, [RIDER], ...ON_RIDER, 1000, [hog]).smoker.n).toBe(RIDER.n)
  })

  it('answers its own question in the chat, only asked as one', () => {
    for (const q of ['pulled pork?', 'Pulled pork?', 'PULLED PORK??', ' pulled  pork ? ', 'pulledpork?']) expect(asksForPulledPork(q, 'chat'), q).toBe(true)
    // "what did you eat?" "pulled pork": an answer, for the coach
    for (const q of ['pulled pork', 'Pulled Pork', 'pork?', 'pulled?', 'pulled pork recipe?', 'is pulled pork ok before a ride?', '?', '']) expect(asksForPulledPork(q, 'chat'), q).toBe(false)
  })

  it('answers a search for it, with or without the question mark, and nothing else', () => {
    for (const q of ['pulled pork?', 'Pulled pork', 'PULLED PORK??', ' pulled  pork ? ', 'pulledpork']) expect(asksForPulledPork(q, 'search'), q).toBe(true)
    for (const q of ['pork', 'pulled', 'pulled pork recipe', 'is pulled pork ok before a ride?', '']) expect(asksForPulledPork(q, 'search'), q).toBe(false)
  })

  it('washes in with the picture coming up before the app has gone, and settles after the clicking that set it off', () => {
    expect(PORK_WAVE.pictureAtMs).toBeLessThan(PORK_WAVE.waveMs)
    expect(PORK_WAVE.fadeMs).toBeLessThan(PORK_WAVE.settleMs)
    expect(PORK_WAVE.pictureAtMs + PORK_WAVE.settleMs).toBeGreaterThan(WOLVES_CALM_MS)
  })

  it('starts with the app still, churns it to its wildest, and leaves the picture flat, still and true', () => {
    const start = porkWaveAt(0)
    expect(start.app).toEqual({ ripple: 0, hue: 0, tilt: 0, zoom: 1 })
    expect(start.done).toBe(false)
    const peak = porkWaveAt(PORK_WAVE.waveMs)
    expect(peak.app.ripple).toBe(PORK_WAVE.rippleMaxPx)
    expect(peak.app.hue).toBe(PORK_WAVE.hueMaxDeg)
    // the picture comes up as wild as the app goes
    expect(porkWaveAt(PORK_WAVE.pictureAtMs).picture.ripple).toBe(PORK_WAVE.rippleMaxPx)
    const end = porkWaveAt(PORK_WAVE.pictureAtMs + PORK_WAVE.settleMs)
    expect(end.picture.ripple).toBeCloseTo(0)
    expect(end.picture.hue).toBeCloseTo(0)
    expect(Math.abs(end.picture.tilt)).toBeCloseTo(0)
    expect(end.picture.zoom).toBeCloseTo(1)
    expect(end.done).toBe(true)
    for (let t = 0; t <= 3000; t += 7) {
      const f = porkWaveAt(t)
      for (const v of f.swell) expect(v).toBeGreaterThan(0)
      for (const l of [f.app, f.picture]) {
        expect(l.ripple).toBeGreaterThanOrEqual(0)
        expect(l.ripple).toBeLessThanOrEqual(PORK_WAVE.rippleMaxPx)
        expect(Math.abs(l.tilt)).toBeLessThanOrEqual(2 * PORK_WAVE.tiltMaxDeg)
        // zoomed in enough that a lean never shows a corner of what's behind
        expect(l.zoom).toBeGreaterThanOrEqual(1)
      }
    }
  })
})
