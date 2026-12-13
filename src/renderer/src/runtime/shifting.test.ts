import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_CONTROLLER_SETTINGS, TrainerController } from '@core/control/trainer-controller'
import { SHIFT_EVENT, shift, startShiftKeys, type ShiftDetail } from './shifting'

const controller = (gears: boolean) =>
  new TrainerController({ ...DEFAULT_CONTROLLER_SETTINGS, virtualGears: { ...DEFAULT_CONTROLLER_SETTINGS.virtualGears, enabled: gears } })

const heard: number[] = []
const listener = (e: Event) => heard.push((e as CustomEvent<ShiftDetail>).detail.dir)
window.addEventListener(SHIFT_EVENT, listener)
afterEach(() => {
  heard.length = 0
})

describe('shift', () => {
  it('changes gear in SIM with gears on, and tells no view', () => {
    const c = controller(true)
    c.setDesired({ mode: 'sim', gradePct: 0 })
    shift(c, 1)
    shift(c, 1)
    shift(c, -1)
    expect(c.snapshot.gears.gear).toBe(13)
    expect(heard).toEqual([])
  })

  it('leaves the gear alone in ERG, and the view nudges', () => {
    const c = controller(true)
    c.setDesired({ mode: 'erg', watts: 200 })
    shift(c, 1)
    expect(c.snapshot.gears.gear).toBe(12)
    expect(heard).toEqual([1])
  })

  it('nudges in SIM with gears off', () => {
    const c = controller(false)
    c.setDesired({ mode: 'sim', gradePct: 0 })
    shift(c, -1)
    expect(c.snapshot.gears.gear).toBe(12)
    expect(heard).toEqual([-1])
  })
})

describe('shift keys', () => {
  it('] shifts up and [ down, but not while typing', () => {
    const c = controller(true)
    c.setDesired({ mode: 'sim', gradePct: 0 })
    const stop = startShiftKeys(c)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '[' }))
    const input = document.createElement('input')
    document.body.append(input)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }))
    stop()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ']' }))
    expect(c.snapshot.gears.gear).toBe(13)
    input.remove()
  })
})
