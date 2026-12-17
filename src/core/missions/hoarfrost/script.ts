// Operation Hoarfrost as a ride: the running order (Jackson's, December 2026,
// about 3:35), the workout it rides, and every line of text put over the
// footage. Times are seconds on the workout's own clock (its timeline
// position), so a pause holds the mission too.
//
// 0:00 climb the ice wall (loops, two gusts, top out, summit hold)
// 1:00 stealth through the boar fuel depot (creep loops, then mount up, or the alarm if spotted)
// 1:40 escape on the sled (three sprints, the jump, the sunrise ridge)
// 3:16 the medal ceremony, 3:24 the reward

import type { Segment, Workout } from '../../workout/model'
import type { ClipId } from './footage'

export type SceneId = 'climb' | 'stealth' | 'escape' | 'medal' | 'reward'

export interface Scene {
  id: SceneId
  startS: number
  endS: number
  /** The lap it starts in the saved ride (the medal and the reward share one). */
  lap: string | null
}

export const SCENES: readonly Scene[] = [
  { id: 'climb', startS: 0, endS: 60, lap: 'Climb' },
  { id: 'stealth', startS: 60, endS: 100, lap: 'Stealth' },
  { id: 'escape', startS: 100, endS: 196, lap: 'Escape' },
  { id: 'medal', startS: 196, endS: 204, lap: 'Ceremony' },
  { id: 'reward', startS: 204, endS: 215, lap: null },
]

export const MISSION_S = SCENES.at(-1)!.endS

/** The laps the saved ride gets, in order: one a scene (the reward is the ceremony's). */
export const LAP_LABELS: readonly string[] = SCENES.flatMap((s) => (s.lap ? [s.lap] : []))

export function sceneAt(t: number): Scene {
  return SCENES.find((s) => t < s.endS) ?? SCENES.at(-1)!
}

/** The gusts on the climb: the workout's 115 % steps, and when their clip should start. */
export const GUSTS: readonly { atS: number; durationS: number }[] = [
  { atS: 16, durationS: 5 },
  { atS: 37, durationS: 5 },
]

/** The escape's sprints, all out. */
export const SPRINTS: readonly { atS: number; durationS: number }[] = [
  { atS: 112, durationS: 16 },
  { atS: 140, durationS: 16 },
  { atS: 168, durationS: 16 },
]

/** The crevasse jump's take-off, and the moment it lands on the ridge. */
export const JUMP_AT_S = 184
export const LANDED_AT_S = 192

/** Shares of FTP. The climb holds 80 to 95 % (under 80 % the axe slips), the stealth stays under 60 % or the boars hear. */
export const CLIMB_FTP = { value: 0.87, low: 0.8, high: 0.95 } as const
export const GUST_FTP = 1.15
export const STEALTH_QUIET_FTP = 0.6
export const SLED_FTP = 0.65
export const EASY_FTP = 0.45

/** The workout id: a built-in that never shows in the library, so a mission ride is known by it. */
export const HOARFROST_WORKOUT_ID = 'mission-hoarfrost'

/** What the mission rides: ERG on the climb and the sled, the rider's own effort in the stealth and the sprints. */
export function hoarfrostWorkout(): Workout {
  const climb = (durationS: number): Segment => ({ kind: 'steady', durationS, label: 'Climb', power: { unit: 'ftp', ...CLIMB_FTP } })
  const gust = (durationS: number): Segment => ({ kind: 'steady', durationS, label: 'Gust', power: { unit: 'ftp', value: GUST_FTP } })
  const sled = (durationS: number): Segment => ({ kind: 'steady', durationS, label: 'Sled', power: { unit: 'ftp', value: SLED_FTP } })
  const sprint = (durationS: number): Segment => ({ kind: 'maxeffort', durationS, label: 'Sprint' })
  const segments: Segment[] = [
    climb(16),
    gust(5),
    climb(16),
    gust(5),
    climb(18),
    { kind: 'freeride', durationS: 40, label: 'Stealth', flatRoad: true },
    sled(12),
    sprint(16),
    sled(12),
    sprint(16),
    sled(12),
    sprint(16),
    { kind: 'steady', durationS: 12, label: 'Jump', power: { unit: 'ftp', value: SLED_FTP } },
    { kind: 'steady', durationS: 19, label: 'Ceremony', power: { unit: 'ftp', value: EASY_FTP } },
  ]
  return {
    id: HOARFROST_WORKOUT_ID,
    name: 'Operation Hoarfrost',
    author: 'CrankHog',
    description: 'Climb the north face, slip past the depot, outrun the boars.',
    tags: ['mission'],
    sportType: 'bike',
    segments,
    source: 'builtin',
  }
}

// ---------- what goes over the footage ----------

/** A title or location card: big words, on the footage or on black between scenes. */
export interface Card {
  atS: number
  untilS: number
  lines: readonly string[]
  /** `title` is the operation's name; `place` is a time and place; `banner` is a single loud word or two. */
  style: 'title' | 'place' | 'banner'
}

/** The mission objective, shown in the corner while its scene runs. */
export interface Objective {
  fromS: number
  untilS: number
  text: string
}

/** Snowcap on the radio: shown as a subtitle and said in the rider's own coach's voice. */
export interface RadioLine {
  atS: number
  text: string
}

/** A countdown to something the rider has to do: 3, 2, 1. */
export interface Countdown {
  atS: number
  label: string
}

/** Where the rider's name goes on the medal card. */
export const RIDER_NAME = '{rider}'

export const CARDS: readonly Card[] = [
  { atS: 0, untilS: 6, lines: ['OPERATION HOARFROST', '0547 hrs · Tusk Ridge, north face'], style: 'title' },
  { atS: 58, untilS: 60, lines: ['Summit reached.'], style: 'banner' },
  { atS: 60, untilS: 64, lines: ['2210 hrs · Boar fuel depot'], style: 'place' },
  { atS: 100, untilS: 103, lines: ['Objective: lose them.'], style: 'place' },
  { atS: JUMP_AT_S, untilS: JUMP_AT_S + 3, lines: ['Hit the ramp!'], style: 'banner' },
  { atS: LANDED_AT_S, untilS: 196, lines: ['Mission complete.'], style: 'banner' },
  { atS: 196, untilS: 204, lines: ['The Hog Medal of Honor', `awarded to ${RIDER_NAME}`], style: 'place' },
]

export const OBJECTIVES: readonly Objective[] = [
  { fromS: 0, untilS: 58, text: 'Objective: reach the summit.' },
  { fromS: 60, untilS: 100, text: 'Objective: reach the sleds. Stay quiet.' },
  { fromS: 100, untilS: LANDED_AT_S, text: 'Objective: lose them.' },
]

export const RADIO: readonly RadioLine[] = [
  { atS: 3, text: 'Snowcap to Trotter. Steady. The ridge doesn’t care how you feel.' },
  { atS: 26, text: 'Good rhythm. Bristle’s already on the shelf above you.' },
  { atS: 46, text: 'Last pitch. Drive the axes in and haul.' },
  { atS: 64, text: 'Depot’s crawling with sentries. Stay low, keep it under sixty percent.' },
  { atS: 86, text: 'Sleds at your two o’clock. Go.' },
  { atS: 104, text: 'They’re mobile. Open it up when I call it.' },
  { atS: 158, text: 'Ridge is close. One more push.' },
  { atS: 194, text: 'Snowcap to Trotter. That was a hog’s work. Come home.' },
]

/** Said when the axe slips, the boars hear something, or the rider is spotted (the director says which). */
export const RADIO_SLIP = 'Axe slipped. Reset and drive.'
export const RADIO_CLOSE_CALL = 'Freeze. Sentry, right in front of you.'
export const RADIO_SPOTTED = 'You’re blown. Get to the sleds now.'

export const COUNTDOWNS: readonly Countdown[] = [
  ...GUSTS.map((g) => ({ atS: g.atS, label: 'GUST INBOUND · hold it' })),
  ...SPRINTS.map((s) => ({ atS: s.atS, label: 'SPRINT' })),
]

/** How long a countdown shows before its moment, s. */
export const COUNTDOWN_S = 3

/** Every scene change fades through black, with the next scene's card on the black: out, black, then in. */
export const FADE = { outS: 1.5, blackS: 1, inS: 1.5 } as const

/** The boundaries that fade, s (the reward fades only to its card, over the medal's last frame). */
export const FADES: readonly number[] = [60, 100, 196]
export const REWARD_FADE_AT_S = 204

/** The reward card's words. */
export const REWARD_TITLE = 'Unlocked: Hoarfrost kit'
export const REWARD_ITEMS: readonly string[] = ['Hoarfrost helmet', 'Snow camo jersey', 'Hoarfrost bibs', 'White fatbike']

/** A clip the director plays once at its moment (`atS`, the start that lines it up best) or over a window. */
export interface Beat {
  clip: ClipId
  atS: number
  /** Keep playing the clip until this time (the sprints, two clips each); omitted for a clip played once. */
  untilS?: number
  /** The scene's way out: after it, the last frame holds until the scene ends. */
  last?: boolean
}
