// The trophy case: every award a rider can earn, what it's for, and the
// medal it's drawn as (medal-art.ts). Tiered awards have up to four steps,
// bronze, silver, gold and hog (gold with Sir Loin on it). Awards are worked
// out from the rider's own History on their own device (evaluate.ts) and go
// to friends on the profile card (core/community/profile-card.ts) as ids, so
// an id, once shipped, never changes meaning.
//
// Two kinds of id are made up as they're earned:
//   journey:<courseId>            a journey ridden to its end;
//   challenge:<YYYY-MM>:<kind>    a month's challenge goal reached.

export type AwardFamily = 'milestones' | 'consistency' | 'performance' | 'journeys' | 'sir-loin' | 'social' | 'multisport' | 'quirky' | 'secret'

export const FAMILIES: readonly { id: AwardFamily; label: string }[] = [
  { id: 'milestones', label: 'Milestones' },
  { id: 'consistency', label: 'Consistency' },
  { id: 'performance', label: 'Performance' },
  { id: 'journeys', label: 'Journeys' },
  { id: 'sir-loin', label: 'Sir Loin' },
  { id: 'social', label: 'Friends' },
  { id: 'multisport', label: 'Multisport' },
  { id: 'quirky', label: 'Odd hours' },
  { id: 'secret', label: 'Secret' },
]

/** What a medal shows in its middle (medal-art.ts draws each one). */
export type MedalMotif =
  | 'wheel'
  | 'mountain'
  | 'clock'
  | 'bolt'
  | 'bike'
  | 'calendar'
  | 'flame'
  | 'check'
  | 'scroll'
  | 'gauge'
  | 'arrow-up'
  | 'scale'
  | 'metronome'
  | 'engine'
  | 'storm'
  | 'hundred'
  | 'gear'
  | 'route'
  | 'stamp'
  | 'flag'
  | 'bridge'
  | 'hog'
  | 'sandwich'
  | 'thumbs-up'
  | 'star'
  | 'handshake'
  | 'swords'
  | 'crown'
  | 'brick'
  | 'tri'
  | 'fish'
  | 'shoe'
  | 'sunrise'
  | 'moon'
  | 'tree'
  | 'firework'
  | 'frog'
  | 'cake'
  | 'cat'
  | 'twelve'
  | 'tie'
  | 'question'

export const MEDAL_MOTIFS: readonly MedalMotif[] = [
  'wheel', 'mountain', 'clock', 'bolt', 'bike', 'calendar', 'flame', 'check', 'scroll', 'gauge', 'arrow-up', 'scale', 'metronome', 'engine',
  'storm', 'hundred', 'gear', 'route', 'stamp', 'flag', 'bridge', 'hog', 'sandwich', 'thumbs-up', 'star', 'handshake', 'swords', 'crown',
  'brick', 'tri', 'fish', 'shoe', 'sunrise', 'moon', 'tree', 'firework', 'frog', 'cake', 'cat', 'twelve', 'tie', 'question',
]

/** 1 bronze, 2 silver, 3 gold, 4 hog. A single award is gold. */
export type Tier = 1 | 2 | 3 | 4
export const TIER_NAMES: Record<Tier, string> = { 1: 'Bronze', 2: 'Silver', 3: 'Gold', 4: 'Hog' }

/** How a tiered award's thresholds read (the app formats them in the rider's units). */
export type AwardUnit = 'distance' | 'climb' | 'hours' | 'kj' | 'count' | 'wkg' | 'percent' | 'weeks' | 'years' | 'swim' | 'run'

export interface AwardDef {
  id: string
  title: string
  /** What it's for, in one sentence. */
  description: string
  family: AwardFamily
  motif: MedalMotif
  /** A tiered award's thresholds, lowest first, in `unit`. */
  tiers?: readonly number[]
  unit?: AwardUnit
  /** A step's own name, where it has one ("Everest", "Around the world"). */
  tierTitles?: readonly (string | null)[]
  /** Hidden ("???") until earned; the hint is all a locked one says. */
  secret?: boolean
  hint?: string
  /** The app only started noticing this in December 2026: earlier rides don't count. */
  fromNow?: boolean
  /** Worked out from the cloud (kudos, friends, duels), not from History. */
  social?: boolean
}

export const AWARDS: readonly AwardDef[] = [
  // milestones ------------------------------------------------------------------------
  { id: 'first-ride', title: 'First pedal strokes', description: 'Record your first ride.', family: 'milestones', motif: 'bike' },
  { id: 'rides', title: 'Regular', description: 'Rides recorded.', family: 'milestones', motif: 'bike', tiers: [10, 50, 100, 500], unit: 'count', tierTitles: ['Regular', 'Committed', 'Centurion', 'Lifer'] },
  { id: 'distance', title: 'Odometer', description: 'Distance ridden, all told.', family: 'milestones', motif: 'wheel', tiers: [100_000, 1_000_000, 10_000_000, 40_075_000], unit: 'distance', tierTitles: [null, null, null, 'Around the world'] },
  { id: 'climbing', title: 'Climber', description: 'Height climbed, all told.', family: 'milestones', motif: 'mountain', tiers: [1_000, 8_849, 50_000, 100_000], unit: 'climb', tierTitles: [null, 'Everest', null, 'Kármán line'] },
  { id: 'hours', title: 'Saddle time', description: 'Hours in the saddle, all told.', family: 'milestones', motif: 'clock', tiers: [36_000, 360_000, 1_800_000, 3_600_000], unit: 'hours', tierTitles: [null, null, null, 'Saddle sore'] },
  { id: 'work', title: 'Power plant', description: 'Work done, all told.', family: 'milestones', motif: 'bolt', tiers: [10_000, 100_000, 1_000_000, 3_600_000], unit: 'kj', tierTitles: [null, null, null, 'A megawatt-hour'] },
  { id: 'two-hours', title: 'Long haul', description: 'Ride for two hours in one go.', family: 'milestones', motif: 'clock' },
  { id: 'century', title: 'Indoor century', description: 'Ride 100 miles in one go.', family: 'milestones', motif: 'hundred' },
  { id: 'kj-1000', title: 'Thousand-kilojoule club', description: 'Do 1,000 kJ of work in one ride.', family: 'milestones', motif: 'flame' },
  { id: 'tss-100', title: 'Big day', description: 'Score 100 TSS in one ride.', family: 'milestones', motif: 'flame' },

  // consistency -------------------------------------------------------------------------
  { id: 'week-3', title: 'Three a week', description: 'Three rides within seven days.', family: 'consistency', motif: 'calendar' },
  { id: 'week-5', title: 'Five a week', description: 'Five rides within seven days.', family: 'consistency', motif: 'calendar' },
  { id: 'week-streak', title: 'Every week', description: 'Ride every week, week after week.', family: 'consistency', motif: 'flame', tiers: [4, 12, 26, 52], unit: 'weeks' },
  { id: 'mondays', title: 'Never miss a Monday', description: 'Ride on Mondays, one after another.', family: 'consistency', motif: 'calendar', tiers: [4, 10, 26, 52], unit: 'weeks' },
  { id: 'plan-keeper', title: 'Plan keeper', description: 'Do nine in ten of your planned sessions over four weeks (eight or more planned).', family: 'consistency', motif: 'check' },
  { id: 'calendar-slayer', title: 'Calendar slayer', description: 'Finish a whole training plan, nine in ten sessions done.', family: 'consistency', motif: 'scroll' },
  { id: 'workout', title: 'By the book', description: 'Finish a structured workout.', family: 'consistency', motif: 'check' },

  // performance -------------------------------------------------------------------------
  { id: 'ftp-test', title: 'Know your numbers', description: 'Finish an FTP test.', family: 'performance', motif: 'gauge' },
  { id: 'ftp-up', title: 'Stronger', description: 'Raise your FTP.', family: 'performance', motif: 'arrow-up' },
  { id: 'ftp-gain', title: 'On the up', description: 'Raise your FTP from where you started.', family: 'performance', motif: 'arrow-up', tiers: [5, 10, 20, 30], unit: 'percent' },
  { id: 'wkg', title: 'Watts per kilo', description: 'An FTP this many watts per kilogram.', family: 'performance', motif: 'scale', tiers: [3, 3.5, 4, 4.5], unit: 'wkg' },
  { id: 'sprint-1000', title: 'Four digits', description: 'Hit 1,000 W for 5 seconds.', family: 'performance', motif: 'bolt' },
  { id: 'metronome', title: 'Metronome', description: 'Ride an hour or more with a variability index of 1.02 or less.', family: 'performance', motif: 'metronome' },
  { id: 'diesel', title: 'Diesel engine', description: 'Ride two hours or more with under 5 % heart-rate drift.', family: 'performance', motif: 'engine' },
  { id: 'too-hard', title: 'Survived “Too hard”', description: 'Finish a workout your training levels said was too hard for now.', family: 'performance', motif: 'storm' },
  { id: 'spinner', title: 'Spinner', description: 'Average 100 rpm or more for half an hour or longer.', family: 'performance', motif: 'gear' },

  // journeys ------------------------------------------------------------------------------
  { id: 'drops', title: 'Day tripper', description: 'Ride day trips (drops) to the end.', family: 'journeys', motif: 'route', tiers: [3, 6, 12, 18], unit: 'count' },
  { id: 'grand', title: 'Grand tourer', description: 'Ride grand tours to the end.', family: 'journeys', motif: 'route', tiers: [1, 2, 4, 7], unit: 'count' },
  { id: 'stamps', title: 'Passport stamps', description: 'Milestones passed on journeys.', family: 'journeys', motif: 'stamp', tiers: [10, 25, 50, 100], unit: 'count' },
  { id: 'summits', title: 'Summiteer', description: 'Summits reached on journeys.', family: 'journeys', motif: 'flag', tiers: [1, 3, 6], unit: 'count' },
  { id: 'bridges', title: 'Bridge troll', description: 'Bridges crossed on journeys.', family: 'journeys', motif: 'bridge', tiers: [10, 50, 150, 500], unit: 'count', tierTitles: [null, 'Bridge troll', null, null], fromNow: true },

  // Sir Loin ------------------------------------------------------------------------------
  { id: 'sir-loin', title: 'Beat Sir Loin', description: 'Finish ahead of Sir Loin after racing him for 20 minutes or more with him on screen.', family: 'sir-loin', motif: 'hog', tiers: [1, 10, 50, 100], unit: 'count', tierTitles: ['Beat Sir Loin', 'Hog wrangler', 'Hog whisperer', 'Hog tamer'], fromNow: true },

  // friends -------------------------------------------------------------------------------
  { id: 'triple-crown', title: 'Triple crown', description: 'Reach all three of a month’s challenge goals.', family: 'social', motif: 'crown' },
  { id: 'kudos-cannon', title: 'Kudos cannon', description: 'Kudos given to friends.', family: 'social', motif: 'thumbs-up', tiers: [25, 100, 250, 1000], unit: 'count', social: true },
  { id: 'crowd-favourite', title: 'Crowd favourite', description: 'Kudos from friends.', family: 'social', motif: 'star', tiers: [10, 50, 200, 500], unit: 'count', social: true },
  { id: 'recruiter', title: 'Recruiter', description: 'Friends who joined CrankHog with your friend code.', family: 'social', motif: 'handshake', tiers: [1, 3, 10], unit: 'count', social: true },
  { id: 'duelist', title: 'Duelist', description: 'Weekly duels won.', family: 'social', motif: 'swords', tiers: [1, 5, 20, 50], unit: 'count', social: true },
  { id: 'hill-holder', title: 'Hog of the hill', description: 'Climbs where your time is the fastest among your friends.', family: 'social', motif: 'crown', tiers: [1, 3, 10], unit: 'count', social: true, fromNow: true },

  // multisport ----------------------------------------------------------------------------
  { id: 'brick', title: 'Brick', description: 'A ride and a run on the same day.', family: 'multisport', motif: 'brick' },
  { id: 'tri-week', title: 'Tri week', description: 'Swim, ride and run in the same week.', family: 'multisport', motif: 'tri' },
  { id: 'fish', title: 'Fish', description: 'Distance swum, all told.', family: 'multisport', motif: 'fish', tiers: [10_000, 50_000, 100_000, 250_000], unit: 'swim' },
  { id: 'runner', title: 'Runner', description: 'Distance run, all told.', family: 'multisport', motif: 'shoe', tiers: [42_195, 200_000, 1_000_000, 2_000_000], unit: 'run', tierTitles: ['A marathon’s worth', null, null, null] },

  // odd hours -----------------------------------------------------------------------------
  { id: 'early-bird', title: 'Early bird', description: 'Start a ride between 3 and 6 am.', family: 'quirky', motif: 'sunrise' },
  { id: 'night-owl', title: 'Night owl', description: 'Start a ride after 9 pm.', family: 'quirky', motif: 'moon' },
  { id: 'christmas', title: 'Christmas legs', description: 'Ride on Christmas Day.', family: 'quirky', motif: 'tree' },
  { id: 'new-year', title: 'Resolution', description: 'Ride on New Year’s Day.', family: 'quirky', motif: 'firework' },
  { id: 'friday-13', title: 'Unlucky for some', description: 'Ride on a Friday the 13th.', family: 'quirky', motif: 'cat' },
  { id: 'anniversary', title: 'Pain cave anniversary', description: 'Years riding with CrankHog.', family: 'quirky', motif: 'cake', tiers: [1, 2, 3, 5], unit: 'years' },

  // secret --------------------------------------------------------------------------------
  { id: 'midnight', title: 'Midnight rider', description: 'Ride through midnight.', family: 'secret', motif: 'twelve', secret: true, hint: 'Some rides start one day and end the next.' },
  { id: 'leap-day', title: 'Leap of faith', description: 'Ride on 29 February.', family: 'secret', motif: 'frog', secret: true, hint: 'Only some years have the day for it.' },
  { id: 'lunch-break', title: 'Lunch break', description: 'Fall so far behind Sir Loin that he stops for lunch while he waits.', family: 'secret', motif: 'sandwich', secret: true, hint: 'Sir Loin waits for no one. Almost.', fromNow: true },
  { id: 'dead-heat', title: 'Dead heat', description: 'Finish within 5 m of Sir Loin after racing him for 20 minutes or more with him on screen.', family: 'secret', motif: 'tie', secret: true, hint: 'Too close to call.', fromNow: true },
]

const BY_ID = new Map(AWARDS.map((a) => [a.id, a]))

/** The monthly challenges' goals, as boards.ts sets them; repeated here so awards don't depend on the feed. */
export const CHALLENGE_GOALS = { distance: 500_000, time: 20 * 3600, climb: 8_849 } as const
export type ChallengeGoalKind = keyof typeof CHALLENGE_GOALS
const CHALLENGE_TITLE: Record<ChallengeGoalKind, string> = { distance: '500 km', time: '20 hours', climb: 'Everest' }
const CHALLENGE_MOTIF: Record<ChallengeGoalKind, MedalMotif> = { distance: 'wheel', time: 'clock', climb: 'mountain' }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const journeyAwardId = (courseId: string) => `journey:${courseId}`
export const challengeAwardId = (month: string, kind: ChallengeGoalKind) => `challenge:${month}:${kind}`

/**
 * The definition behind an id, made-up ones included; null for an id this
 * version of the app doesn't know (a friend on a newer one). `label` is a
 * journey's name, carried with the award.
 */
export function awardDef(id: string, label?: string): AwardDef | null {
  const fixed = BY_ID.get(id)
  if (fixed) return fixed
  const j = /^journey:([a-z0-9-]{1,60})$/.exec(id)
  if (j) return { id, title: label?.slice(0, 60) || 'Journey', description: 'Ride the whole journey.', family: 'journeys', motif: 'route' }
  const c = /^challenge:(\d{4})-(\d{2}):(distance|time|climb)$/.exec(id)
  if (c) {
    const kind = c[3] as ChallengeGoalKind
    const month = MONTHS[Number(c[2]) - 1]
    if (!month) return null
    return { id, title: `${CHALLENGE_TITLE[kind]}, ${month} ${c[1]}`, description: 'A month’s challenge goal, reached.', family: 'social', motif: CHALLENGE_MOTIF[kind] }
  }
  return null
}

/** An award's name at a tier: the step's own name where it has one. */
export function awardTitle(def: AwardDef, tier: number): string {
  return (def.tiers && def.tierTitles?.[tier - 1]) || def.title
}

/** The medal tier a single (untiered) award is drawn at. */
export const SINGLE_TIER: Tier = 3

/** A tiered award's step drawn at its own tier; single awards are gold. */
export function medalTier(def: AwardDef, tier: number): Tier {
  if (!def.tiers) return SINGLE_TIER
  return Math.max(1, Math.min(4, tier)) as Tier
}
