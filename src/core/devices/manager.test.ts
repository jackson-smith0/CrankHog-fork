import { describe, expect, it, vi } from 'vitest'
import { BleError, type AcquireRequest, type BlePeripheral, type BleTransport, type GattSession } from '../ble/transport'
import { CHAR, SERVICE } from '../ble/uuids'
import { SensorHub } from '../sensors/hub'
import { FakeClock } from '../time/clock'
import type { Driver, DriverContext } from './driver'
import { defaultDriverFactory } from './drivers'
import { DeviceManager, type DeviceEvent } from './manager'

class FakePeripheral implements BlePeripheral {
  readonly id = 'p1'
  readonly chooserId = 'chooser-1'
  readonly name = 'KICKR TEST'
  connected = false
  failConnects = 0
  connectCount = 0
  session: GattSession = {
    services: async () => [],
    characteristics: async () => [],
    read: async () => new DataView(new ArrayBuffer(0)),
    write: async () => undefined,
    subscribe: async () => async () => undefined,
  }
  private dropListeners = new Set<() => void>()
  async connect(): Promise<GattSession> {
    this.connectCount++
    if (this.failConnects > 0) {
      this.failConnects--
      throw new BleError('nope', 'gatt')
    }
    this.connected = true
    return this.session
  }
  onDisconnect(l: () => void) {
    this.dropListeners.add(l)
    return () => this.dropListeners.delete(l)
  }
  disconnect() {
    this.connected = false
  }
  drop() {
    this.connected = false
    for (const l of this.dropListeners) l()
  }
}

class FakeTransport implements BleTransport {
  readonly kind = 'sim' as const
  lastRequest: AcquireRequest | null = null
  constructor(readonly peripheral: FakePeripheral) {}
  async acquire(req: AcquireRequest) {
    this.lastRequest = req
    return this.peripheral
  }
}

function fakeDriverFactory(attaches: DriverContext[]) {
  return async (): Promise<Driver[]> => [
    {
      kind: 'hrs',
      role: 'hr',
      attach: async (_s: GattSession, ctx: DriverContext) => {
        attaches.push(ctx)
        ctx.emit('hr', 120)
      },
      detach: () => undefined,
    },
  ]
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/**
 * A heart-rate strap whose first service discovery takes `discoveryMs`, the
 * way a walk of a large GATT table over a slow link does. Later calls answer
 * at once, as they do from the platform's cache.
 */
function slowStrap(discoveryMs: number) {
  let discovered = false
  let listener: ((value: DataView) => void) | null = null
  const session: GattSession = {
    services: () =>
      new Promise((resolve) => {
        setTimeout(
          () => {
            discovered = true
            resolve([SERVICE.heartRate])
          },
          discovered ? 0 : discoveryMs,
        )
      }),
    characteristics: async () => [CHAR.heartRateMeasurement],
    read: async () => {
      throw new BleError('not readable', 'gatt')
    },
    write: async () => undefined,
    subscribe: async (_service, _characteristic, l) => {
      listener = l
      return async () => undefined
    },
  }
  /** One Heart Rate Measurement: flags 0x00 (uint8 bpm, nothing else), then the bpm. */
  const beat = (bpm: number) => listener?.(new DataView(Uint8Array.of(0x00, bpm).buffer))
  return { session, beat }
}

describe('DeviceManager', () => {
  it('connects, attaches drivers and exposes device state', async () => {
    const clock = new FakeClock()
    const hub = new SensorHub()
    const attaches: DriverContext[] = []
    const transport = new FakeTransport(new FakePeripheral())
    const mgr = new DeviceManager({ transport, hub, clock, driverFactory: fakeDriverFactory(attaches) })
    const dev = await mgr.connect('hr', { preferredChooserId: 'chooser-1' })
    expect(dev.state).toBe('connected')
    expect(dev.drivers).toEqual(['hrs'])
    expect(transport.lastRequest?.preferredChooserId).toBe('chooser-1')
    expect(transport.lastRequest?.optionalServices.length).toBeGreaterThan(5)
    expect(hub.value('hr', 0)).toBe(120)
    expect(attaches[0]?.sourceId).toBe('hr:hrs')
  })

  it('reconnects with backoff after a drop and re-attaches drivers', async () => {
    const clock = new FakeClock()
    const hub = new SensorHub()
    const attaches: DriverContext[] = []
    const peripheral = new FakePeripheral()
    const mgr = new DeviceManager({ transport: new FakeTransport(peripheral), hub, clock, driverFactory: fakeDriverFactory(attaches) })
    const events: DeviceEvent['type'][] = []
    mgr.onEvent((e) => events.push(e.type))
    await mgr.connect('hr')
    peripheral.failConnects = 1
    peripheral.drop()
    expect(mgr.get('hr')?.state).toBe('reconnecting')
    clock.advance(1000) // first retry fails
    await flush()
    expect(mgr.get('hr')?.state).toBe('reconnecting')
    clock.advance(2000) // second retry succeeds
    await flush()
    expect(mgr.get('hr')?.state).toBe('connected')
    expect(mgr.get('hr')?.reconnects).toBe(1)
    expect(attaches).toHaveLength(2)
    expect(events).toEqual(['connected', 'disconnected', 'reconnected'])
  })

  it('does not reconnect after a deliberate disconnect', async () => {
    const clock = new FakeClock()
    const peripheral = new FakePeripheral()
    const mgr = new DeviceManager({ transport: new FakeTransport(peripheral), hub: new SensorHub(), clock, driverFactory: fakeDriverFactory([]) })
    await mgr.connect('hr')
    mgr.disconnect('hr')
    peripheral.drop()
    clock.advance(30_000)
    await flush()
    expect(mgr.get('hr')).toBeUndefined()
    expect(peripheral.connectCount).toBe(1)
  })

  it('marks the device failed when no driver supports it', async () => {
    const mgr = new DeviceManager({
      transport: new FakeTransport(new FakePeripheral()),
      hub: new SensorHub(),
      clock: new FakeClock(),
      driverFactory: async () => [],
    })
    await expect(mgr.connect('trainer')).rejects.toThrow(/No supported protocol/)
    expect(mgr.get('trainer')?.state).toBe('failed')
  })

  it('connects a heart-rate strap whose discovery outlasts one round trip', async () => {
    // The Garmin HRM 200 in the Mac app: Chromium discovers the strap's whole
    // GATT table before services() answers, which takes longer than a read may.
    vi.useFakeTimers()
    try {
      const clock = new FakeClock()
      const hub = new SensorHub()
      const strap = slowStrap(6000)
      const peripheral = new FakePeripheral()
      peripheral.session = strap.session
      const mgr = new DeviceManager({ transport: new FakeTransport(peripheral), hub, clock, driverFactory: defaultDriverFactory })
      const connecting = mgr.connect('hr')
      await vi.advanceTimersByTimeAsync(6000)
      const dev = await connecting
      expect(dev.state).toBe('connected')
      expect(dev.drivers).toEqual(['hrs'])
      strap.beat(72)
      expect(hub.value('hr', clock.now())).toBe(72)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('DeviceManager: keeping a shifter for the whole ride', () => {
  /** A rediscover transport: hands back `found` (a new object for the same device, as Chromium does) or null. */
  class ScanningTransport extends FakeTransport {
    scans: number[] = []
    found: FakePeripheral | null = null
    async rediscover(req: AcquireRequest & { scanMs: number }) {
      this.scans.push(req.scanMs)
      expect(req.preferredChooserId).toBe('chooser-1')
      return this.found
    }
  }

  function setup() {
    const clock = new FakeClock()
    const attaches: DriverContext[] = []
    const peripheral = new FakePeripheral()
    const transport = new ScanningTransport(peripheral)
    const mgr = new DeviceManager({ transport, hub: new SensorHub(), clock, driverFactory: fakeDriverFactory(attaches) })
    const events: DeviceEvent['type'][] = []
    mgr.onEvent((e) => events.push(e.type))
    return { clock, attaches, peripheral, transport, mgr, events }
  }

  it('retries a dropped shifter every couple of seconds, not every fifteen', async () => {
    const { clock, peripheral, mgr } = setup()
    await mgr.connect('shifter')
    peripheral.failConnects = 1000
    peripheral.drop()
    for (let t = 0; t < 60_000; t += 500) {
      clock.advance(500)
      await flush()
    }
    // 0.5 + 1 + 2 s, then every 2 s
    expect(peripheral.connectCount).toBeGreaterThan(25)
    peripheral.failConnects = 0
    clock.advance(2000)
    await flush()
    expect(mgr.get('shifter')?.state).toBe('connected')
  })

  it('drops and reconnects a link a driver found dead', async () => {
    const { clock, attaches, peripheral, mgr, events } = setup()
    await mgr.connect('shifter')
    attaches[0]!.lost('nothing heard for 60 s')
    expect(mgr.get('shifter')?.state).toBe('reconnecting')
    expect(mgr.get('shifter')?.lastError).toBe('nothing heard for 60 s')
    // a second call from the old driver changes nothing
    attaches[0]!.lost('again')
    clock.advance(500)
    await flush()
    expect(mgr.get('shifter')?.state).toBe('connected')
    expect(peripheral.connectCount).toBe(2)
    expect(events).toEqual(['connected', 'disconnected', 'reconnected'])
  })

  it('lists what has been lost a while, and finds it again with a quiet scan', async () => {
    const { clock, peripheral, transport, mgr, events } = setup()
    await mgr.connect('shifter')
    peripheral.failConnects = 1000 // the platform has forgotten it: the old link never comes back
    peripheral.drop()
    const wait = async (ms: number) => {
      for (let t = 0; t < ms; t += 500) {
        clock.advance(500)
        await flush()
      }
    }
    await wait(10_000)
    expect(mgr.lostFor(20_000)).toEqual([])
    await wait(10_000)
    expect(mgr.lostFor(20_000)).toEqual(['shifter'])

    // not seen: nothing changes
    expect(await mgr.rediscover('shifter', 15_000)).toBe(false)
    expect(transport.scans).toEqual([15_000])
    expect(mgr.get('shifter')?.state).toBe('reconnecting')

    // seen: it comes back on the new object at once
    const again = new FakePeripheral()
    transport.found = again
    expect(await mgr.rediscover('shifter')).toBe(true)
    expect(again.connectCount).toBe(1)
    expect(mgr.get('shifter')?.state).toBe('connected')
    expect(mgr.lostFor(0)).toEqual([])
    expect(events).toEqual(['connected', 'disconnected', 'reconnected'])
    // and the old retries are over
    const tries = peripheral.connectCount
    await wait(30_000)
    expect(peripheral.connectCount).toBe(tries)
    // a later drop is heard on the new object
    again.drop()
    expect(mgr.get('shifter')?.state).toBe('reconnecting')
  })

  it('never scans for a device that is connected or was let go', async () => {
    const { transport, mgr } = setup()
    expect(await mgr.rediscover('shifter')).toBe(false)
    await mgr.connect('shifter')
    expect(await mgr.rediscover('shifter')).toBe(false)
    mgr.disconnect('shifter')
    expect(await mgr.rediscover('shifter')).toBe(false)
    expect(transport.scans).toEqual([])
  })
})
