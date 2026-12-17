import { describe, expect, it } from 'vitest'
import { dataView, fromHex, toHex, type GattSession } from '../../ble/transport'
import { CHAR, SERVICE } from '../../ble/uuids'
import { FakeClock } from '../../time/clock'
import type { DriverContext, ShifterPress } from '../driver'
import { KEEPALIVE_MS, SILENT_LIMIT_MS, ZwiftClickDriver } from './zwift-click'

function fakeSession() {
  const subs = new Map<string, (dv: DataView) => void>()
  const writes: string[] = []
  const session: GattSession = {
    services: async () => [SERVICE.zwiftRide],
    characteristics: async () => [CHAR.zwiftAsync, CHAR.zwiftSyncRx, CHAR.zwiftSyncTx],
    read: async () => new DataView(new ArrayBuffer(0)),
    write: async (_s, c, d) => void writes.push(`${c === CHAR.zwiftSyncRx ? 'rx' : c}: ${toHex(d)}`),
    subscribe: async (_s, c, l) => {
      subs.set(c, l)
      return async () => void subs.delete(c)
    },
  }
  const clock = new FakeClock()
  const lost: string[] = []
  const ctx: DriverContext = {
    sourceId: 'shifter:zwift-click',
    now: () => clock.now(),
    emit: () => undefined,
    emitRr: () => undefined,
    capture: () => undefined,
    warn: () => undefined,
    every: (ms, fn) => clock.every(ms, fn),
    lost: (reason) => void lost.push(reason),
  }
  const send = (c: string, hex: string) => subs.get(c)!(dataView(fromHex(hex)))
  return { session, ctx, writes, send, subs, clock, lost }
}

describe('ZwiftClickDriver', () => {
  it('says RideOn and hears the echo', async () => {
    const f = fakeSession()
    const d = new ZwiftClickDriver()
    await d.attach(f.session, f.ctx)
    expect(f.writes).toEqual(['rx: 52 69 64 65 4f 6e 02 03'])
    expect(d.answered).toBe(false)
    f.send(CHAR.zwiftSyncTx, '52 69 64 65 4f 6e 02 03')
    expect(d.answered).toBe(true)
  })

  it('shifts once a press, however often the Click repeats it', async () => {
    const f = fakeSession()
    const d = new ZwiftClickDriver()
    await d.attach(f.session, f.ctx)
    const got: ShifterPress[] = []
    d.onPress((p) => got.push(p))
    const plus = '23 08 ff df ff ff 0f'
    const idle = '23 08 ff ff ff ff 0f'
    for (const hex of [plus, plus, plus, idle, idle, plus, idle, '37 08 01 10 00', '37 08 01 10 01', '23 08 df ff ff ff 0f'])
      f.send(CHAR.zwiftAsync, hex)
    expect(got.map((p) => [p.button, p.direction])).toEqual([
      ['plus', 'up'],
      ['plus', 'up'],
      ['minus', 'down'],
      ['b', null],
    ])
  })

  it('writes with a response when the Click refuses one without', async () => {
    const f = fakeSession()
    const sent: string[] = []
    f.session.write = async (_s, _c, d, o) => {
      if (o?.withResponse === false) throw new Error('not supported')
      sent.push(toHex(d))
    }
    await new ZwiftClickDriver().attach(f.session, f.ctx)
    expect(sent).toEqual(['52 69 64 65 4f 6e 02 03'])
  })

  it('still hears the buttons with no reply channel', async () => {
    const f = fakeSession()
    const subscribe = f.session.subscribe
    f.session.subscribe = async (s, c, l) => {
      if (c === CHAR.zwiftSyncTx) throw new Error('no indicate')
      return subscribe(s, c, l)
    }
    const d = new ZwiftClickDriver()
    await d.attach(f.session, f.ctx)
    const got: string[] = []
    d.onPress((p) => got.push(p.button))
    f.send(CHAR.zwiftAsync, '23 08 ff df ff ff 0f')
    expect(got).toEqual(['plus'])
  })

  it('uses the short FC82 service where the Click puts it there', async () => {
    const f = fakeSession()
    const services: string[] = []
    const subscribe = f.session.subscribe
    f.session.subscribe = async (s, c, l) => (services.push(s), subscribe(s, c, l))
    await new ZwiftClickDriver(SERVICE.zwiftRideShort).attach(f.session, f.ctx)
    expect(new Set(services)).toEqual(new Set([SERVICE.zwiftRideShort]))
  })

  describe('keepalive', () => {
    const RIDE_ON = '52 69 64 65 4f 6e 02 03'
    const handshakes = (writes: string[]) => writes.filter((w) => w === `rx: ${RIDE_ON}`).length
    const flush = async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve()
    }

    it('says RideOn again whenever the Click has been quiet a while, and not while it talks', async () => {
      const f = fakeSession()
      await new ZwiftClickDriver().attach(f.session, f.ctx)
      expect(handshakes(f.writes)).toBe(1)
      // a press every few seconds keeps the link busy by itself
      for (let i = 0; i < 6; i++) {
        f.clock.advance(5000)
        f.send(CHAR.zwiftAsync, '23 08 ff ff ff ff 0f')
      }
      expect(handshakes(f.writes)).toBe(1)
      f.clock.advance(KEEPALIVE_MS)
      expect(handshakes(f.writes)).toBe(2)
      // once a period, not once a check
      f.clock.advance(KEEPALIVE_MS - 1)
      expect(handshakes(f.writes)).toBe(2)
      f.clock.advance(KEEPALIVE_MS)
      expect(handshakes(f.writes)).toBe(3)
    })

    it('never calls a Click lost for silence when it has not answered a repeat', async () => {
      const f = fakeSession()
      await new ZwiftClickDriver().attach(f.session, f.ctx)
      f.send(CHAR.zwiftSyncTx, RIDE_ON) // the first handshake's echo only
      f.clock.advance(10 * SILENT_LIMIT_MS)
      expect(f.lost).toEqual([])
      expect(handshakes(f.writes)).toBeGreaterThan(5)
    })

    it('calls a link lost once a Click that answers keepalives goes silent', async () => {
      const f = fakeSession()
      const d = new ZwiftClickDriver()
      await d.attach(f.session, f.ctx)
      f.clock.advance(KEEPALIVE_MS)
      f.send(CHAR.zwiftSyncTx, RIDE_ON)
      expect(d.answersKeepalive).toBe(true)
      f.clock.advance(SILENT_LIMIT_MS - 1000)
      expect(f.lost).toEqual([])
      f.clock.advance(5000)
      expect(f.lost).toHaveLength(1)
      // and only once
      f.clock.advance(SILENT_LIMIT_MS)
      expect(f.lost).toHaveLength(1)
    })

    it('calls a link lost when a keepalive cannot be written', async () => {
      const f = fakeSession()
      await new ZwiftClickDriver().attach(f.session, f.ctx)
      f.session.write = async () => {
        throw new Error('gone')
      }
      f.clock.advance(KEEPALIVE_MS)
      await flush()
      expect(f.lost).toHaveLength(1)
    })

    it('stops on detach', async () => {
      const f = fakeSession()
      const d = new ZwiftClickDriver()
      await d.attach(f.session, f.ctx)
      d.detach()
      f.clock.advance(10 * SILENT_LIMIT_MS)
      expect(handshakes(f.writes)).toBe(1)
      expect(f.lost).toEqual([])
    })
  })

  it('lets go of everything on detach', async () => {
    const f = fakeSession()
    const d = new ZwiftClickDriver()
    await d.attach(f.session, f.ctx)
    d.detach()
    await Promise.resolve()
    expect(f.subs.size).toBe(0)
  })
})
