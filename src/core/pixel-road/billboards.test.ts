import { describe, expect, it } from 'vitest'
import { ANIMATED, BOARD_H, BOARD_W, boardPicture, CAPTIONS, SMOKE_FRAMES, type BoardId } from './billboard-art'
import { BOARD_REACH, BOARD_TOP, boardCentreM, boardFor, boardsInView, HIDDEN, LIMELIGHT, onTheClock, SLOT_M, START_BOARD, START_SLOT, type BillboardContext } from './billboards'
import { BIOME_IDS, biomeAt, createWorld } from './biomes'
import { alpha } from './color'
import { hasGlyph, textWidth } from './font'
import { renderFrame, type SceneInput } from './frame'
import { ART_H, pixelLayout } from './layout'
import { Raster } from './raster'
import { PX_PER_M, ROAD_HEIGHT_MAX, type RoadShape } from './road'
import { smokeClick, SMOKER_IDLE } from './smoker'
import { SpriteCache } from './sprites'
import { CLEAR } from './weather'

const ALL: BillboardContext = { set: 'all', onTheClock: false }
const SLOTS = 4000

/** Sir Loin's own pink, as the palette test reads it: no board may use it. */
function hogPink(c: number): boolean {
  const [r, g, b] = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255].map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  const h = max === min ? 0 : max === r ? (60 * ((g - b) / (max - min)) + 360) % 360 : max === g ? 60 * ((b - r) / (max - min)) + 120 : 60 * ((r - g) / (max - min)) + 240
  return s >= 0.3 && l >= 0.6 && (h >= 325 || h <= 5)
}

function tally(seed: number, biome: (typeof BIOME_IDS)[number], night: boolean, ctx: BillboardContext): Map<BoardId | null, number> {
  const out = new Map<BoardId | null, number>()
  for (let n = 0; n < SLOTS; n++) {
    const id = boardFor(seed, n, biome, night, ctx)
    out.set(id, (out.get(id) ?? 0) + 1)
  }
  return out
}

describe('where the billboards stand', () => {
  it('puts one in a little under half the stretches, the same ones every time', () => {
    const t = tally(7, 'meadow', false, ALL)
    const boards = SLOTS - (t.get(null) ?? 0)
    expect(boards / SLOTS).toBeGreaterThan(0.38)
    expect(boards / SLOTS).toBeLessThan(0.52)
    for (let n = 0; n < 200; n++) expect(boardFor(7, n, 'meadow', false, ALL)).toBe(boardFor(7, n, 'meadow', false, ALL))
    for (let n = 0; n < 200; n++) {
      const m = boardCentreM(7, n)
      expect(m).toBeGreaterThanOrEqual(n * SLOT_M)
      expect(m).toBeLessThan((n + 1) * SLOT_M)
    }
  })

  it('keeps the hog riders in the limelight, taking turns', () => {
    const t = tally(11, 'meadow', false, ALL)
    const boards = SLOTS - (t.get(null) ?? 0)
    const riders = LIMELIGHT.reduce((n, id) => n + (t.get(id) ?? 0), 0)
    expect(riders / boards).toBeGreaterThan(0.9)
    for (const id of LIMELIGHT) expect(t.get(id) ?? 0).toBeGreaterThan(boards * 0.15)
    for (let n = 1; n < SLOTS; n++) {
      const a = boardFor(11, n - 1, 'meadow', false, ALL)
      const b = boardFor(11, n, 'meadow', false, ALL)
      if (a && b && LIMELIGHT.includes(a)) expect(b).not.toBe(a)
    }
  })

  it('hides each joke board where it belongs, and only there', () => {
    for (const biome of BIOME_IDS)
      for (const night of [false, true])
        for (const clock of [false, true]) {
          const t = tally(23, biome, night, { set: 'all', onTheClock: clock })
          expect((t.get('come-and-crank-it') ?? 0) > 0).toBe(biome === 'canyon')
          if (!night) expect(t.get('rather-be') ?? 0).toBe(0)
          if (!clock) expect(t.get('company-truck') ?? 0).toBe(0)
        }
    expect(tally(23, 'meadow', true, ALL).get('rather-be') ?? 0).toBeGreaterThan(0)
    expect(tally(23, 'meadow', false, { set: 'all', onTheClock: true }).get('company-truck') ?? 0).toBeGreaterThan(0)
    // the rarest: about one board in thirty, anywhere
    const t = tally(23, 'meadow', false, ALL)
    const share = (t.get('dont-mind-me') ?? 0) / (SLOTS - (t.get(null) ?? 0))
    expect(share).toBeGreaterThan(0.01)
    expect(share).toBeLessThan(0.06)
  })

  it('leaves every joke board off the tame set, at any time and place', () => {
    for (const biome of BIOME_IDS)
      for (const night of [false, true]) {
        const t = tally(5, biome, night, { set: 'tame', onTheClock: true })
        for (const id of HIDDEN) expect(t.get(id) ?? 0).toBe(0)
      }
  })

  it('knows when the rider is on the clock', () => {
    expect(onTheClock(1, 9)).toBe(true)
    expect(onTheClock(5, 16)).toBe(true)
    expect(onTheClock(3, 8)).toBe(false)
    expect(onTheClock(3, 17)).toBe(false)
    expect(onTheClock(0, 11)).toBe(false)
    expect(onTheClock(6, 11)).toBe(false)
  })
})

describe('the road before recording', () => {
  const BEFORE: BillboardContext = { ...ALL, start: true }

  it('starts with a hog rider whole on screen, at every width, and only when asked', () => {
    for (const seed of [1, 2026, 4242, 99991]) {
      const world = createWorld(seed)
      for (const cssW of [240, 400, 560, 900, 1400, 2400]) {
        const l = pixelLayout(cssW, 2)
        const start = boardsInView(world, l.artW, l.riderX, 0, 0, BEFORE).find((b) => b.n === START_SLOT)
        expect(start?.id).toBe(START_BOARD)
        if (!start) continue
        expect(start.rect.x - 3).toBeGreaterThanOrEqual(0)
        expect(start.rect.x + start.rect.w + 3).toBeLessThanOrEqual(l.artW)
        expect(boardsInView(world, l.artW, l.riderX, 0, 0, ALL).some((b) => b.n === START_SLOT)).toBe(false)
      }
    }
  })

  it('keeps a hog rider on screen much of the time as the road scrolls, never a joke board, never two on top of each other', () => {
    const world = createWorld(77)
    for (const cssW of [240, 560, 1400]) {
      const l = pixelLayout(cssW, 2)
      let shown = 0
      const seen = new Set<number>()
      const steps = 2000
      for (let i = 0; i < steps; i++) {
        const boards = boardsInView(world, l.artW, l.riderX, i * 0.5, 0, BEFORE)
        for (const b of boards) {
          expect(LIMELIGHT).toContain(b.id)
          expect(b.n).toBeLessThanOrEqual(START_SLOT)
          seen.add(b.n)
        }
        for (let a = 1; a < boards.length; a++) expect(Math.abs((boards[a]?.x ?? 0) - (boards[a - 1]?.x ?? 0))).toBeGreaterThan(2 * BOARD_REACH)
        // most of a board on screen is plenty to click
        if (boards.some((b) => Math.min(b.rect.x + b.rect.w, l.artW) - Math.max(b.rect.x, 0) >= b.rect.w / 2)) shown++
      }
      expect(shown / steps, `${cssW} css px`).toBeGreaterThan(0.45)
      expect(seen.size).toBeGreaterThan(5)
    }
  })
})

describe('the boards', () => {
  const pictures = [...LIMELIGHT, ...HIDDEN].flatMap((id) => Array.from({ length: ANIMATED.has(id) ? SMOKE_FRAMES : 1 }, (_, f) => ({ id, p: boardPicture(id, f) })))

  it('are all the same size and opaque', () => {
    for (const { p } of pictures) {
      expect(p.w).toBe(BOARD_W)
      expect(p.h).toBe(BOARD_H)
      for (const c of p.px) expect(alpha(c)).toBe(255)
    }
  })

  it('never use Sir Loin’s pink: the boars are wild, so brown and black', () => {
    for (const { id, p } of pictures) for (const c of p.px) expect(hogPink(c), id).toBe(false)
  })

  it('have every letter they need, and every caption fits', () => {
    for (const s of CAPTIONS) {
      for (const ch of s) expect(hasGlyph(ch), `${ch} in ${s}`).toBe(true)
      expect(textWidth(s), s).toBeLessThanOrEqual(BOARD_W)
    }
  })

  it('smoke from the pipes, and stand still in one frame when the scene does', () => {
    expect(boardPicture('born-to-crank', 0).px).not.toEqual(boardPicture('born-to-crank', 1).px)
    expect(boardPicture('born-to-crank', 1)).toBe(boardPicture('born-to-crank', 1 + SMOKE_FRAMES))
    expect(boardPicture('rather-be', 0)).toBe(boardPicture('rather-be', 3))
  })
})

describe('a billboard in the frame', () => {
  const world = createWorld(4242)
  const seed = world.seed % 100000
  const artW = 512
  const riderX = 164
  // the first stretch with a board, and a camera that has it in the middle of the screen
  const n = Array.from({ length: 50 }, (_, i) => i).find((i) => boardFor(seed, i, 'meadow', false, ALL) !== null) ?? 0
  const cameraM = (boardCentreM(seed, n) * PX_PER_M * 0.55 - artW / 2) / (PX_PER_M * 0.55) + riderX / PX_PER_M
  const scene = (over: Partial<SceneInput> = {}): SceneInput => ({
    world,
    artW,
    riderX,
    cameraM,
    animS: 5,
    weather: CLEAR,
    night: 0,
    cast: [{ kind: 'rider', x: riderX, crankRad: 0.3, wheelM: cameraM, standing: false }],
    boards: null,
    ...over,
  })
  const draw = (s: SceneInput) => {
    const r = new Raster(s.artW, ART_H)
    renderFrame(r, s, { sprites: new SpriteCache(), sky: new Map() })
    return r
  }
  /** The camera that puts stretch `i`'s board in the middle of the screen. */
  const centred = (i: number) => (boardCentreM(seed, i) * PX_PER_M * 0.55 - artW / 2) / (PX_PER_M * 0.55) + riderX / PX_PER_M

  it('stands only when asked for, and draws nothing else differently', () => {
    expect(biomeAt(world, boardCentreM(seed, n)).a).toBeDefined()
    const without = draw(scene()).px
    expect(draw(scene({ billboards: null })).px).toEqual(without)
    const withBoard = draw(scene({ billboards: ALL })).px
    expect(withBoard).not.toEqual(without)
    // every pixel it changed is within its reach of the middle and below its top
    for (let i = 0; i < without.length; i++) {
      if (withBoard[i] === without[i]) continue
      const x = i % artW
      const y = Math.floor(i / artW)
      expect(Math.abs(x - artW / 2)).toBeLessThanOrEqual(BOARD_REACH + 1)
      expect(y).toBeGreaterThanOrEqual(BOARD_TOP)
    }
  })

  it('keeps out of the metric boxes at every size', () => {
    let deepest = 0
    for (const dpr of [1, 1.25, 1.5, 2, 2.5, 3])
      for (let cssW = 240; cssW <= 2400; cssW += 4) {
        const l = pixelLayout(cssW, dpr)
        deepest = Math.max(deepest, l.hud.y + l.hud.h)
      }
    expect(BOARD_TOP).toBeGreaterThan(deepest)
  })

  it('tells a click exactly where the board it drew is', () => {
    const [b] = boardsInView(world, artW, riderX, cameraM, 0, ALL)
    expect(b?.n).toBe(n)
    if (!b) return
    const without = draw(scene()).px
    const withBoard = draw(scene({ billboards: ALL })).px
    // the frame goes round the picture: every pixel just inside it is the board's, the trim just outside it too
    for (let x = b.rect.x; x < b.rect.x + b.rect.w; x++) {
      for (const y of [b.rect.y, b.rect.y + b.rect.h - 1]) expect(withBoard[y * artW + x]).toBe(boardPicture(b.id, 0).px[(y - b.rect.y) * BOARD_W + (x - b.rect.x)])
      expect(withBoard[(b.rect.y - 1) * artW + x]).not.toBe(without[(b.rect.y - 1) * artW + x])
    }
  })

  it('smokes the board being smoked, more the more it is, and no other', () => {
    const top = boardsInView(world, artW, riderX, cameraM, 0, ALL)[0]?.rect.y ?? 0
    const base = draw(scene({ billboards: ALL })).px
    const changed = (a: Uint32Array, above = Infinity) => a.reduce((k, p, i) => k + (p !== base[i] && Math.floor(i / artW) < above ? 1 : 0), 0)
    expect(changed(draw(scene({ billboards: ALL, smoke: { n: n + 1000, amount: 1 } })).px)).toBe(0)
    expect(changed(draw(scene({ billboards: ALL, smoke: { n, amount: 0 } })).px)).toBe(0)
    expect(changed(draw(scene({ billboards: ALL, smoke: { n, amount: 0.125 } })).px)).toBeGreaterThan(0)
    // a full board pours a column of smoke up over the trees
    const little = changed(draw(scene({ billboards: ALL, smoke: { n, amount: 0.125 } })).px, top)
    const full = changed(draw(scene({ billboards: ALL, smoke: { n, amount: 1 } })).px, top)
    expect(full).toBeGreaterThan(little * 2 + 50)
  })

  it('tells a click which riders stand in front of it, so a click on Sir Loin never smokes the board behind him', () => {
    // the road at its highest, so Sir Loin stands well up over the bottom of the board
    const high: RoadShape = { height: () => ROAD_HEIGHT_MAX, bridge: () => 0, poseGradePct: () => 0 }
    const hog = { kind: 'hog' as const, x: artW / 2 - 10, crankRad: 1, wheelM: cameraM, standing: false }
    const base = scene({ billboards: ALL, road: high })
    const out = new Raster(artW, ART_H)
    const shown = renderFrame(out, { ...base, cast: [...base.cast, hog] }, { sprites: new SpriteCache(), sky: new Map() })
    expect(shown.boards).toEqual(boardsInView(world, artW, riderX, cameraM, 0, ALL))
    expect(shown.cast).toHaveLength(2)
    const [b] = shown.boards
    expect(LIMELIGHT).toContain(b?.id)
    if (!b) return
    const without = draw(base).px
    let onHim = 0
    let offHim = 0
    for (let y = b.rect.y; y < b.rect.y + b.rect.h; y++)
      for (let x = b.rect.x; x < b.rect.x + b.rect.w; x++) {
        const click = smokeClick(SMOKER_IDLE, shown.boards, x, y, 1000, shown.cast)
        if (out.px[y * artW + x] !== without[y * artW + x]) {
          // a pixel of his over the board
          onHim++
          expect(click.smoker, `${x},${y}`).toBe(SMOKER_IDLE)
        } else if (click.smoker.n === b.n) offHim++
      }
    expect(onHim).toBeGreaterThan(100)
    expect(offHim).toBeGreaterThan(b.rect.w * b.rect.h * 0.6)
  })

  it('keeps a board as it was while it is on screen, so dusk or the clock never changes one in front of you', () => {
    const biome = (i: number) => {
      const m = biomeAt(world, boardCentreM(seed, i))
      return m.t < 0.5 ? m.a : m.b
    }
    // a stretch with a hog rider by day and the after-dark board by night
    const k = Array.from({ length: 2000 }, (_, i) => i).find((i) => LIMELIGHT.some((id) => id === boardFor(seed, i, biome(i), false, ALL)) && boardFor(seed, i, biome(i), true, ALL) === 'rather-be')
    expect(k).toBeDefined()
    if (k === undefined) return
    const at = (night: number, ctx: BillboardContext) => boardsInView(world, artW, riderX, centred(k), night, ctx).find((b) => b.n === k)?.id
    const day = at(0, ALL)
    expect(day).toBeDefined()
    expect(at(1, ALL)).toBe('rather-be')
    const keep = new Map([[k, day!]])
    expect(at(1, { ...ALL, keep })).toBe(day)
    // what a frame draws is what it keeps
    const shown = renderFrame(new Raster(artW, ART_H), { ...scene({ cameraM: centred(k), night: 1 }), billboards: { ...ALL, keep } }, { sprites: new SpriteCache(), sky: new Map() })
    expect(shown.boards.find((b) => b.n === k)?.id).toBe(day)
    // and a joke board is never kept in the tame set
    expect(at(1, { set: 'tame', onTheClock: false, keep: new Map([[k, 'rather-be']]) })).not.toBe('rather-be')
  })

  it('is lit after dark and draws the same pixels for the same input', () => {
    const night = scene({ billboards: ALL, night: 1 })
    expect(draw(night).px).toEqual(draw(night).px)
    expect(draw(night).px).not.toEqual(draw(scene({ night: 1 })).px)
  })
})
