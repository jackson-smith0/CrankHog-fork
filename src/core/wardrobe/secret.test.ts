import { describe, expect, it } from 'vitest'
import { inscribes, keyMatcher, ROMAN_SECRET } from './secret'

describe('the secret', () => {
  it('answers to SPQR typed in a row, in either case', () => {
    const m = keyMatcher()
    expect(['s', 'p', 'q'].map((k) => m(k))).toEqual([false, false, false])
    expect(m('r')).toBe(true)
    const n = keyMatcher()
    expect(['x', 'S', 'P', 'Q', 'R'].map((k) => n(k)).at(-1)).toBe(true)
  })

  it('forgets a word broken by another key, and ignores keys that are not letters', () => {
    const m = keyMatcher()
    for (const k of ['s', 'p', 'x', 'q']) m(k)
    expect(m('r')).toBe(false)
    const n = keyMatcher()
    for (const k of ['s', 'Shift', 'p', 'q']) n(k)
    expect(n('r')).toBe(true)
  })

  it('reads an inscription, whatever the spaces, dots or case', () => {
    expect(inscribes('SPQR')).toBe(true)
    expect(inscribes(' s.p.q.r ')).toBe(true)
    expect(inscribes('spq')).toBe(false)
    expect(ROMAN_SECRET).toBe('spqr')
  })
})
