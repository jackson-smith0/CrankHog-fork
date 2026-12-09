import { describe, expect, it } from 'vitest'
import { itemById, type JerseyLook } from '@core/wardrobe'
import { jerseyPatternAt, regionOf } from './kit-paint'

const jersey = (id: string) => itemById(id)!.look as JerseyLook

describe('regionOf', () => {
  it('keeps today’s regions for bibs', () => {
    expect(regionOf('calf_l', 0.3)).toBe('skin')
    expect(regionOf('calf_l', 0.15)).toBe('socks')
    expect(regionOf('thigh_l', 0.7)).toBe('shorts')
    expect(regionOf('spine_02', 1.2)).toBe('jersey')
    expect(regionOf('foot_l', 0.05)).toBe('shoes')
  })

  it('takes tights and warmers down the calf, and knickers over long socks', () => {
    expect(regionOf('calf_l', 0.3, 'tights')).toBe('shorts')
    expect(regionOf('calf_l', 0.4, 'warmers')).toBe('shorts')
    expect(regionOf('calf_l', 0.3, 'warmers')).toBe('skin')
    expect(regionOf('calf_l', 0.5, 'knickers')).toBe('shorts')
    expect(regionOf('calf_l', 0.3, 'knickers')).toBe('socks')
  })

  it('leaves the legs bare under a tunic', () => {
    expect(regionOf('thigh_l', 0.8, 'greaves')).toBe('shorts')
    expect(regionOf('thigh_l', 0.6, 'greaves')).toBe('skin')
    expect(regionOf('calf_l', 0.3, 'greaves')).toBe('skin')
  })
})

describe('jerseyPatternAt', () => {
  it('is the base everywhere on a plain jersey', () => {
    for (const y of [1.0, 1.2, 1.4]) expect(jerseyPatternAt({ x: 0.05, y, z: 0.1 }, jersey('jersey.plain'))).toBe(0)
  })

  it('alternates hoops a step apart, round the body and down the sleeves', () => {
    const hoops = jersey('jersey.hoops')
    const a = jerseyPatternAt({ x: 0, y: 1.0, z: 0.1 }, hoops)
    expect(jerseyPatternAt({ x: 0, y: 1.07, z: 0.1 }, hoops)).toBe(1 - a)
    expect(jerseyPatternAt({ x: 0, y: 1.14, z: 0.1 }, hoops)).toBe(a)
    expect(jerseyPatternAt({ x: 0.25, y: 1.45, z: 0 }, hoops)).not.toBe(jerseyPatternAt({ x: 0.32, y: 1.45, z: 0 }, hoops))
  })

  it('puts the four track lines in order round the chest', () => {
    const lanes = jersey('jersey.lanes')
    expect([1.37, 1.335, 1.3, 1.265].map((y) => jerseyPatternAt({ x: 0, y, z: 0.1 }, lanes))).toEqual([1, 2, 3, 4])
    expect(jerseyPatternAt({ x: 0, y: 1.1, z: 0.1 }, lanes)).toBe(0)
  })

  it('leaves the arms bare under a breastplate', () => {
    expect(jerseyPatternAt({ x: 0.4, y: 1.45, z: 0 }, jersey('jersey.cuirass'))).toBe(5)
  })
})
