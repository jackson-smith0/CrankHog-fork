import { describe, expect, it } from 'vitest'
import { progressLabel, unlockLabel } from './unlock-label'
import { CATALOG } from './catalog'

describe('unlockLabel', () => {
  it('says how to earn each kind of item', () => {
    expect(unlockLabel({ kind: 'free' }, 'metric')).toBe('Free')
    expect(unlockLabel({ kind: 'rides', count: 1 }, 'metric')).toBe('Finish your first ride')
    expect(unlockLabel({ kind: 'rides', count: 10 }, 'metric')).toBe('Finish 10 rides')
    expect(unlockLabel({ kind: 'hours', hours: 100 }, 'metric')).toBe('Ride 100 h in total')
    expect(unlockLabel({ kind: 'distance', km: 1000 }, 'metric')).toBe('Ride 1,000 km in total')
    expect(unlockLabel({ kind: 'distance', km: 1000 }, 'imperial')).toBe('Ride 621 mi in total')
    expect(unlockLabel({ kind: 'month-goal', goal: 'climb' }, 'metric')).toBe('Climb 8,849 m in a month')
    expect(unlockLabel({ kind: 'month-goal', goal: 'distance' }, 'imperial')).toBe('Ride 311 mi in a month')
    expect(unlockLabel({ kind: 'secret', id: 'spqr' }, 'metric')).toBe('Hidden')
  })

  it('has a label for every rule in the catalogue', () => {
    for (const i of CATALOG) expect(unlockLabel(i.unlock, 'metric'), i.id).toMatch(/^[A-Z]/)
  })
})

describe('progressLabel', () => {
  it('says how far along a locked item is, in the rider’s units', () => {
    expect(progressLabel({ kind: 'rides', count: 10 }, { value: 4, target: 10 }, 'metric')).toBe('4 of 10 rides')
    expect(progressLabel({ kind: 'hours', hours: 100 }, { value: 36.4, target: 100 }, 'metric')).toBe('36 of 100 h')
    expect(progressLabel({ kind: 'distance', km: 1000 }, { value: 420, target: 1000 }, 'metric')).toBe('420 of 1,000 km')
    expect(progressLabel({ kind: 'distance', km: 1000 }, { value: 420, target: 1000 }, 'imperial')).toBe('261 of 621 mi')
    expect(progressLabel({ kind: 'month-goal', goal: 'climb' }, { value: 1200, target: 8849 }, 'metric')).toBe('Best month 1,200 of 8,849 m')
    expect(progressLabel({ kind: 'solo', id: 'streak-7' }, { value: 3, target: 7 }, 'metric')).toBe('Best 3 of 7 days')
    expect(progressLabel({ kind: 'solo', id: 'climb-2000' }, { value: 900, target: 2000 }, 'imperial')).toBe('Best 2,953 of 6,562 ft')
  })
})
