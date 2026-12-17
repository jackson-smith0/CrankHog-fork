import { describe, expect, it, vi } from 'vitest'
import type { DeviceRole } from '@core/devices/types'
import { FakeClock } from '@core/time/clock'
import { LOST_BEFORE_SCAN_MS, rediscoverHook, SCAN_GAP_MS, startRediscover } from './rediscover'

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function fakeDevices(lost: DeviceRole[] = []) {
  return {
    lost,
    canRediscover: true,
    lostFor: vi.fn(() => lost),
    rediscover: vi.fn(async (_role: DeviceRole) => false),
  }
}

describe('rediscover', () => {
  it('asks main for a scan only while something has been lost a while, with a gap between', async () => {
    const clock = new FakeClock()
    const devices = fakeDevices()
    const requestScan = vi.fn(async () => true)
    startRediscover({ devices, clock, requestScan, busy: () => false })
    clock.advance(30_000)
    await flush()
    expect(requestScan).not.toHaveBeenCalled()
    expect(devices.lostFor).toHaveBeenCalledWith(LOST_BEFORE_SCAN_MS)

    devices.lost.push('shifter')
    clock.advance(5000)
    await flush()
    expect(requestScan).toHaveBeenCalledTimes(1)
    clock.advance(SCAN_GAP_MS - 5000)
    await flush()
    expect(requestScan).toHaveBeenCalledTimes(1)
    clock.advance(5000)
    await flush()
    expect(requestScan).toHaveBeenCalledTimes(2)
  })

  it('never scans over a chooser the rider has open', async () => {
    const clock = new FakeClock()
    const requestScan = vi.fn(async () => true)
    startRediscover({ devices: fakeDevices(['shifter']), clock, requestScan, busy: () => true })
    clock.advance(60_000)
    await flush()
    expect(requestScan).not.toHaveBeenCalled()
  })

  it('stops asking where main cannot scan (the browser build)', async () => {
    const clock = new FakeClock()
    const requestScan = vi.fn(async () => false)
    startRediscover({ devices: fakeDevices(['shifter']), clock, requestScan, busy: () => false })
    for (let i = 0; i < 20; i++) {
      clock.advance(5000)
      await flush()
    }
    expect(requestScan).toHaveBeenCalledTimes(1)
  })

  it('does nothing on a transport that cannot scan quietly', async () => {
    const clock = new FakeClock()
    const requestScan = vi.fn(async () => true)
    startRediscover({ devices: { ...fakeDevices(['shifter']), canRediscover: false }, clock, requestScan, busy: () => false })
    clock.advance(60_000)
    await flush()
    expect(requestScan).not.toHaveBeenCalled()
  })

  it('the hook scans for one lost device a time, taking turns', async () => {
    const devices = fakeDevices(['shifter', 'hr'])
    const hook = rediscoverHook(devices)
    await hook()
    await hook()
    await hook()
    expect(devices.rediscover.mock.calls.map((c) => c[0])).toEqual(['shifter', 'hr', 'shifter'])
  })
})
