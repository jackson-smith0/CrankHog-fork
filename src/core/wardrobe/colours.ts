import type { Unlock } from './unlock'

// The early colours: plain jerseys and bibs that come in the first weeks of
// riding, so a new rider has choices fast. Each reads on both the Night and
// Track day grounds, and none is pink (that's Sir Loin's).

/** One early colour for one slot. The id is kept forever once shipped, because outfits store it: never make it from the name. */
export interface EarlyColour {
  id: string
  name: string
  colour: string
}

/** The same steps for both slots: a jersey colour and a bib colour at each. */
export const EARLY_COLOURS: readonly { unlock: Unlock; jersey: EarlyColour; pants: EarlyColour }[] = [
  { unlock: { kind: 'rides', count: 1 }, jersey: { id: 'jersey.plain-red', name: 'Red', colour: '#d7263d' }, pants: { id: 'pants.plain-grey', name: 'Grey', colour: '#5b616b' } },
  { unlock: { kind: 'rides', count: 3 }, jersey: { id: 'jersey.plain-blue', name: 'Blue', colour: '#2456c9' }, pants: { id: 'pants.plain-white', name: 'White', colour: '#ecebe6' } },
  { unlock: { kind: 'hours', hours: 5 }, jersey: { id: 'jersey.plain-green', name: 'Green', colour: '#1f9d55' }, pants: { id: 'pants.plain-red', name: 'Red', colour: '#b8232f' } },
  { unlock: { kind: 'distance', km: 100 }, jersey: { id: 'jersey.plain-yellow', name: 'Yellow', colour: '#f2c230' }, pants: { id: 'pants.plain-blue', name: 'Blue', colour: '#23408e' } },
  { unlock: { kind: 'rides', count: 10 }, jersey: { id: 'jersey.plain-black', name: 'Black', colour: '#1b1d22' }, pants: { id: 'pants.plain-green', name: 'Green', colour: '#1d6b3f' } },
  { unlock: { kind: 'hours', hours: 10 }, jersey: { id: 'jersey.plain-white', name: 'White', colour: '#f2f2ee' }, pants: { id: 'pants.plain-brown', name: 'Brown', colour: '#6b4a2e' } },
  { unlock: { kind: 'distance', km: 250 }, jersey: { id: 'jersey.plain-orange', name: 'Orange', colour: '#ec7a1c' }, pants: { id: 'pants.plain-olive', name: 'Olive', colour: '#5d6232' } },
  { unlock: { kind: 'hours', hours: 20 }, jersey: { id: 'jersey.plain-purple', name: 'Purple', colour: '#6b3fb3' }, pants: { id: 'pants.plain-burgundy', name: 'Burgundy', colour: '#6e1f2e' } },
]
