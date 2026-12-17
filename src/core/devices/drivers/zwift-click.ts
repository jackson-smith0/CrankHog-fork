// Zwift Click shifter (v1 puck or one v2 pod). It controls nothing: it says
// "the rider pressed +" or "−", and the ride decides what that means
// (runtime/shifter.ts). The protocol is in ble/codecs/zwift-click.ts.
//
// Keeping it for the whole ride: a Click left alone (a long ERG block) used to
// drop off, and the rider had to go to the computer for it. While it says
// nothing, the driver says RideOn again every KEEPALIVE_MS, so the link always
// carries traffic and a Click that went quiet is asked to talk again. A Click
// that has been seen answering those but then stays silent past
// SILENT_LIMIT_MS is taken for gone though the platform still says connected,
// and handed back to the manager to reconnect (ctx.lost). One that never
// answers a repeat is never judged by its silence: some firmware may not echo.
import { encodeZwiftHandshake, isZwiftRideOn, parseZwiftFrame, shiftFor, type ShiftDirection, type ZwiftButton } from '../../ble/codecs'
import { toHex, type GattSession } from '../../ble/transport'
import { CHAR, SERVICE } from '../../ble/uuids'
import type { DriverContext, ShifterDriver, ShifterPress } from '../driver'

/** How long the Click may say nothing before the driver says RideOn again. */
export const KEEPALIVE_MS = 15_000
/** Silence, after it has answered a keepalive, that means the link is gone. */
export const SILENT_LIMIT_MS = 4 * KEEPALIVE_MS

export class ZwiftClickDriver implements ShifterDriver {
  readonly kind = 'zwift-click' as const
  readonly role = 'shifter' as const
  private session: GattSession | null = null
  private ctx: DriverContext | null = null
  private unsubs: (() => Promise<void>)[] = []
  private held = new Set<ZwiftButton>()
  private readonly listeners = new Set<(p: ShifterPress) => void>()
  /** Set once the Click answers the handshake. */
  answered = false
  /** Set once it answers a repeated handshake: only then does its silence count. */
  answersKeepalive = false
  private lastHeard = 0
  private lastSent = 0
  private keepaliveSent = false
  private stopKeepalive: (() => void) | null = null
  battery: number | null = null

  /** The service its characteristics live under: the long Zwift one, or FC82 on newer firmware. */
  constructor(private readonly service: string = SERVICE.zwiftRide) {}

  async attach(session: GattSession, ctx: DriverContext): Promise<void> {
    this.session = session
    this.ctx = ctx
    this.held.clear()
    this.answered = false
    this.answersKeepalive = false
    this.keepaliveSent = false
    this.lastHeard = ctx.now()
    this.lastSent = this.lastHeard
    const s = this.service
    const chars = await session.characteristics(s)
    if (!chars.includes(CHAR.zwiftAsync) || !chars.includes(CHAR.zwiftSyncRx)) {
      throw new Error(`Zwift Click: unexpected characteristics ${chars.join(', ') || 'none'}`)
    }
    this.unsubs.push(await session.subscribe(s, CHAR.zwiftAsync, (dv) => this.onAsync(dv)))
    try {
      this.unsubs.push(
        await session.subscribe(s, CHAR.zwiftSyncTx, (dv) => {
          ctx.capture({ dir: 'rx', service: s, characteristic: CHAR.zwiftSyncTx, hex: toHex(dv) })
          this.heard()
          if (isZwiftRideOn(dv)) this.onRideOn()
        }),
      )
    } catch (e) {
      // the echo is only a courtesy: the buttons come on Async either way
      ctx.warn(`Zwift Click: no handshake reply channel (${String(e)})`)
    }
    await this.write(encodeZwiftHandshake(true))
    this.stopKeepalive?.()
    this.stopKeepalive = ctx.every(KEEPALIVE_MS / 3, () => this.tick())
  }

  detach(): void {
    this.stopKeepalive?.()
    this.stopKeepalive = null
    for (const u of this.unsubs) void u().catch(() => undefined)
    this.unsubs = []
    this.session = null
    this.held.clear()
  }

  onPress(listener: (p: ShifterPress) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private onAsync(dv: DataView): void {
    const ctx = this.ctx
    ctx?.capture({ dir: 'rx', service: this.service, characteristic: CHAR.zwiftAsync, hex: toHex(dv) })
    this.heard()
    const frame = parseZwiftFrame(dv)
    if (!frame) return
    if (frame.kind === 'rideOn') this.onRideOn()
    else if (frame.kind === 'battery') this.battery = frame.pct
    else if (frame.kind === 'buttons') {
      // the Click repeats a frame several times a press: act on a button going down only
      const now = new Set(frame.pressed)
      for (const b of now) {
        if (this.held.has(b)) continue
        const direction: ShiftDirection | null = shiftFor(b)
        const press: ShifterPress = { button: b, direction, t: ctx?.now() ?? 0 }
        for (const l of this.listeners) l(press)
      }
      this.held = now
    }
  }

  private heard(): void {
    if (this.ctx) this.lastHeard = this.ctx.now()
  }

  private onRideOn(): void {
    this.answered = true
    if (this.keepaliveSent) this.answersKeepalive = true
  }

  /** Runs a few times a keepalive period: says RideOn after a quiet spell, and calls a silent link lost. */
  private tick(): void {
    const ctx = this.ctx
    if (!ctx || !this.session) return
    const quietFor = ctx.now() - this.lastHeard
    if (this.answersKeepalive && quietFor >= SILENT_LIMIT_MS) {
      this.stopKeepalive?.()
      this.stopKeepalive = null
      ctx.lost(`Zwift Click: nothing heard for ${Math.round(quietFor / 1000)} s`)
      return
    }
    if (quietFor < KEEPALIVE_MS || ctx.now() - this.lastSent < KEEPALIVE_MS) return
    this.keepaliveSent = true
    this.lastSent = ctx.now()
    this.write(encodeZwiftHandshake(true)).catch((e: unknown) => {
      // a write the link can't carry: the platform's drop event usually follows, and lost() is a no-op after it
      if (this.ctx === ctx && this.session) ctx.lost(`Zwift Click: keepalive failed (${String(e)})`)
    })
  }

  private async write(bytes: Uint8Array): Promise<void> {
    const session = this.session
    if (!session) return
    this.ctx?.capture({ dir: 'tx', service: this.service, characteristic: CHAR.zwiftSyncRx, hex: toHex(bytes) })
    try {
      await session.write(this.service, CHAR.zwiftSyncRx, bytes, { withResponse: false })
    } catch {
      await session.write(this.service, CHAR.zwiftSyncRx, bytes, { withResponse: true })
    }
  }
}
