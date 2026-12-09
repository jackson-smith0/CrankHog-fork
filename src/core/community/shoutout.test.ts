import { describe, expect, it } from 'vitest'
import { bestSet, cleanShoutOut, type ShoutRide } from './shoutout'

const DAY = 86_400_000
const ride = (id: string, at: number, w5: number, w1200: number, extra: Partial<ShoutRide> = {}): ShoutRide => ({
  id,
  startedAt: at,
  simulated: false,
  mmp: [
    { durationS: 5, watts: w5 },
    { durationS: 1200, watts: w1200 },
  ],
  ...extra,
})

describe('bestSet', () => {
  const earlier = Array.from({ length: 6 }, (_, i) => ride(`e${i}`, i * DAY, 900, 250))

  it('finds the longest power best first, against the last year', () => {
    expect(bestSet(ride('n', 10 * DAY, 950, 260), earlier)).toEqual({ for: 'curve:1200', fact: expect.stringContaining('20-minute power best of 260 W') })
    expect(bestSet(ride('n', 10 * DAY, 950, 240), earlier)?.for).toBe('curve:5')
    expect(bestSet(ride('n', 10 * DAY, 900, 250), earlier)).toBeNull()
  })

  it('needs five earlier rides, and never counts a simulated ride', () => {
    expect(bestSet(ride('n', 10 * DAY, 999, 999), earlier.slice(0, 4))).toBeNull()
    expect(bestSet(ride('n', 10 * DAY, 999, 999, { simulated: true }), earlier)).toBeNull()
  })

  it('puts a new FTP from a test first', () => {
    expect(bestSet(ride('n', 10 * DAY, 0, 0, { ftpTest: { ftpW: 281.4, valid: true, applied: true } }), [])).toEqual({ for: 'ftp', fact: 'a new FTP of 281 W from a test' })
  })
})

describe('cleanShoutOut', () => {
  it('keeps one tidy line', () => {
    expect(cleanShoutOut('"Twenty minutes at 260. About time."\nSecond line')).toBe('Twenty minutes at 260. About time.')
    expect(cleanShoutOut('   ')).toBeNull()
    expect(cleanShoutOut('x'.repeat(300))).toBeNull()
  })
})
