import { describe, expect, it } from 'vitest'
import { AppSettingsSchema, DEFAULT_SETTINGS, mergeSettings } from './settings'
import { SETTINGS_SYNC, deviceSettings, joinRiderSettings, lacksSettings, riderSettings } from './settings-sync'

describe('settings sync', () => {
  it('classifies every setting as rider, device or meta', () => {
    expect(Object.keys(SETTINGS_SYNC).sort()).toEqual(Object.keys(AppSettingsSchema.shape).sort())
  })

  it('carries the rider part to another device without its devices, folder or voice', () => {
    const mac = mergeSettings(DEFAULT_SETTINGS, {
      units: 'metric',
      coach: { personaId: 'zen', voiceName: 'Samantha', voiceEngine: 'natural', naturalVoice: 'am_fenrir', notes: 'knees' },
      rememberedDevices: [{ role: 'trainer', chooserId: 'abc', name: 'KICKR', lastConnectedAt: 1 }],
      exportDir: '/Users/ray/Rides',
      cloud: { deviceId: 'mac-1' },
      calendar: { view: 'week' },
    })
    const phone = mergeSettings(DEFAULT_SETTINGS, { coach: { voiceName: 'Daniel' }, cloud: { deviceId: 'phone-1' } })
    const merged = mergeSettings(phone, riderSettings(mac))
    expect(merged.units).toBe('metric')
    expect(merged.coach.personaId).toBe('zen')
    expect(merged.coach.notes).toBe('knees')
    expect(merged.coach.voiceName).toBe('Daniel')
    // the natural voices are downloaded per Mac; the rider's pick of one follows them
    expect(merged.coach.voiceEngine).toBe('mac')
    expect(merged.coach.naturalVoice).toBe('am_fenrir')
    expect(merged.rememberedDevices).toEqual([])
    expect(merged.exportDir).toBeNull()
    expect(merged.cloud.deviceId).toBe('phone-1')
    // month or week suits the screen it was picked on
    expect(merged.calendar.view).toBe('month')
  })

  it('keeps the device part, including the voice, for the cloud copy', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { coach: { voiceName: 'Samantha' }, exportDir: '/x' })
    const d = deviceSettings(s)
    expect(d.exportDir).toBe('/x')
    expect(d['coach.device']).toEqual({ voiceName: 'Samantha', voiceEngine: 'mac' })
    expect(d.units).toBeUndefined()
  })
})

describe('joining an account', () => {
  const fresh = riderSettings(DEFAULT_SETTINGS)

  it("keeps this device's choice where the account only has the default", () => {
    const mac = mergeSettings(DEFAULT_SETTINGS, { intervalsSync: { activities: true }, autoUpload: { intervals: false } })
    const { settings, kept } = joinRiderSettings(mac, fresh)
    expect(kept).toBe(true)
    const merged = mergeSettings(DEFAULT_SETTINGS, settings)
    expect(merged.intervalsSync.activities).toBe(true)
    expect(merged.autoUpload).toEqual({ strava: true, intervals: false })
  })

  it("takes the account's choice over a default here, and over a different choice here", () => {
    const account = riderSettings(mergeSettings(DEFAULT_SETTINGS, { units: 'metric', coach: { personaId: 'zen' } }))
    const mac = mergeSettings(DEFAULT_SETTINGS, { coach: { personaId: 'dj-khaled', notes: 'knees' } })
    const { settings, kept } = joinRiderSettings(mac, account)
    const merged = mergeSettings(DEFAULT_SETTINGS, settings)
    expect(merged.units).toBe('metric')
    expect(merged.coach.personaId).toBe('zen')
    // the notes were only made here
    expect(merged.coach.notes).toBe('knees')
    expect(kept).toBe(true)
  })

  it('changes nothing and keeps nothing when both sides say the same, whatever order the keys come in', () => {
    const mac = mergeSettings(DEFAULT_SETTINGS, { community: { share: { ...DEFAULT_SETTINGS.community.share, heartRate: false } } })
    const reordered = JSON.parse(JSON.stringify(riderSettings(mac), (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v)))
    const { settings, kept } = joinRiderSettings(mac, reordered)
    expect(kept).toBe(false)
    expect(mergeSettings(mac, settings)).toEqual(mac)
  })

  it('keeps a nested choice made here, like what friends see', () => {
    const mac = mergeSettings(DEFAULT_SETTINGS, { community: { share: { ...DEFAULT_SETTINGS.community.share, heartRate: false } } })
    const { settings, kept } = joinRiderSettings(mac, fresh)
    expect(kept).toBe(true)
    expect(mergeSettings(DEFAULT_SETTINGS, settings).community.share.heartRate).toBe(false)
  })

  it('takes the account copy whole on a device where nothing was changed', () => {
    const account = riderSettings(mergeSettings(DEFAULT_SETTINGS, { units: 'metric', intervalsSync: { activities: true } }))
    const { settings, kept } = joinRiderSettings(DEFAULT_SETTINGS, account)
    expect(kept).toBe(false)
    expect(riderSettings(mergeSettings(DEFAULT_SETTINGS, settings))).toEqual(account)
  })
})

describe("what an account's copy lacks", () => {
  const mine = riderSettings(DEFAULT_SETTINGS) as Record<string, unknown>

  it('spots a setting an older CrankHog left out, at the top or inside a group', () => {
    const { wardrobe: _w, ...older } = mine
    expect(lacksSettings(older, mine)).toBe(true)
    const { pinned: _p, ...community } = mine.community as Record<string, unknown>
    expect(lacksSettings({ ...mine, community }, mine)).toBe(true)
  })

  it('ignores values that only differ, and settings only the account has', () => {
    expect(lacksSettings(mine, mine)).toBe(false)
    expect(lacksSettings({ ...mine, units: 'metric', community: { ...(mine.community as object), status: 'Out riding' } }, mine)).toBe(false)
    expect(lacksSettings({ ...mine, hologram: { on: true } }, mine)).toBe(false)
  })
})
