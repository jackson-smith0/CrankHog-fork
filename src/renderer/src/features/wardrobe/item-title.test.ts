import { describe, expect, it } from 'vitest'
import { itemById, type WardrobeItem } from '@core/wardrobe'
import { itemTitle } from './item-title'

const title = (id: string) => itemTitle(itemById(id) as WardrobeItem)

describe('itemTitle', () => {
  it('names an item so it reads on its own', () => {
    expect(title('jersey.plain-red')).toBe('Red jersey')
    expect(title('pants.plain-grey')).toBe('Grey bibs')
    expect(title('helmet.aero')).toBe('Aero helmet')
    expect(title('bike.aero')).toBe('Aero bike')
    expect(title('helmet.crested')).toBe('Centurion helm')
    expect(title('jersey.cuirass')).toBe('Breastplate and cape')
    expect(title('bike.chariot')).toBe('War chariot')
    expect(title('jersey.hoops')).toBe('Hoops jersey')
  })
})
