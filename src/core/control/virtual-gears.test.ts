import { describe, expect, it } from 'vitest'
import { G } from '../physics/bike'
import {
  DEFAULT_START_GEAR,
  DEFAULT_WHEEL_CIRC_M,
  GEAR_COUNT,
  GEAR_RATIOS,
  clampGear,
  gearRatio,
  gearedGrade,
  initialGearState,
  observeDrivetrain,
  shiftGear,
  type GearedGradeInput,
} from './virtual-gears'

const base: GearedGradeInput = {
  roadGradePct: 0,
  gear: DEFAULT_START_GEAR,
  physRatio: gearRatio(DEFAULT_START_GEAR),
  fallbackRatio: gearRatio(DEFAULT_START_GEAR),
  speedMps: 8,
  massKg: 83.5,
  crr: 0.0033,
  cwKgPerM: 0.214,
  limitPct: 20,
}

/** Trainer power at its speed for a grade, by the FTMS model. */
const trainerPower = (gradePct: number, v: number, i: GearedGradeInput) => v * (i.massKg * G * (i.crr + gradePct / 100) + i.cwKgPerM * v * v)

describe('gear table', () => {
  it('has 24 gears, rising, from 0.75 to 5.5', () => {
    expect(GEAR_RATIOS).toHaveLength(GEAR_COUNT)
    expect(GEAR_RATIOS[0]).toBe(0.75)
    expect(GEAR_RATIOS.at(-1)).toBe(5.5)
    for (let i = 1; i < GEAR_RATIOS.length; i++) expect(GEAR_RATIOS[i]!).toBeGreaterThan(GEAR_RATIOS[i - 1]!)
  })

  it('starts about 2 to 1: 22 km/h at 90 rpm', () => {
    const kmh = (90 / 60) * gearRatio(DEFAULT_START_GEAR) * DEFAULT_WHEEL_CIRC_M * 3.6
    expect(kmh).toBeGreaterThan(21)
    expect(kmh).toBeLessThan(23)
  })

  it('clamps gears to 1..24', () => {
    expect(clampGear(0)).toBe(1)
    expect(clampGear(99)).toBe(GEAR_COUNT)
    expect(clampGear(Number.NaN)).toBe(DEFAULT_START_GEAR)
  })
})

describe('shiftGear', () => {
  it('moves one gear and stops at either end', () => {
    expect(shiftGear(initialGearState(5), 1).gear).toBe(6)
    expect(shiftGear(initialGearState(5), -1).gear).toBe(4)
    const top = initialGearState(GEAR_COUNT)
    expect(shiftGear(top, 1)).toBe(top)
    const bottom = initialGearState(1)
    expect(shiftGear(bottom, -1)).toBe(bottom)
  })
})

describe('observeDrivetrain', () => {
  const reading = (now: number, cadenceRpm: number | null, speedMps: number | null) => ({ now, cadenceRpm, speedMps, wheelCircM: DEFAULT_WHEEL_CIRC_M })
  // 34×14 on a 2.105 m wheel at 90 rpm
  const phys = 34 / 14
  const v90 = (90 / 60) * phys * DEFAULT_WHEEL_CIRC_M

  it('takes the first good reading as the physical gear', () => {
    const s = observeDrivetrain(initialGearState(), reading(0, 90, v90))
    expect(s.physRatio).toBeCloseTo(phys, 6)
  })

  it('ignores low cadence, a stop, missing readings and glitches', () => {
    const s0 = initialGearState()
    expect(observeDrivetrain(s0, reading(0, 10, 2))).toBe(s0)
    expect(observeDrivetrain(s0, reading(0, 90, 0))).toBe(s0)
    expect(observeDrivetrain(s0, reading(0, null, v90))).toBe(s0)
    expect(observeDrivetrain(s0, reading(0, 90, null))).toBe(s0)
    expect(observeDrivetrain(s0, reading(0, 90, 60))).toBe(s0)
  })

  it('follows a change slowly, so cadence noise does not move the load', () => {
    let s = observeDrivetrain(initialGearState(), reading(0, 90, v90))
    s = observeDrivetrain(s, reading(1000, 90, v90 * 1.2))
    expect(s.physRatio!).toBeGreaterThan(phys)
    expect(s.physRatio!).toBeLessThan(phys * 1.05)
    for (let t = 2000; t <= 60_000; t += 1000) s = observeDrivetrain(s, reading(t, 90, v90 * 1.2))
    expect(s.physRatio!).toBeCloseTo(phys * 1.2, 3)
  })

  it('keeps the gear the rider is in', () => {
    const s = observeDrivetrain(initialGearState(7), reading(0, 90, v90))
    expect(s.gear).toBe(7)
  })
})

describe('gearedGrade', () => {
  it('sends the road grade when the virtual gear matches the physical one', () => {
    expect(gearedGrade({ ...base, roadGradePct: 0 })).toBeCloseTo(0, 9)
    expect(gearedGrade({ ...base, roadGradePct: 6 })).toBeCloseTo(6, 9)
    expect(gearedGrade({ ...base, roadGradePct: -3 })).toBeCloseTo(-3, 9)
  })

  it('is steeper in a harder gear and gentler in an easier one', () => {
    const neutral = gearedGrade({ ...base, roadGradePct: 4 })
    expect(gearedGrade({ ...base, roadGradePct: 4, gear: DEFAULT_START_GEAR + 3 })).toBeGreaterThan(neutral)
    expect(gearedGrade({ ...base, roadGradePct: 4, gear: DEFAULT_START_GEAR - 3 })).toBeLessThan(neutral)
  })

  it("makes the trainer's power at its speed the road's power at the virtual speed", () => {
    const i = { ...base, roadGradePct: 3, gear: DEFAULT_START_GEAR + 2, limitPct: 100 }
    const k = gearRatio(i.gear) / i.physRatio!
    const road = trainerPower(3, k * i.speedMps!, i)
    expect(trainerPower(gearedGrade(i), i.speedMps!, i)).toBeCloseTo(road, 6)
  })

  it('adds drag that grows with the cube of the gear step', () => {
    const still = { ...base, speedMps: 0, limitPct: 100 }
    const moving = { ...base, speedMps: 10, limitPct: 100 }
    const up = DEFAULT_START_GEAR + 4
    const dragUp = gearedGrade({ ...moving, gear: up }) - gearedGrade({ ...still, gear: up })
    const k = gearRatio(up) / base.physRatio!
    expect(dragUp).toBeCloseTo(((base.cwKgPerM * 100 * (k ** 3 - 1)) / (base.massKg * G)) * 100, 6)
  })

  it('uses the start gear as the physical one before anything is measured', () => {
    expect(gearedGrade({ ...base, physRatio: null, roadGradePct: 5 })).toBeCloseTo(5, 9)
  })

  it('never goes past the limit either way', () => {
    expect(gearedGrade({ ...base, gear: GEAR_COUNT, roadGradePct: 15, speedMps: 12 })).toBe(20)
    expect(gearedGrade({ ...base, gear: GEAR_COUNT, roadGradePct: -30, speedMps: 0, limitPct: 10 })).toBe(-10)
  })
})
