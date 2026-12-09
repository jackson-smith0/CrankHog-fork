import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { BikeLook } from '@core/wardrobe'
import { barCurve, dropsGrip, hasDrops } from './bikes'

const FRAMES: BikeLook['frame'][] = ['road', 'steel', 'aero', 'track', 'tt', 'gravel', 'chariot']
const bar = new THREE.Vector3(0, 1, 0.5)

describe('the bars', () => {
  it('has drops on every bike but the bullhorned track and TT bikes', () => {
    expect(FRAMES.filter((f) => !hasDrops(f))).toEqual(['track', 'tt'])
    expect(dropsGrip('track', 1, bar)).toBeNull()
    expect(dropsGrip('tt', -1, bar)).toBeNull()
  })

  it('puts a hand in the drops on the bar, flared out with a gravel bar', () => {
    for (const frame of FRAMES.filter(hasDrops)) {
      for (const sx of [-1, 1]) {
        const grip = dropsGrip(frame, sx, bar)!
        // the drop's bend, between its points at 12 and 14 cm below the clamp
        const [, , , bend, end] = barCurve(frame, sx, bar)
        const nearest = new THREE.Line3(bend!, end!).closestPointToPoint(grip, true, new THREE.Vector3())
        expect(grip.distanceTo(nearest), `${frame} ${sx}`).toBeLessThan(0.02)
        expect(Math.abs(grip.x - bend!.x), `${frame} ${sx}`).toBeLessThan(0.01)
      }
    }
  })
})
