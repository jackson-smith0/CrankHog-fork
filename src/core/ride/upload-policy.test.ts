import { describe, expect, it } from 'vitest'
import { MIN_UPLOAD_S, STRAVA_BACKFILL_DAYS, stravaBackfill, stravaSendState, uploadSkipReason, uploadSkipText, type BackfillCandidate } from './upload-policy'

const ride = { simulated: false, movingS: 3600, hasFit: true, autoOn: true, connected: true }

describe('Strava auto-upload policy', () => {
  it('uploads a real ride when auto-upload is on and Strava is connected', () => {
    expect(uploadSkipReason(ride)).toBeNull()
    expect(uploadSkipText(null)).toBeNull()
  })

  it('says why a ride stayed home, most basic reason first', () => {
    expect(uploadSkipReason({ ...ride, simulated: true, movingS: 5 })).toBe('simulated')
    expect(uploadSkipReason({ ...ride, hasFit: false })).toBe('no-file')
    expect(uploadSkipReason({ ...ride, movingS: 12, autoOn: false })).toBe('short')
    expect(uploadSkipReason({ ...ride, autoOn: false, connected: false })).toBe('off')
    expect(uploadSkipReason({ ...ride, connected: false })).toBe('not-connected')
  })

  it('counts a full minute as long enough', () => {
    expect(uploadSkipReason({ ...ride, movingS: MIN_UPLOAD_S - 1 })).toBe('short')
    expect(uploadSkipReason({ ...ride, movingS: MIN_UPLOAD_S })).toBeNull()
  })

  it('leaves simulated rides to their own label', () => {
    expect(uploadSkipText('simulated')).toBeNull()
    expect(uploadSkipText('short')).toMatch(/under a minute/i)
  })
})

describe('sending a ride to Strava from History', () => {
  const past = { simulated: false, imported: false, hasFit: true, connected: true, upload: null }

  it('offers a send for a ride saved before Strava was connected', () => {
    expect(stravaSendState(past)).toEqual({ kind: 'send' })
  })

  it("offers nothing for a ride CrankHog didn't record, connected or not", () => {
    expect(stravaSendState({ ...past, simulated: true })).toEqual({ kind: 'none' })
    expect(stravaSendState({ ...past, imported: true })).toEqual({ kind: 'none' })
    expect(stravaSendState({ ...past, imported: true, connected: false })).toEqual({ kind: 'none' })
  })

  it('keeps the strava.com upload page without a connection or a FIT file', () => {
    expect(stravaSendState({ ...past, connected: false })).toEqual({ kind: 'manual' })
    expect(stravaSendState({ ...past, hasFit: false })).toEqual({ kind: 'manual' })
  })

  it('waits for the connection before offering either button', () => {
    expect(stravaSendState({ ...past, connected: null })).toEqual({ kind: 'none' })
    expect(stravaSendState({ ...past, connected: null, upload: { status: 'done', attempts: 1, activityId: '5' } })).toEqual({ kind: 'done', activityId: '5' })
  })

  it('shows where the upload stands once the queue has it', () => {
    expect(stravaSendState({ ...past, upload: { status: 'queued', attempts: 0 } })).toEqual({ kind: 'queued', retrying: false })
    expect(stravaSendState({ ...past, upload: { status: 'queued', attempts: 2, lastError: 'timeout' } })).toEqual({ kind: 'queued', retrying: true })
    expect(stravaSendState({ ...past, upload: { status: 'uploading', attempts: 1 } })).toEqual({ kind: 'uploading' })
  })

  it('never offers a second send once it is on Strava, even after disconnecting', () => {
    const done = { status: 'done' as const, attempts: 1, activityId: '123456789' }
    expect(stravaSendState({ ...past, upload: done })).toEqual({ kind: 'done', activityId: '123456789' })
    expect(stravaSendState({ ...past, connected: false, upload: done })).toEqual({ kind: 'done', activityId: '123456789' })
  })

  it('says why a send failed and lets the rider try again', () => {
    expect(stravaSendState({ ...past, upload: { status: 'error', attempts: 8, lastError: 'Strava rejected the upload: bad file' } })).toEqual({
      kind: 'error',
      reason: 'Strava rejected the upload: bad file',
    })
    expect(stravaSendState({ ...past, refused: { reason: null } })).toEqual({ kind: 'error', reason: null })
    // a send the queue turned down beats an older failure
    expect(stravaSendState({ ...past, upload: { status: 'error', attempts: 8, lastError: 'old' }, refused: { reason: 'new' } })).toEqual({ kind: 'error', reason: 'new' })
  })

  it('goes back to the manual upload when a failed send has lost its connection', () => {
    expect(stravaSendState({ ...past, connected: false, upload: { status: 'error', attempts: 8, lastError: 'Not connected' } })).toEqual({ kind: 'manual' })
  })
})

describe('the rides offered right after Strava is connected', () => {
  const now = Date.UTC(2026, 11, 8, 20)
  const day = 86_400_000
  const ride = (id: string, daysAgo: number, extra: Partial<BackfillCandidate> = {}): BackfillCandidate => ({
    id,
    startedAt: now - daysAgo * day,
    simulated: false,
    imported: false,
    hasFit: true,
    movingS: 3600,
    queuedForStrava: false,
    ...extra,
  })

  it('offers the last 30 days of real rides that never went, newest first', () => {
    const rides = [ride('a', 6), ride('b', 1), ride('c', STRAVA_BACKFILL_DAYS - 0.5), ride('old', STRAVA_BACKFILL_DAYS + 0.5)]
    expect(stravaBackfill(rides, new Set(), now)).toEqual(['b', 'a', 'c'])
  })

  it('leaves out what auto-upload would have left out', () => {
    const rides = [
      ride('sim', 1, { simulated: true }),
      ride('garmin', 1, { imported: true }),
      ride('no-file', 1, { hasFit: false }),
      ride('blip', 1, { movingS: MIN_UPLOAD_S - 1 }),
      ride('minute', 1, { movingS: MIN_UPLOAD_S }),
    ]
    expect(stravaBackfill(rides, new Set(), now)).toEqual(['minute'])
  })

  it('never offers a ride already queued for Strava, here or on another device', () => {
    const rides = [ride('elsewhere', 2, { queuedForStrava: true }), ride('here', 3), ride('never', 4)]
    expect(stravaBackfill(rides, new Set(['here']), now)).toEqual(['never'])
  })

  it('ignores a ride dated in the future (a clock that was wrong)', () => {
    expect(stravaBackfill([ride('ahead', -1)], new Set(), now)).toEqual([])
  })
})
