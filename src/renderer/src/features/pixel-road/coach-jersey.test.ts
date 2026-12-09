import { describe, expect, it } from 'vitest'
import { coachJersey } from '@core/pixel-road/sprites'
import { PACKS } from '@core/persona/packs'
import { avatarHue } from '../../coach/avatar'

/** Reads as pink beside Sir Loin: rose, magenta or hot pink, at any lightness that shows. */
function pinkJersey(c: number): boolean {
  const [r, g, b] = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255].map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
  const h = max === min ? 0 : max === r ? (60 * ((g - b) / (max - min)) + 360) % 360 : max === g ? 60 * ((b - r) / (max - min)) + 120 : 60 * ((r - g) / (max - min)) + 240
  return s >= 0.3 && l >= 0.35 && (h >= 290 || h <= 15)
}

describe('coach jerseys on the Pixel Road', () => {
  it('are never pink for any built-in coach, so Sir Loin stays the only pink thing on the road', () => {
    expect(PACKS.length).toBeGreaterThan(5)
    for (const p of PACKS) {
      const { jersey, shade } = coachJersey(avatarHue(p.meta.id))
      expect(pinkJersey(jersey), p.meta.name).toBe(false)
      expect(pinkJersey(shade), p.meta.name).toBe(false)
    }
  })

  it('nor for a custom coach, whatever id they get', () => {
    for (let i = 0; i < 2000; i++) expect(pinkJersey(coachJersey(avatarHue(`custom-${i}`)).jersey)).toBe(false)
  })
})
