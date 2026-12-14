// The only module that touches navigator.bluetooth. Implements the core
// BleTransport contract on top of Web Bluetooth (Chromium, in Electron or
// Chrome, and Bluefy on the iPhone). In Electron, main's BluetoothChooser
// drives the device list; in a browser the browser shows its own chooser.
//
// Bluefy, and any other iPhone browser that adds Web Bluetooth to WebKit, may
// leave out parts of the API. Nothing here keys on the browser's name: each
// missing piece is checked for and has a fallback, and the fallbacks a session
// needed go into bug reports (describeWebBluetooth).
import {
  BleError,
  type AcquireRequest,
  type BlePeripheral,
  type BleTransport,
  type GattSession,
  type Uuid,
} from '@core/ble/transport'
import { KNOWN_CHARACTERISTICS, normalizeUuid } from '@core/ble/uuids'
import type { CrankHogBridge } from '@shared/ipc/contract'

const newRequestId = () => crypto.randomUUID()

/** The fallbacks this page has needed, by name, for bug reports. */
const fallbacksUsed = new Set<string>()
const usedFallback = (name: string) => fallbacksUsed.add(name)

/** Only for tests. */
export function resetWebBluetoothFallbacks(): void {
  fallbacksUsed.clear()
}

type MaybeBluetooth = Partial<Pick<Bluetooth, 'getAvailability' | 'requestDevice' | 'getDevices'>>

const bluetoothOf = (nav: Navigator): MaybeBluetooth | null =>
  'bluetooth' in nav && nav.bluetooth ? (nav.bluetooth as unknown as MaybeBluetooth) : null

/**
 * One line on what this browser's Web Bluetooth has and which fallbacks it
 * needed, e.g. "requestDevice, getAvailability; no getDevices; fallbacks: write-value".
 */
export function describeWebBluetooth(nav: Navigator = navigator): string {
  const bt = bluetoothOf(nav)
  if (!bt) return 'none'
  const methods = ['requestDevice', 'getAvailability', 'getDevices'] as const
  const has = methods.filter((m) => typeof bt[m] === 'function')
  const missing = methods.filter((m) => typeof bt[m] !== 'function')
  const parts = [has.join(', ') || 'no methods']
  if (missing.length > 0) parts.push(`no ${missing.join(', ')}`)
  if (fallbacksUsed.size > 0) parts.push(`fallbacks: ${[...fallbacksUsed].sort().join(', ')}`)
  return parts.join('; ')
}

export class WebBluetoothTransport implements BleTransport {
  readonly kind = 'web-bluetooth' as const

  constructor(
    private readonly bridge: CrankHogBridge,
    private readonly nav: Navigator = navigator,
  ) {}

  async isAvailable(): Promise<boolean> {
    const bt = bluetoothOf(this.nav)
    if (!bt || typeof bt.requestDevice !== 'function') return false
    if (typeof bt.getAvailability !== 'function') {
      usedFallback('availability')
      return true
    }
    try {
      return await bt.getAvailability()
    } catch {
      // a browser that has requestDevice but can't say: let the chooser answer
      usedFallback('availability')
      return true
    }
  }

  async acquire(req: AcquireRequest): Promise<BlePeripheral> {
    const bt = bluetoothOf(this.nav)
    if (!bt || typeof bt.requestDevice !== 'function') throw new BleError('Web Bluetooth is not available', 'unavailable')
    const requestDevice = bt.requestDevice.bind(bt)
    const requestId = newRequestId()

    // Learn which platform chooser id was picked (Electron only), so it can be
    // remembered for auto-pick next launch.
    let chooserId: string | null = null
    const off = this.bridge.on('ble.chosen', (info) => {
      if (info.requestId === requestId) chooserId = info.chooserId
    })

    await this.bridge.invoke('ble.prepare', {
      requestId,
      role: req.role,
      preferredChooserId: req.preferredChooserId,
    })

    const serviceFilters: BluetoothLEScanFilter[] = req.filterServices.map((s) => ({ services: [s] }))
    const filters: BluetoothLEScanFilter[] = [...serviceFilters, ...(req.namePrefixes ?? []).map((namePrefix) => ({ namePrefix }))]
    // everything a session may probe for: the chooser's services too, in case a browser grants only what it was asked for
    const probe = [...new Set([...req.filterServices, ...req.optionalServices].map(normalizeUuid))]

    try {
      let device: BluetoothDevice
      try {
        device = await requestDevice({ filters, optionalServices: req.optionalServices })
      } catch (e) {
        // A browser that can't take a name-prefix filter rejects the whole request
        // with a TypeError before showing anything: ask again by service alone.
        if (!(e instanceof TypeError) || serviceFilters.length === 0 || serviceFilters.length === filters.length) throw e
        usedFallback('service-filters-only')
        device = await requestDevice({ filters: serviceFilters, optionalServices: req.optionalServices })
      }
      // The ble.chosen event is pushed right after main resolves the chooser; give it a tick.
      await new Promise((r) => setTimeout(r, 50))
      return new WebBluetoothPeripheral(device, chooserId ?? device.id, probe)
    } catch (e) {
      throw mapError(e)
    } finally {
      off()
    }
  }
}

class WebBluetoothPeripheral implements BlePeripheral {
  readonly id: string
  readonly name: string
  private readonly dropListeners = new Set<() => void>()
  private deliberate = false

  constructor(
    private readonly device: BluetoothDevice,
    readonly chooserId: string,
    private readonly probe: readonly Uuid[],
  ) {
    this.id = device.id
    this.name = device.name ?? 'Unnamed device'
    device.addEventListener('gattserverdisconnected', () => {
      if (this.deliberate) {
        this.deliberate = false
        return
      }
      for (const l of this.dropListeners) l()
    })
  }

  get connected(): boolean {
    return this.device.gatt?.connected ?? false
  }

  async connect(): Promise<GattSession> {
    const gatt = this.device.gatt
    if (!gatt) throw new BleError(`${this.name} has no GATT server`, 'gatt')
    try {
      const server = gatt.connected ? gatt : await gatt.connect()
      return new WebGattSession(server, this.probe)
    } catch (e) {
      throw mapError(e)
    }
  }

  onDisconnect(listener: () => void): () => void {
    this.dropListeners.add(listener)
    return () => this.dropListeners.delete(listener)
  }

  disconnect(): void {
    if (this.device.gatt?.connected) {
      this.deliberate = true
      this.device.gatt.disconnect()
    }
  }
}

/** A dropped link: never a reason to probe, which would only fail the same way more slowly. */
const isDisconnect = (e: unknown) => (e as { name?: string } | null)?.name === 'NetworkError'

export class WebGattSession implements GattSession {
  private readonly serviceCache = new Map<Uuid, Promise<BluetoothRemoteGATTService>>()
  private readonly charCache = new Map<string, Promise<BluetoothRemoteGATTCharacteristic>>()

  constructor(
    private readonly server: BluetoothRemoteGATTServer,
    /** The services to ask for one by one when the browser can't list them. */
    private readonly probe: readonly Uuid[] = [],
  ) {}

  async services(): Promise<Uuid[]> {
    let listError: unknown = null
    if (typeof this.server.getPrimaryServices === 'function') {
      try {
        const list = await this.server.getPrimaryServices()
        return list.map((s) => normalizeUuid(s.uuid))
      } catch (e) {
        if (isDisconnect(e) || this.probe.length === 0) throw mapError(e)
        listError = e
      }
    } else if (this.probe.length === 0) {
      throw new BleError('This browser cannot list a device’s services', 'gatt')
    }
    usedFallback('probe-services')
    // one at a time: one GATT operation in flight per device
    const found: Uuid[] = []
    for (const uuid of this.probe) {
      try {
        await this.service(uuid)
        found.push(uuid)
      } catch (e) {
        if (isDisconnect(e)) throw mapError(e)
      }
    }
    if (found.length === 0 && listError) throw mapError(listError)
    return found
  }

  async characteristics(service: Uuid): Promise<Uuid[]> {
    const svc = await this.service(service).catch((e: unknown) => {
      throw mapError(e)
    })
    const known = KNOWN_CHARACTERISTICS[normalizeUuid(service)] ?? []
    let listError: unknown = null
    if (typeof svc.getCharacteristics === 'function') {
      try {
        const chars = await svc.getCharacteristics()
        return chars.map((c) => normalizeUuid(c.uuid))
      } catch (e) {
        if (isDisconnect(e) || known.length === 0) throw mapError(e)
        listError = e
      }
    } else if (known.length === 0) {
      throw new BleError('This browser cannot list a service’s characteristics', 'gatt')
    }
    usedFallback('probe-characteristics')
    const found: Uuid[] = []
    for (const uuid of known) {
      try {
        await this.char(service, uuid)
        found.push(uuid)
      } catch (e) {
        if (isDisconnect(e)) throw mapError(e)
      }
    }
    if (found.length === 0 && listError) throw mapError(listError)
    return found
  }

  async read(service: Uuid, characteristic: Uuid): Promise<DataView> {
    try {
      return await (await this.char(service, characteristic)).readValue()
    } catch (e) {
      throw mapError(e)
    }
  }

  async write(service: Uuid, characteristic: Uuid, data: Uint8Array, opts?: { withResponse?: boolean }): Promise<void> {
    try {
      const c = await this.char(service, characteristic)
      const buf = data.slice().buffer
      const withResponse = opts?.withResponse !== false
      if (!withResponse && typeof c.writeValueWithoutResponse === 'function') await c.writeValueWithoutResponse(buf)
      else if (withResponse && typeof c.writeValueWithResponse === 'function') await c.writeValueWithResponse(buf)
      else {
        // the older single write, which the browser sends with or without a response as the characteristic allows
        usedFallback('write-value')
        await c.writeValue(buf)
      }
    } catch (e) {
      throw mapError(e)
    }
  }

  async subscribe(service: Uuid, characteristic: Uuid, listener: (value: DataView) => void): Promise<() => Promise<void>> {
    try {
      const c = await this.char(service, characteristic)
      const handler = (event: Event) => {
        const value = (event.target as BluetoothRemoteGATTCharacteristic | null)?.value ?? c.value
        if (value) listener(value)
      }
      c.addEventListener('characteristicvaluechanged', handler)
      await c.startNotifications()
      return async () => {
        c.removeEventListener('characteristicvaluechanged', handler)
        try {
          if (this.server.connected) await c.stopNotifications()
        } catch {
          // link already gone
        }
      }
    } catch (e) {
      throw mapError(e)
    }
  }

  private service(uuid: Uuid): Promise<BluetoothRemoteGATTService> {
    let p = this.serviceCache.get(uuid)
    if (!p) {
      p = this.server.getPrimaryService(uuid)
      p.catch(() => this.serviceCache.delete(uuid))
      this.serviceCache.set(uuid, p)
    }
    return p
  }

  private char(service: Uuid, characteristic: Uuid): Promise<BluetoothRemoteGATTCharacteristic> {
    const key = `${service}|${characteristic}`
    let p = this.charCache.get(key)
    if (!p) {
      p = this.service(service).then((s) => s.getCharacteristic(characteristic))
      p.catch(() => this.charCache.delete(key))
      this.charCache.set(key, p)
    }
    return p
  }
}

export function mapError(e: unknown): BleError {
  if (e instanceof BleError) return e
  const err = e as { name?: string; message?: string }
  const msg = err?.message ?? String(e)
  switch (err?.name) {
    case 'NotFoundError':
      return new BleError(msg.includes('cancel') ? 'Device selection cancelled' : msg, 'cancelled', e)
    case 'SecurityError':
      return new BleError(msg, 'security', e)
    case 'NetworkError':
      return new BleError(msg, 'disconnected', e)
    case 'NotSupportedError':
    case 'InvalidStateError':
      return new BleError(msg, 'gatt', e)
    default:
      return new BleError(msg, 'gatt', e)
  }
}
