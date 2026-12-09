import type { WardrobeItem } from '@core/wardrobe'

/** An item's name as it reads on its own: "Red jersey", "Aero helmet", "Steel classic bike". */
export function itemTitle(i: WardrobeItem): string {
  if (i.swatch) return `${i.name} ${i.slot === 'jersey' ? 'jersey' : 'bibs'}`
  if (i.slot === 'helmet' && !/helm/i.test(i.name)) return `${i.name} helmet`
  if (i.slot === 'jersey' && !/jersey|breastplate/i.test(i.name)) return `${i.name} jersey`
  if (i.slot === 'bike' && !/bike|chariot/i.test(i.name)) return `${i.name} bike`
  return i.name
}
