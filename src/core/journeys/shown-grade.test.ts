import { describe, expect, it } from 'vitest'
import { shownGrade } from './shown-grade'

const on = { gradePct: 6.3, terrain: 'real', scenery: false } as const

describe('shownGrade', () => {
  it("shows the journey's grade and road while the trainer isn't on a slope", () => {
    expect(shownGrade(on, null)).toEqual({ gradePct: 6.3, road: true })
  })

  it("shows the trainer's slope when it is on one, whatever the journey's road does", () => {
    expect(shownGrade(on, 3)).toEqual({ gradePct: 3, road: false })
    expect(shownGrade(on, -0.7)).toEqual({ gradePct: -0.7, road: false })
    expect(shownGrade({ ...on, scenery: true }, 0)).toEqual({ gradePct: 0, road: false })
  })

  it('shows no grade for scenery, and a flat one for flat terrain, without the road ahead', () => {
    expect(shownGrade({ ...on, scenery: true }, null)).toEqual({ gradePct: null, road: false })
    expect(shownGrade({ gradePct: 0, terrain: 'flat', scenery: false }, null)).toEqual({ gradePct: 0, road: false })
  })
})
