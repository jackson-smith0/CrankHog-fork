import { describe, expect, it } from 'vitest'
import { AppSettingsPatchSchema, AppSettingsSchema, DEFAULT_SETTINGS, mergeSettings, migrateStoredSettings } from './settings'

describe('AppSettingsPatchSchema', () => {
  it('keeps absent keys absent, so a patch never resets other settings', () => {
    expect(AppSettingsPatchSchema.parse({ coach: DEFAULT_SETTINGS.coach })).toEqual({ coach: DEFAULT_SETTINGS.coach })
    expect(AppSettingsPatchSchema.parse({})).toEqual({})
  })

  it('a coach patch over IPC leaves the theme and units alone', () => {
    const current = AppSettingsSchema.parse({ appearance: 'light', units: 'imperial' })
    const patch = AppSettingsPatchSchema.parse({ coach: { ...current.coach, spice: 5 } })
    const next = AppSettingsSchema.parse({ ...current, ...patch })
    expect(next.appearance).toBe('light')
    expect(next.units).toBe('imperial')
    expect(next.coach.spice).toBe(5)
  })

  it('still validates what is present', () => {
    expect(AppSettingsPatchSchema.safeParse({ appearance: 'sepia' }).success).toBe(false)
    expect(AppSettingsPatchSchema.safeParse({ version: 1 }).data).toEqual({})
  })
})

describe('CoachPrefsSchema profanity', () => {
  it('reads the old boolean setting as Clean or Unhinged', () => {
    expect(AppSettingsSchema.parse({ coach: { profanity: true } }).coach.profanity).toBe('unhinged')
    expect(AppSettingsSchema.parse({ coach: { profanity: false } }).coach.profanity).toBe('clean')
    expect(AppSettingsSchema.parse({ coach: { profanity: 'mild' } }).coach.profanity).toBe('mild')
    expect(DEFAULT_SETTINGS.coach.profanity).toBe('clean')
  })
})

describe('speed and weight units', () => {
  it('new installs get miles, mph and lb', () => {
    expect(DEFAULT_SETTINGS.units).toBe('imperial')
    expect(DEFAULT_SETTINGS.speedUnit).toBe('mph')
    expect(DEFAULT_SETTINGS.weightUnit).toBe('lb')
  })

  it('a settings file from before units existed stays metric', () => {
    // The default went imperial in 0.6.0. A rider who never touched the
    // setting must not come back to a different app, so anything already
    // stored is pinned to what it was shown at the time.
    const next = AppSettingsSchema.parse(migrateStoredSettings({ autoConnect: true }))
    expect(next.units).toBe('metric')
    expect(next.speedUnit).toBe('kmh')
    expect(next.weightUnit).toBe('kg')
  })

  it('uploads to Strava and intervals.icu automatically from the start, and keeps a rider who switched one off', () => {
    expect(AppSettingsSchema.parse({}).autoUpload).toEqual({ strava: true, intervals: true })
    expect(AppSettingsSchema.parse({ autoUpload: { strava: false } }).autoUpload).toEqual({ strava: false, intervals: true })
    expect(AppSettingsSchema.parse({ autoUpload: { strava: true, intervals: false } }).autoUpload).toEqual({ strava: true, intervals: false })
  })

  it('still gives a brand new install the imperial default, with nothing stored', () => {
    // migrateStoredSettings only ever sees a file that exists; a fresh install
    // goes straight to the schema (SettingsStore.load, web-shim readSettings).
    expect(AppSettingsSchema.parse({}).units).toBe('imperial')
  })

  it('an older imperial settings file keeps mph and lb', () => {
    const next = AppSettingsSchema.parse(migrateStoredSettings({ units: 'imperial' }))
    expect(next.speedUnit).toBe('mph')
    expect(next.weightUnit).toBe('lb')
    expect(AppSettingsSchema.parse(migrateStoredSettings({ units: 'metric' })).speedUnit).toBe('kmh')
  })

  it('an explicit choice survives migration and a units-only patch', () => {
    const current = AppSettingsSchema.parse(migrateStoredSettings({ units: 'imperial', weightUnit: 'kg' }))
    expect(current.weightUnit).toBe('kg')
    expect(current.speedUnit).toBe('mph')
    const patch = AppSettingsPatchSchema.parse({ units: 'metric' })
    expect(patch).toEqual({ units: 'metric' })
    expect(AppSettingsSchema.parse({ ...current, ...patch }).speedUnit).toBe('mph')
  })

  it('a coach saved before it could ride alongside keeps racing at the target; a new install rides alongside', () => {
    expect(AppSettingsSchema.parse(migrateStoredSettings({ units: 'metric', coach: { personaId: 'zen' } })).coach).toMatchObject({ personaId: 'zen', onRoad: 'target' })
    // a choice made since is kept, and a file with no coach in it at all gets the default
    expect(AppSettingsSchema.parse(migrateStoredSettings({ coach: { onRoad: 'average' } })).coach.onRoad).toBe('average')
    expect(AppSettingsSchema.parse(migrateStoredSettings({ units: 'metric' })).coach.onRoad).toBe('alongside')
    expect(AppSettingsSchema.parse({}).coach.onRoad).toBe('alongside')
  })

  it('leaves non-objects for the schema to reject', () => {
    expect(migrateStoredSettings(null)).toBeNull()
    expect(migrateStoredSettings([1])).toEqual([1])
  })
})

describe('mergeSettings', () => {
  const current = AppSettingsSchema.parse({ units: 'imperial', coach: { personaId: 'zen', profanity: 'mild' } })

  it('ignores keys sent as undefined', () => {
    const patch = AppSettingsPatchSchema.parse({ units: undefined })
    expect(mergeSettings(current, patch).units).toBe('imperial')
  })

  it('merges a partial nested object without resetting its other fields', () => {
    const patch = AppSettingsPatchSchema.parse({ coach: { rideAlong: 'off' } })
    expect(patch).toEqual({ coach: { rideAlong: 'off' } })
    const next = mergeSettings(current, patch)
    expect(next.coach).toMatchObject({ rideAlong: 'off', personaId: 'zen', profanity: 'mild' })
  })

  it('still replaces arrays wholesale', () => {
    const next = mergeSettings(current, { rememberedDevices: [] })
    expect(next.rememberedDevices).toEqual([])
  })
})

describe('countdown beeps', () => {
  it('are on for settings saved before they existed, and for new installs', () => {
    const upgraded = AppSettingsSchema.parse(migrateStoredSettings({ units: 'metric', coach: { spice: 4 } }))
    expect(upgraded.beeps).toEqual({ enabled: true, volume: 0.6 })
    expect(DEFAULT_SETTINGS.beeps.enabled).toBe(true)
  })

  it('a volume patch keeps them switched off', () => {
    const off = mergeSettings(DEFAULT_SETTINGS, { beeps: { enabled: false } })
    expect(mergeSettings(off, { beeps: { volume: 0.3 } }).beeps).toEqual({ enabled: false, volume: 0.3 })
  })

  it('reject a volume outside 0 to 1', () => {
    expect(AppSettingsPatchSchema.safeParse({ beeps: { volume: 1.5 } }).success).toBe(false)
  })
})

describe('the wardrobe setting', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `jersey.seen-${i}`)

  it('drops what this version can not hold, field by field, and keeps the rest of the settings on load', () => {
    const stored = {
      units: 'metric',
      coach: { personaId: 'zen' },
      wardrobe: { outfit: { helmet: `helmet.${'x'.repeat(50)}`, jersey: 'jersey.hoops' }, secrets: ['spqr', 'y'.repeat(40), 7], seen: ids(250) },
    }
    const parsed = AppSettingsSchema.safeParse(migrateStoredSettings(stored))
    expect(parsed.success).toBe(true)
    const s = parsed.data!
    expect(s.units).toBe('metric')
    expect(s.coach.personaId).toBe('zen')
    expect(s.wardrobe.outfit).toEqual({ ...DEFAULT_SETTINGS.wardrobe.outfit, jersey: 'jersey.hoops' })
    expect(s.wardrobe.secrets).toEqual(['spqr'])
    expect(s.wardrobe.seen).toEqual(ids(250).slice(-200))
  })

  it('falls back to the defaults for a wardrobe that is not one at all', () => {
    const parsed = AppSettingsSchema.safeParse(migrateStoredSettings({ units: 'metric', wardrobe: 'a hat' }))
    expect(parsed.success).toBe(true)
    expect(parsed.data!.units).toBe('metric')
    expect(parsed.data!.wardrobe).toEqual(DEFAULT_SETTINGS.wardrobe)
  })

  it("never lets one bad value reject a patch of the rider's settings, nor reset what is there", () => {
    const outfit = { helmet: 'helmet.aero', jersey: 'jersey.hoops', pants: 'pants.tights', bike: 'bike.track' }
    const current = mergeSettings(DEFAULT_SETTINGS, { wardrobe: { outfit, secrets: ['spqr'], seen: ['jersey.hoops'] } })
    // a secrets list that isn't one, and seen ids this version can't hold: each left out of the patch, the rest goes in
    const patch = AppSettingsPatchSchema.parse({ units: 'metric', wardrobe: { secrets: 'spqr', seen: ['jersey.hoops', 'z'.repeat(41)], outfit: { ...outfit, jersey: 'jersey.sash' } } })
    const next = mergeSettings(current, patch)
    expect(next.units).toBe('metric')
    expect(next.wardrobe).toEqual({ outfit: { ...outfit, jersey: 'jersey.sash' }, secrets: ['spqr'], seen: ['jersey.hoops'] })
    const odd = AppSettingsPatchSchema.parse({ speedUnit: 'kmh', wardrobe: 42 })
    expect(mergeSettings(current, odd)).toEqual({ ...current, speedUnit: 'kmh' })
  })

  it('leaves a bad outfit or a list too long out of a patch, never replacing what the rider has', () => {
    const outfit = { helmet: 'helmet.aero', jersey: 'jersey.hoops', pants: 'pants.tights', bike: 'bike.track' }
    const current = mergeSettings(DEFAULT_SETTINGS, { wardrobe: { outfit, secrets: ['spqr'] } })
    const patch = AppSettingsPatchSchema.parse({
      wardrobe: { outfit: { ...outfit, helmet: `helmet.${'x'.repeat(40)}`, jersey: 'jersey.sash' }, secrets: Array.from({ length: 9 }, (_, i) => `s${i}`) },
    })
    expect(patch).toEqual({ wardrobe: {} })
    expect(mergeSettings(current, patch).wardrobe).toEqual(current.wardrobe)
  })

  it('takes one field of the wardrobe without touching the others', () => {
    const outfit = { helmet: 'helmet.aero', jersey: 'jersey.hoops', pants: 'pants.tights', bike: 'bike.track' }
    const current = mergeSettings(DEFAULT_SETTINGS, { wardrobe: { outfit, secrets: ['spqr'] } })
    const next = mergeSettings(current, AppSettingsPatchSchema.parse({ wardrobe: { seen: ['jersey.hoops'] } }))
    expect(next.wardrobe).toEqual({ outfit, secrets: ['spqr'], seen: ['jersey.hoops'] })
  })
})
