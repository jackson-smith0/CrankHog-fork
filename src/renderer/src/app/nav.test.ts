import { describe, expect, it } from 'vitest'
import { badgeText } from './nav'

describe('a nav count', () => {
  it('shows up to 9, then 9+', () => {
    expect(badgeText(1)).toBe('1')
    expect(badgeText(9)).toBe('9')
    expect(badgeText(10)).toBe('9+')
    expect(badgeText(32)).toBe('9+')
  })
})
