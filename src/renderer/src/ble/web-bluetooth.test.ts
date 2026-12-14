import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CHAR, SERVICE } from '@core/ble/uuids'
import type { CrankHogBridge } from '@shared/ipc/contract'
import { WebBluetoothTransport, describeWebBluetooth, resetWebBluetoothFallbacks } from './web-bluetooth'

const FTMS = SERVICE.fitnessMachine
const HR = SERVICE.heartRate

interface FakeOpts {
  /** Leave out the no-argument getPrimaryServices / getCharacteristics. */
  noLists?: boolean
  /** The no-argument lookups exist but throw. */
  listsThrow?: boolean
  /** Leave out writeValueWithResponse / writeValueWithoutResponse. */
  oldWrites?: boolean
}

/** A trainer with FTMS (control point, bike data) and Device Information (model). */
function fakeDevice(opts: FakeOpts = {}) {
  const writes: { kind: string; bytes: number[] }[] = []
  const tables: Record<string, string[]> = {
    [FTMS]: [CHAR.indoorBikeData, CHAR.fitnessMachineControlPoint, CHAR.fitnessMachineFeature],
    [SERVICE.deviceInformation]: [CHAR.modelNumber],
  }
  const notFound = () => Object.assign(new Error('not found'), { name: 'NotFoundError' })
  const makeChar = (uuid: string) => {
    const c: Record<string, unknown> = {
      uuid,
      value: null,
      readValue: vi.fn(async () => new DataView(new TextEncoder().encode('KICKR CORE').buffer)),
      writeValue: vi.fn(async (b: ArrayBuffer) => void writes.push({ kind: 'writeValue', bytes: [...new Uint8Array(b)] })),
      startNotifications: vi.fn(async () => c),
      stopNotifications: vi.fn(async () => c),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }
    if (!opts.oldWrites) {
      c.writeValueWithResponse = vi.fn(async (b: ArrayBuffer) => void writes.push({ kind: 'withResponse', bytes: [...new Uint8Array(b)] }))
      c.writeValueWithoutResponse = vi.fn(async (b: ArrayBuffer) => void writes.push({ kind: 'withoutResponse', bytes: [...new Uint8Array(b)] }))
    }
    return c
  }
  const makeService = (uuid: string) => {
    const s: Record<string, unknown> = {
      uuid,
      getCharacteristic: vi.fn(async (c: string) => {
        if (!tables[uuid]!.includes(c)) throw notFound()
        return makeChar(c)
      }),
    }
    if (!opts.noLists)
      s.getCharacteristics = vi.fn(async () => {
        if (opts.listsThrow) throw new Error('not supported')
        return tables[uuid]!.map(makeChar)
      })
    return s
  }
  const server: Record<string, unknown> = {
    connected: true,
    getPrimaryService: vi.fn(async (u: string) => {
      if (!tables[u]) throw notFound()
      return makeService(u)
    }),
  }
  if (!opts.noLists)
    server.getPrimaryServices = vi.fn(async () => {
      if (opts.listsThrow) throw new Error('not supported')
      return Object.keys(tables).map(makeService)
    })
  // the device's gatt is its server, as in Web Bluetooth
  server.connect = vi.fn(async () => server)
  server.disconnect = vi.fn()
  const device = { id: 'dev-1', name: 'KICKR CORE 1234', gatt: server, addEventListener: vi.fn() }
  return { device, server, writes }
}

const bridge = {
  invoke: vi.fn(async () => ({ ok: true })),
  on: vi.fn(() => () => undefined),
} as unknown as CrankHogBridge

const req = {
  role: 'trainer' as const,
  filterServices: [FTMS, SERVICE.cyclingPower],
  namePrefixes: ['KICKR'],
  optionalServices: [SERVICE.deviceInformation, HR],
}

function navWith(bluetooth: Record<string, unknown> | undefined): Navigator {
  return (bluetooth ? { bluetooth } : {}) as unknown as Navigator
}

async function sessionFor(opts: FakeOpts = {}) {
  const fake = fakeDevice(opts)
  const t = new WebBluetoothTransport(bridge, navWith({ requestDevice: vi.fn(async () => fake.device) }))
  const p = await t.acquire(req)
  return { session: await p.connect(), ...fake }
}

beforeEach(() => resetWebBluetoothFallbacks())

describe('WebBluetoothTransport availability', () => {
  it('is unavailable without navigator.bluetooth', async () => {
    expect(await new WebBluetoothTransport(bridge, navWith(undefined)).isAvailable()).toBe(false)
    expect(describeWebBluetooth(navWith(undefined))).toBe('none')
  })

  it('asks getAvailability where there is one', async () => {
    const nav = navWith({ requestDevice: vi.fn(), getAvailability: vi.fn(async () => false) })
    expect(await new WebBluetoothTransport(bridge, nav).isAvailable()).toBe(false)
  })

  it('counts requestDevice alone as available, and says so in the report', async () => {
    const nav = navWith({ requestDevice: vi.fn() })
    expect(await new WebBluetoothTransport(bridge, nav).isAvailable()).toBe(true)
    expect(describeWebBluetooth(nav)).toBe('requestDevice; no getAvailability, getDevices; fallbacks: availability')
  })

  it('lets the chooser answer when getAvailability throws', async () => {
    const nav = navWith({ requestDevice: vi.fn(), getAvailability: vi.fn(async () => Promise.reject(new Error('nope'))) })
    expect(await new WebBluetoothTransport(bridge, nav).isAvailable()).toBe(true)
  })
})

describe('WebBluetoothTransport.acquire', () => {
  it('asks by service and name prefix', async () => {
    const { device } = fakeDevice()
    const requestDevice = vi.fn(async () => device)
    await new WebBluetoothTransport(bridge, navWith({ requestDevice })).acquire(req)
    expect(requestDevice).toHaveBeenCalledTimes(1)
    expect(requestDevice.mock.calls[0]).toEqual([
      { filters: [{ services: [FTMS] }, { services: [SERVICE.cyclingPower] }, { namePrefix: 'KICKR' }], optionalServices: req.optionalServices },
    ])
  })

  it('asks again by service alone when the browser rejects the name filter', async () => {
    const { device } = fakeDevice()
    const requestDevice = vi.fn().mockRejectedValueOnce(new TypeError('namePrefix is not supported')).mockResolvedValueOnce(device)
    const p = await new WebBluetoothTransport(bridge, navWith({ requestDevice })).acquire(req)
    expect(p.name).toBe('KICKR CORE 1234')
    expect(requestDevice.mock.calls[1]).toEqual([{ filters: [{ services: [FTMS] }, { services: [SERVICE.cyclingPower] }], optionalServices: req.optionalServices }])
  })

  it('passes a cancelled chooser on as cancelled, without asking again', async () => {
    const requestDevice = vi.fn(async () => Promise.reject(Object.assign(new Error('User cancelled the requestDevice() chooser.'), { name: 'NotFoundError' })))
    await expect(new WebBluetoothTransport(bridge, navWith({ requestDevice })).acquire(req)).rejects.toMatchObject({ code: 'cancelled' })
    expect(requestDevice).toHaveBeenCalledTimes(1)
  })
})

describe('WebGattSession', () => {
  it('lists services and characteristics where the browser can', async () => {
    const { session, server } = await sessionFor()
    expect(await session.services()).toEqual([FTMS, SERVICE.deviceInformation])
    expect(await session.characteristics(FTMS)).toEqual([CHAR.indoorBikeData, CHAR.fitnessMachineControlPoint, CHAR.fitnessMachineFeature])
    expect(server.getPrimaryServices).toHaveBeenCalled()
    expect(describeWebBluetooth(navWith({ requestDevice: vi.fn(), getAvailability: vi.fn(), getDevices: vi.fn() }))).toBe('requestDevice, getAvailability, getDevices')
  })

  it.each([
    ['missing', { noLists: true }],
    ['failing', { listsThrow: true }],
  ] as const)('probes known services and characteristics one by one when the lists are %s', async (_, opts) => {
    const { session } = await sessionFor(opts)
    // the chooser's services and the optional ones, in that order, only those the device has
    expect(await session.services()).toEqual([FTMS, SERVICE.deviceInformation])
    expect(await session.characteristics(FTMS)).toEqual([CHAR.fitnessMachineFeature, CHAR.indoorBikeData, CHAR.fitnessMachineControlPoint])
    expect(await session.characteristics(SERVICE.deviceInformation)).toEqual([CHAR.modelNumber])
    expect(describeWebBluetooth(navWith({ requestDevice: vi.fn() }))).toContain('fallbacks: probe-characteristics, probe-services')
  })

  it('never probes over a dropped link', async () => {
    const { session, server } = await sessionFor()
    ;(server.getPrimaryServices as ReturnType<typeof vi.fn>).mockRejectedValueOnce(Object.assign(new Error('gone'), { name: 'NetworkError' }))
    await expect(session.services()).rejects.toMatchObject({ code: 'disconnected' })
    expect(server.getPrimaryService).not.toHaveBeenCalled()
  })

  it('writes with and without a response where the browser has both', async () => {
    const { session, writes } = await sessionFor()
    await session.write(FTMS, CHAR.fitnessMachineControlPoint, new Uint8Array([0x00]))
    await session.write(FTMS, CHAR.fitnessMachineControlPoint, new Uint8Array([0x05, 0xc8, 0x00]), { withResponse: false })
    expect(writes).toEqual([
      { kind: 'withResponse', bytes: [0x00] },
      { kind: 'withoutResponse', bytes: [0x05, 0xc8, 0x00] },
    ])
  })

  it('falls back to writeValue where the browser has only that', async () => {
    const { session, writes } = await sessionFor({ oldWrites: true })
    await session.write(FTMS, CHAR.fitnessMachineControlPoint, new Uint8Array([0x00]))
    await session.write(FTMS, CHAR.fitnessMachineControlPoint, new Uint8Array([0x07]), { withResponse: false })
    expect(writes).toEqual([
      { kind: 'writeValue', bytes: [0x00] },
      { kind: 'writeValue', bytes: [0x07] },
    ])
    expect(describeWebBluetooth(navWith({ requestDevice: vi.fn() }))).toContain('write-value')
  })
})
