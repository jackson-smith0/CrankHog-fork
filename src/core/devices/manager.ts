// DeviceManager: one device per role. Owns the connect → probe → attach
// lifecycle, keeps connections alive with backoff reconnects, reads Device
// Information and battery level, and forwards packet captures.
import { BleError, type BlePeripheral, type BleTransport, type GattSession, queuedSession } from '../ble/transport'
import { ALL_OPTIONAL_SERVICES, CHAR, SERVICE } from '../ble/uuids'
import type { SensorHub } from '../sensors/hub'
import type { Clock } from '../time/clock'
import {
  type CaptureEntry,
  type Driver,
  type DriverContext,
  type DriverFactory,
  type TrainerDriver,
  isTrainerDriver,
  sourceIdFor,
} from './driver'
import type { ConnectionState, DeviceInfo, DeviceRole, DriverKind } from './types'

export interface ManagedDevice {
  role: DeviceRole
  name: string
  peripheralId: string
  chooserId: string
  state: ConnectionState
  drivers: DriverKind[]
  info: DeviceInfo
  battery?: number
  lastError?: string
  reconnects: number
  connectedAt?: number
}

export type DeviceEvent =
  | { type: 'connected'; role: DeviceRole; device: ManagedDevice }
  | { type: 'reconnected'; role: DeviceRole; device: ManagedDevice }
  | { type: 'disconnected'; role: DeviceRole; willRetry: boolean }
  | { type: 'warning'; role: DeviceRole; message: string }

/** Filters used to populate the chooser for each role. */
export const ROLE_FILTERS: Record<DeviceRole, { services: string[]; namePrefixes?: string[] }> = {
  trainer: { services: [SERVICE.fitnessMachine, SERVICE.cyclingPower], namePrefixes: ['KICKR', 'Wahoo KICKR'] },
  hr: { services: [SERVICE.heartRate] },
  power: { services: [SERVICE.cyclingPower] },
  cadence: { services: [SERVICE.cyclingSpeedCadence] },
  coreTemp: { services: [SERVICE.coreTemp] },
  smo2: { services: [SERVICE.moxy] },
  fan: { services: [SERVICE.wahooHeadwind, SERVICE.wahooHeadwindAlt], namePrefixes: ['HEADWIND'] },
  shifter: { services: [SERVICE.zwiftRide, SERVICE.zwiftRideShort], namePrefixes: ['Zwift Click', 'Zwift Ride', 'Zwift Play'] },
}

const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000]
/**
 * A Zwift Click sleeps when it's left alone and wakes on a press: try again
 * often, so the press after a long ERG block finds it back within a couple of
 * seconds rather than fifteen. A failed attempt on a sleeping Click costs
 * nothing but a little radio time.
 */
const ROLE_BACKOFF_MS: Partial<Record<DeviceRole, readonly number[]>> = {
  shifter: [500, 1000, 2000],
}

/** How long a rediscover scan looks for a device before giving up. */
export const REDISCOVER_SCAN_MS = 15_000

interface Slot {
  device: ManagedDevice
  peripheral: BlePeripheral
  drivers: Driver[]
  offDisconnect: () => void
  retryTimer: (() => void) | null
  wanted: boolean
  batteryTimer: (() => void) | null
  /** An attempt to (re)connect is under way. */
  establishing: boolean
  /** When the link last dropped, while it's reconnecting. */
  droppedAt: number | null
}

export interface DeviceManagerOptions {
  transport: BleTransport
  hub: SensorHub
  clock: Clock
  driverFactory: DriverFactory
  onCapture?: (entry: CaptureEntry) => void
}

export class DeviceManager {
  private readonly slots = new Map<DeviceRole, Slot>()
  private readonly listeners = new Set<(devices: ManagedDevice[]) => void>()
  private readonly eventListeners = new Set<(e: DeviceEvent) => void>()

  constructor(private readonly opts: DeviceManagerOptions) {}

  get transportKind(): BleTransport['kind'] {
    return this.opts.transport.kind
  }

  list(): ManagedDevice[] {
    return [...this.slots.values()].map((s) => ({ ...s.device }))
  }

  get(role: DeviceRole): ManagedDevice | undefined {
    const d = this.slots.get(role)?.device
    return d ? { ...d } : undefined
  }

  /** The connected trainer's control driver, if any. */
  trainer(): TrainerDriver | null {
    const slot = this.slots.get('trainer')
    if (!slot || slot.device.state !== 'connected') return null
    return slot.drivers.find(isTrainerDriver) ?? null
  }

  drivers(role: DeviceRole): Driver[] {
    return this.slots.get(role)?.drivers ?? []
  }

  subscribe(listener: (devices: ManagedDevice[]) => void): () => void {
    this.listeners.add(listener)
    listener(this.list())
    return () => this.listeners.delete(listener)
  }

  onEvent(listener: (e: DeviceEvent) => void): () => void {
    this.eventListeners.add(listener)
    return () => this.eventListeners.delete(listener)
  }

  /**
   * Opens the chooser for `role` (auto-picking `preferredChooserId` when the
   * platform sees it), connects and attaches drivers. Replaces any device
   * already in that role.
   */
  async connect(role: DeviceRole, opts: { preferredChooserId?: string } = {}): Promise<ManagedDevice> {
    const filters = ROLE_FILTERS[role]
    const peripheral = await this.opts.transport.acquire({
      role,
      filterServices: filters.services,
      namePrefixes: filters.namePrefixes,
      optionalServices: ALL_OPTIONAL_SERVICES,
      preferredChooserId: opts.preferredChooserId,
    })

    this.disconnect(role)
    const slot: Slot = {
      device: {
        role,
        name: peripheral.name || 'Unknown device',
        peripheralId: peripheral.id,
        chooserId: peripheral.chooserId,
        state: 'connecting',
        drivers: [],
        info: {},
        reconnects: 0,
      },
      peripheral,
      drivers: [],
      offDisconnect: () => undefined,
      retryTimer: null,
      wanted: true,
      batteryTimer: null,
      establishing: false,
      droppedAt: null,
    }
    this.slots.set(role, slot)
    this.changed()

    slot.offDisconnect = peripheral.onDisconnect(() => this.handleDrop(role, slot))
    try {
      await this.establish(slot)
    } catch (e) {
      slot.device.state = 'failed'
      slot.device.lastError = errorMessage(e)
      this.changed()
      throw e
    }
    this.emit({ type: 'connected', role, device: { ...slot.device } })
    return { ...slot.device }
  }

  /** Deliberately disconnect (no auto-reconnect). */
  disconnect(role: DeviceRole): void {
    const slot = this.slots.get(role)
    if (!slot) return
    slot.wanted = false
    slot.retryTimer?.()
    slot.batteryTimer?.()
    slot.offDisconnect()
    for (const d of slot.drivers) d.detach()
    for (const d of slot.drivers) this.opts.hub.removeSource(sourceIdFor(role, d.kind))
    try {
      slot.peripheral.disconnect()
    } catch {
      // already gone
    }
    this.slots.delete(role)
    this.changed()
  }

  disconnectAll(): void {
    for (const role of [...this.slots.keys()]) this.disconnect(role)
  }

  /** Roles whose device dropped and has been reconnecting for at least `forMs`, longest first. */
  lostFor(forMs: number): DeviceRole[] {
    const now = this.opts.clock.now()
    return [...this.slots.values()]
      .filter((s) => s.wanted && s.device.state === 'reconnecting' && s.droppedAt !== null && now - s.droppedAt >= forMs)
      .sort((a, b) => a.droppedAt! - b.droppedAt!)
      .map((s) => s.device.role)
  }

  /** Whether the transport can look for a lost device quietly (Electron). */
  get canRediscover(): boolean {
    return typeof this.opts.transport.rediscover === 'function'
  }

  /**
   * Looks for a device that dropped and hasn't come back: the platform can
   * forget a device it hasn't heard from in a few minutes (Chromium does, a
   * Zwift Click asleep through a long block), and after that retrying the old
   * link never works however often it's tried. A quiet scan finds it again
   * without a chooser; then it reconnects at once. True when it's back.
   */
  async rediscover(role: DeviceRole, scanMs = REDISCOVER_SCAN_MS): Promise<boolean> {
    const transport = this.opts.transport
    const slot = this.slots.get(role)
    if (!transport.rediscover || !slot || !this.stillLost(role, slot)) return false
    const filters = ROLE_FILTERS[role]
    const peripheral = await transport.rediscover({
      role,
      filterServices: filters.services,
      namePrefixes: filters.namePrefixes,
      optionalServices: ALL_OPTIONAL_SERVICES,
      preferredChooserId: slot.device.chooserId,
      scanMs,
    })
    // an attempt that started during the scan may already be bringing it back on the old link
    if (!peripheral || !this.stillLost(role, slot) || slot.establishing) return false
    slot.retryTimer?.()
    slot.retryTimer = null
    slot.offDisconnect()
    if (peripheral !== slot.peripheral) {
      try {
        slot.peripheral.disconnect()
      } catch {
        // already gone
      }
    }
    slot.peripheral = peripheral
    slot.offDisconnect = peripheral.onDisconnect(() => this.handleDrop(role, slot))
    return this.attempt(role, slot, 0)
  }

  // ---- internals ----------------------------------------------------------

  private stillLost(role: DeviceRole, slot: Slot): boolean {
    return this.slots.get(role) === slot && slot.wanted && slot.device.state === 'reconnecting'
  }

  private async establish(slot: Slot): Promise<void> {
    const raw = await slot.peripheral.connect()
    const session = queuedSession(raw)
    const drivers = await this.opts.driverFactory(session, slot.device.role)
    if (drivers.length === 0) {
      throw new BleError(`No supported protocol found on ${slot.device.name} for ${slot.device.role}`, 'not-found')
    }
    for (const old of slot.drivers) old.detach()
    slot.drivers = drivers
    for (const d of drivers) await d.attach(session, this.contextFor(slot, d))
    slot.device.drivers = drivers.map((d) => d.kind)
    slot.device.state = 'connected'
    slot.device.connectedAt = this.opts.clock.now()
    slot.device.lastError = undefined
    slot.droppedAt = null
    this.changed()
    void this.readInfo(slot, session)
    this.startBattery(slot, session)
  }

  private handleDrop(role: DeviceRole, slot: Slot): void {
    if (this.slots.get(role) !== slot || !slot.wanted) return
    for (const d of slot.drivers) d.detach()
    slot.batteryTimer?.()
    slot.retryTimer?.()
    slot.retryTimer = null
    if (slot.device.state !== 'reconnecting') slot.droppedAt = this.opts.clock.now()
    slot.device.state = 'reconnecting'
    this.changed()
    this.emit({ type: 'disconnected', role, willRetry: true })
    this.scheduleRetry(role, slot, 0)
  }

  /** A driver found the link dead while the platform still says connected: drop it and reconnect. */
  private linkLost(slot: Slot, reason: string): void {
    const role = slot.device.role
    if (this.slots.get(role) !== slot || !slot.wanted || slot.device.state !== 'connected') return
    try {
      slot.peripheral.disconnect()
    } catch {
      // already gone
    }
    this.handleDrop(role, slot)
    slot.device.lastError = reason
    this.changed()
  }

  private scheduleRetry(role: DeviceRole, slot: Slot, attempt: number): void {
    const backoff = ROLE_BACKOFF_MS[role] ?? BACKOFF_MS
    const delay = backoff[Math.min(attempt, backoff.length - 1)]!
    slot.retryTimer = this.opts.clock.after(delay, () => {
      slot.retryTimer = null
      if (this.slots.get(role) !== slot || !slot.wanted || slot.establishing) return
      void this.attempt(role, slot, attempt)
    })
  }

  /** One try at bringing a dropped device back; on failure the next is scheduled. */
  private async attempt(role: DeviceRole, slot: Slot, attempt: number): Promise<boolean> {
    slot.establishing = true
    try {
      await this.establish(slot)
    } catch (e) {
      if (this.slots.get(role) !== slot || !slot.wanted) return false
      slot.device.lastError = errorMessage(e)
      slot.device.state = 'reconnecting'
      this.changed()
      this.scheduleRetry(role, slot, attempt + 1)
      return false
    } finally {
      slot.establishing = false
    }
    slot.device.reconnects++
    this.changed()
    this.emit({ type: 'reconnected', role, device: { ...slot.device } })
    return true
  }

  private contextFor(slot: Slot, driver: Driver): DriverContext {
    const sourceId = sourceIdFor(slot.device.role, driver.kind)
    const { hub, clock, onCapture } = this.opts
    return {
      sourceId,
      now: () => clock.now(),
      emit: (metric, value, tMono) => hub.ingest({ metric, value, tMono: tMono ?? clock.now(), sourceId }),
      emitRr: (rrMs, tMono) => hub.ingestRr({ rrMs, tMono: tMono ?? clock.now(), sourceId }),
      capture: (entry) => onCapture?.({ ...entry, tMono: clock.now(), sourceId }),
      warn: (message) => this.emit({ type: 'warning', role: slot.device.role, message }),
      every: (ms, fn) => clock.every(ms, fn),
      lost: (reason) => this.linkLost(slot, reason),
    }
  }

  private async readInfo(slot: Slot, session: GattSession): Promise<void> {
    try {
      const services = await session.services()
      if (!services.includes(SERVICE.deviceInformation)) return
      const chars = await session.characteristics(SERVICE.deviceInformation)
      const read = async (c: string) => (chars.includes(c) ? decode(await session.read(SERVICE.deviceInformation, c)) : undefined)
      slot.device.info = {
        manufacturer: await read(CHAR.manufacturerName),
        model: await read(CHAR.modelNumber),
        hardware: await read(CHAR.hardwareRevision),
        firmware: await read(CHAR.firmwareRevision),
        software: await read(CHAR.softwareRevision),
      }
      this.changed()
    } catch {
      // Device Information is best-effort
    }
  }

  private startBattery(slot: Slot, session: GattSession): void {
    const poll = async () => {
      try {
        const services = await session.services()
        if (!services.includes(SERVICE.battery)) return false
        const dv = await session.read(SERVICE.battery, CHAR.batteryLevel)
        if (dv.byteLength >= 1) {
          slot.device.battery = dv.getUint8(0)
          this.changed()
        }
        return true
      } catch {
        return false
      }
    }
    void poll().then((has) => {
      if (has) slot.batteryTimer = this.opts.clock.every(5 * 60_000, () => void poll())
    })
  }

  private changed(): void {
    const list = this.list()
    for (const l of this.listeners) l(list)
  }

  private emit(e: DeviceEvent): void {
    for (const l of this.eventListeners) l(e)
  }
}

function decode(dv: DataView): string {
  return new TextDecoder('utf-8').decode(dv).replace(/\0+$/, '').trim()
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

