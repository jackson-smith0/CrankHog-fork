import { describe, expect, it } from 'vitest'
import { blackAt, overlayAt, withName } from './overlay'

const quiet = { noise: 0, spotted: false, closeCallAtS: null, spottedAtS: null, scene: 'climb' as const }

describe('blackAt', () => {
  it('fades out to each scene change, holds black a second, then fades back in', () => {
    expect(blackAt(30)).toBe(0)
    expect(blackAt(58.5)).toBe(0)
    expect(blackAt(59.25)).toBeCloseTo(0.5)
    expect(blackAt(60.5)).toBe(1)
    expect(blackAt(61.75)).toBeCloseTo(0.5)
    expect(blackAt(62.6)).toBe(0)
    expect(blackAt(100.2)).toBe(1)
    expect(blackAt(196.5)).toBe(1)
  })
})

describe('overlayAt', () => {
  it('opens on the title card with the first objective', () => {
    const o = overlayAt(1, quiet)
    expect(o.card?.lines[0]).toBe('OPERATION HOARFROST')
    expect(o.objective).toBe('Objective: reach the summit.')
  })

  it('puts the next scene’s card on the black', () => {
    expect(overlayAt(60.5, { ...quiet, scene: 'stealth' }).card?.lines).toEqual(['2210 hrs · Boar fuel depot'])
    expect(overlayAt(100.5, { ...quiet, scene: 'escape' }).card?.lines).toEqual(['Objective: lose them.'])
  })

  it('counts down 3, 2, 1 to each gust and sprint', () => {
    expect(overlayAt(13.5, quiet).countdown).toEqual({ label: 'GUST INBOUND · hold it', n: 3 })
    expect(overlayAt(15.5, quiet).countdown?.n).toBe(1)
    expect(overlayAt(16, quiet).countdown).toBeNull()
    expect(overlayAt(110, { ...quiet, scene: 'escape' }).countdown).toEqual({ label: 'SPRINT', n: 2 })
  })

  it('shows the noise meter in the depot until the rider is spotted, and the loud words for a few seconds', () => {
    expect(overlayAt(70, { ...quiet, scene: 'stealth', noise: 30 }).noise).toBe(30)
    expect(overlayAt(70, { ...quiet, scene: 'stealth', noise: 55, closeCallAtS: 69 }).alert).toBe('FREEZE.')
    const spotted = { ...quiet, scene: 'stealth' as const, noise: 100, spotted: true, closeCallAtS: 66, spottedAtS: 69 }
    expect(overlayAt(70, spotted).alert).toBe('YOU’VE BEEN SPOTTED.')
    expect(overlayAt(70, spotted).noise).toBeNull()
    expect(overlayAt(75, spotted).alert).toBeNull()
  })

  it('names the rider on the medal card and brings up the reward over a dimmed last frame', () => {
    expect(overlayAt(199, { ...quiet, scene: 'medal' }, 'Jackson').card?.lines).toEqual(['The Hog Medal of Honor', 'awarded to Jackson'])
    const r = overlayAt(210, { ...quiet, scene: 'reward' })
    expect(r.reward).toBe(true)
    expect(r.dim).toBeCloseTo(0.7)
  })
})

describe('withName', () => {
  it('falls back to the call sign', () => {
    expect(withName('awarded to {rider}', '  ')).toBe('awarded to Trotter')
  })
})
