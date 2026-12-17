import { describe, expect, it, vi } from 'vitest'
import { BluetoothChooser, type ChooserState } from './chooser'

function setup(timeoutMs = 60_000) {
  const pushed: ChooserState[] = []
  const chosen: { chooserId: string; name: string }[] = []
  const chooser = new BluetoothChooser((s) => pushed.push(s), (c) => chosen.push(c), timeoutMs)
  return { chooser, pushed, chosen }
}

describe('BluetoothChooser', () => {
  it('auto-picks the remembered device as soon as the scan sees it', () => {
    const { chooser, pushed, chosen } = setup()
    const cb = vi.fn()
    chooser.prepare({ requestId: 'r1', role: 'trainer', preferredChooserId: 'kickr-1' })
    chooser.onScan([{ deviceId: 'hrm-9', deviceName: 'HRM-Pro' }], cb)
    expect(cb).not.toHaveBeenCalled()
    expect(pushed.at(-1)?.devices).toEqual([{ id: 'hrm-9', name: 'HRM-Pro' }])
    chooser.onScan([{ deviceId: 'kickr-1', deviceName: 'KICKR 1234' }], cb)
    expect(cb).toHaveBeenCalledExactlyOnceWith('kickr-1')
    expect(pushed.at(-1)?.open).toBe(false)
    expect(chosen).toEqual([{ requestId: 'r1', chooserId: 'kickr-1', name: 'KICKR 1234' }])
  })

  it('lets the user choose from the accumulated list', () => {
    const { chooser, pushed } = setup()
    const cb = vi.fn()
    chooser.prepare({ requestId: 'r2', role: 'hr' })
    chooser.onScan([{ deviceId: 'b', deviceName: 'Polar H10' }], cb)
    chooser.onScan([{ deviceId: 'a', deviceName: 'Garmin Forerunner' }], cb)
    expect(pushed.at(-1)?.devices.map((d) => d.name)).toEqual(['Garmin Forerunner', 'Polar H10'])
    expect(chooser.choose('r2', 'a')).toBe(true)
    expect(cb).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('rejects choices for unknown requests or devices, and cancels with empty id', () => {
    const { chooser } = setup()
    const cb = vi.fn()
    chooser.prepare({ requestId: 'r3', role: 'hr' })
    chooser.onScan([{ deviceId: 'a', deviceName: 'A' }], cb)
    expect(chooser.choose('other', 'a')).toBe(false)
    expect(chooser.choose('r3', 'zzz')).toBe(false)
    expect(chooser.choose('r3', null)).toBe(true)
    expect(cb).toHaveBeenCalledExactlyOnceWith('')
    expect(chooser.choose('r3', 'a')).toBe(false)
  })

  it('times out to a cancel so requestDevice never hangs', () => {
    vi.useFakeTimers()
    const { chooser } = setup(1000)
    const cb = vi.fn()
    chooser.prepare({ requestId: 'r4', role: 'hr' })
    chooser.onScan([], cb)
    vi.advanceTimersByTime(1001)
    expect(cb).toHaveBeenCalledExactlyOnceWith('')
    vi.useRealTimers()
  })

  it('a new prepare cancels a dangling request', () => {
    const { chooser } = setup()
    const cb = vi.fn()
    chooser.prepare({ requestId: 'r5', role: 'hr' })
    chooser.onScan([], cb)
    chooser.prepare({ requestId: 'r6', role: 'trainer' })
    expect(cb).toHaveBeenCalledExactlyOnceWith('')
  })

  describe('a quiet rediscover scan', () => {
    it('picks the remembered device without ever showing the chooser', () => {
      const { chooser, pushed, chosen } = setup()
      const cb = vi.fn()
      expect(chooser.prepare({ requestId: 'q1', role: 'shifter', preferredChooserId: 'click-1', quiet: true, timeoutMs: 15_000 })).toBe(true)
      chooser.onScan([{ deviceId: 'hrm-9', deviceName: 'HRM-Pro' }], cb)
      chooser.onScan([{ deviceId: 'click-1', deviceName: 'Zwift Click' }], cb)
      expect(cb).toHaveBeenCalledExactlyOnceWith('click-1')
      expect(pushed).toEqual([])
      expect(chosen).toEqual([{ requestId: 'q1', chooserId: 'click-1', name: 'Zwift Click' }])
    })

    it('gives up quietly at its own timeout', () => {
      vi.useFakeTimers()
      try {
        const { chooser, pushed } = setup()
        const cb = vi.fn()
        chooser.prepare({ requestId: 'q2', role: 'shifter', preferredChooserId: 'click-1', quiet: true, timeoutMs: 15_000 })
        chooser.onScan([{ deviceId: 'hrm-9', deviceName: 'HRM-Pro' }], cb)
        vi.advanceTimersByTime(15_000)
        expect(cb).toHaveBeenCalledExactlyOnceWith('')
        expect(pushed).toEqual([])
      } finally {
        vi.useRealTimers()
      }
    })

    it("never takes the place of the rider's chooser, and gives way to it", () => {
      const { chooser } = setup()
      const riders = vi.fn()
      chooser.prepare({ requestId: 'r1', role: 'hr' })
      chooser.onScan([{ deviceId: 'a', deviceName: 'A' }], riders)
      expect(chooser.prepare({ requestId: 'q3', role: 'shifter', preferredChooserId: 'click-1', quiet: true })).toBe(false)
      expect(chooser.choose('r1', 'a')).toBe(true)
      expect(riders).toHaveBeenCalledExactlyOnceWith('a')

      const quiet = vi.fn()
      chooser.prepare({ requestId: 'q4', role: 'shifter', preferredChooserId: 'click-1', quiet: true })
      chooser.onScan([], quiet)
      expect(chooser.choose('q4', null)).toBe(false) // nobody picks for a quiet scan
      expect(chooser.prepare({ requestId: 'r2', role: 'hr' })).toBe(true)
      expect(quiet).toHaveBeenCalledExactlyOnceWith('')
    })

    it('needs a device to look for', () => {
      expect(setup().chooser.prepare({ requestId: 'q5', role: 'shifter', quiet: true })).toBe(false)
    })
  })
})
