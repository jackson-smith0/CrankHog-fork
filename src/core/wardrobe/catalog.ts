import { EARLY_COLOURS } from './colours'
import { ACCENT, type LookOf, type Slot } from './look'
import type { Unlock } from './unlock'

// Everything there is to wear. Free items first in each slot; the first free
// one is today's look. The Roman set (one piece per slot) is behind the one
// secret and stays unlisted until it's found.

export interface WardrobeItem<S extends Slot = Slot> {
  /** `<slot>.<name>`; kept forever once shipped, because outfits store it. */
  id: string
  slot: S
  name: string
  look: LookOf<S>
  unlock: Unlock
  /** One of the early plain colours, shown as a swatch rather than a card. */
  swatch?: true
}

type AnyItem = { [S in Slot]: WardrobeItem<S> }[Slot]

const FREE: Unlock = { kind: 'free' }
const SPQR: Unlock = { kind: 'secret', id: 'spqr' }
const BRONZE = '#b8862b'
const ROMAN_RED = '#a8212b'

const item = <S extends Slot>(slot: S, name: string, label: string, look: LookOf<S>, unlock: Unlock): WardrobeItem<S> => ({
  id: `${slot}.${name}`,
  slot,
  name: label,
  look,
  unlock,
})

const helmets: WardrobeItem<'helmet'>[] = [
  // the Pixel Road rider's own helmet: white with a côte d'azur stripe
  item('helmet', 'road-white', 'Road, white', { shape: 'road', shell: '#f2f6fb', trim: '#77c3ff' }, FREE),
  item('helmet', 'road-black', 'Road, black', { shape: 'road', shell: '#1b1d22', trim: '#f3f3f0' }, FREE),
  item('helmet', 'aero', 'Aero', { shape: 'aero', shell: '#e8e8e4', trim: '#2456c9' }, { kind: 'hours', hours: 100 }),
  item('helmet', 'leather', 'Leather hairnet', { shape: 'leather', shell: '#6b3f22', trim: '#2a1a10' }, { kind: 'achievement', ids: ['ftp-test'] }),
  item('helmet', 'climber', "Climber's dots", { shape: 'road', shell: '#f5f3ec', trim: '#d7263d', dots: true }, { kind: 'month-goal', goal: 'climb' }),
  item('helmet', 'visor', 'Track visor', { shape: 'visor', shell: '#1b1d22', trim: '#3a8fd6' }, { kind: 'achievement', ids: ['wkg-4'] }),
  // a full-face bronze helm with an eye slot and nose guard, and a tall plume front to back
  item('helmet', 'crested', 'Centurion helm', { shape: 'crested', shell: BRONZE, trim: '#7a5a1e', crest: ROMAN_RED }, SPQR),
]

const jerseys: WardrobeItem<'jersey'>[] = [
  item('jersey', 'plain', 'Plain', { pattern: 'plain', base: ACCENT, trim: [] }, FREE),
  item('jersey', 'band', 'Club band', { pattern: 'band', base: '#f2f2ee', trim: [ACCENT] }, FREE),
  item('jersey', 'hoops', 'Hoops', { pattern: 'hoops', base: '#1b2a4a', trim: ['#f2c230'] }, { kind: 'distance', km: 1000 }),
  item('jersey', 'sash', 'Sash', { pattern: 'sash', base: '#f2f2ee', trim: ['#d7263d'] }, { kind: 'rides', count: 100 }),
  item('jersey', 'dots', 'Polka dot', { pattern: 'dots', base: '#f5f3ec', trim: ['#d7263d'] }, { kind: 'month-goal', goal: 'climb' }),
  // the velodrome's four lines, top to bottom: stayers', sprinters', measurement, côte d'azur
  item('jersey', 'lanes', 'Track lines', { pattern: 'lanes', base: '#f2f2ee', trim: ['#1e59cd', '#e0383b', '#13213c', '#77c3ff'] }, { kind: 'month-goal', goal: 'time' }),
  // trims: the sculpting's shadow, then its shine
  item('jersey', 'cuirass', 'Breastplate and cape', { pattern: 'cuirass', base: BRONZE, trim: ['#7a5a1e', '#e8c374'], cape: ROMAN_RED }, SPQR),
]

const pants: WardrobeItem<'pants'>[] = [
  item('pants', 'bibs-black', 'Bibs, black', { pattern: 'bibs', base: '#17191e', trim: '#17191e', socks: '#f1f1ee' }, FREE),
  item('pants', 'bibs-navy', 'Bibs, navy', { pattern: 'bibs', base: '#2e3a5c', trim: '#2e3a5c', socks: '#f1f1ee' }, FREE),
  item('pants', 'panel', 'Side panel', { pattern: 'panel', base: '#17191e', trim: '#d7263d', socks: '#f1f1ee' }, { kind: 'hours', hours: 50 }),
  item('pants', 'tights', 'Tights', { pattern: 'tights', base: '#17191e', trim: '#3a3d44', socks: '#17191e' }, { kind: 'distance', km: 2500 }),
  item('pants', 'knickers', 'Knickers and argyles', { pattern: 'knickers', base: '#6b4a2e', trim: '#d7263d', socks: '#1f9d55' }, { kind: 'achievement', ids: ['early-bird', 'night-owl'] }),
  item('pants', 'warmers', 'Knee warmers', { pattern: 'warmers', base: '#17191e', trim: '#17191e', socks: '#f1f1ee' }, { kind: 'solo', id: 'streak-7' }),
  // a red tunic under bronze shin guards, and leather sandal straps
  item('pants', 'greaves', 'Leg armour', { pattern: 'greaves', base: ROMAN_RED, trim: BRONZE, socks: '#6b3f22' }, SPQR),
]

const bikes: WardrobeItem<'bike'>[] = [
  item('bike', 'road', 'Road', { frame: 'road', colour: '#dfe5ee', trim: '#9aa6b8', wheels: 'spoked' }, FREE),
  item('bike', 'steel', 'Steel classic', { frame: 'steel', colour: '#2a5a8c', trim: '#c9ccd1', wheels: 'spoked' }, FREE),
  item('bike', 'aero', 'Aero', { frame: 'aero', colour: '#1b1d22', trim: '#d7263d', wheels: 'deep' }, { kind: 'distance', km: 5000 }),
  item('bike', 'track', 'Track', { frame: 'track', colour: '#f2f2ee', trim: '#1b1d22', wheels: 'deep' }, { kind: 'solo', id: 'journey' }),
  item('bike', 'tt', 'Time trial', { frame: 'tt', colour: '#1b1d22', trim: '#f2c230', wheels: 'disc' }, { kind: 'solo', id: 'workout-2h' }),
  item('bike', 'gravel', 'Gravel', { frame: 'gravel', colour: '#5d6232', trim: '#c9a227', wheels: 'spoked' }, { kind: 'solo', id: 'climb-2000' }),
  item('bike', 'chariot', 'War chariot', { frame: 'chariot', colour: '#3a2414', trim: BRONZE, wheels: 'spoked', spokes: ROMAN_RED }, SPQR),
]

const swatches = <S extends 'jersey' | 'pants'>(slot: S): WardrobeItem<S>[] =>
  EARLY_COLOURS.map(({ unlock, ...c }) => {
    const [name, colour] = c[slot]
    const look = (slot === 'jersey' ? { pattern: 'plain', base: colour, trim: [] } : { pattern: 'bibs', base: colour, trim: colour, socks: '#f1f1ee' }) as LookOf<S>
    return { ...item(slot, `plain-${name.toLowerCase()}`, name, look, unlock), swatch: true as const }
  })

export const CATALOG: readonly AnyItem[] = [...helmets, ...jerseys, ...swatches('jersey'), ...pants, ...swatches('pants'), ...bikes]

export function itemsFor<S extends Slot>(slot: S): WardrobeItem<S>[] {
  return CATALOG.filter((i): i is WardrobeItem<S> & AnyItem => i.slot === slot)
}

export function itemById(id: string): AnyItem | undefined {
  return CATALOG.find((i) => i.id === id)
}
