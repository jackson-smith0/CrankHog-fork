// A workout sent to a friend travels as Zwift's .zwo text, the app's own
// tested export, and is read back with the importer, so whatever arrives is
// checked like any imported file before it reaches the library. Everything
// the sender wrote in it (the description, tags, step labels and the cues the
// ride shows and speaks) goes through the word filter: a listed word stops it
// being sent, and is masked again when it arrives.
import { contentId } from '../workout/ids'
import { parseZwo, toZwo } from '../workout/io/zwo'
import type { Segment, Workout } from '../workout/model'
import { workoutIssues } from '../workout/validate'
import { cleanText, hasBlockedWords } from './filter'

export const GIFT_TAG = 'gift'

export interface GiftPayload {
  v: 1
  format: 'zwo'
  zwo: string
  /** Whole minutes, for the gift card before it's opened. */
  minutes: number
}

/** What goes up for a workout sent to a friend. */
export function giftPayload(w: Workout, durationS: number): GiftPayload {
  return { v: 1, format: 'zwo', zwo: toZwo(w), minutes: Math.round(durationS / 60) }
}

/** Everything a rider wrote in a workout that a friend would see or hear: its name, description, tags, step labels and cues. */
export function workoutTexts(w: Workout): string[] {
  const out: string[] = [w.name]
  if (w.description) out.push(w.description)
  out.push(...w.tags)
  for (const s of w.segments) {
    if (s.label) out.push(s.label)
    if (s.kind === 'intervals') {
      if (s.on.label) out.push(s.on.label)
      if (s.off.label) out.push(s.off.label)
    }
    for (const t of s.text ?? []) out.push(t.message)
  }
  return out
}

/** Whether a workout says something Community doesn't allow (core/community/filter.ts), anywhere a friend would read or hear it. */
export const workoutHasBlockedWords = (w: Workout): boolean => workoutTexts(w).some(hasBlockedWords)

/** The texts in a gift as it goes up, read the way the friend's app will read them; [] when it doesn't read as a workout. */
export function giftTexts(raw: unknown): string[] {
  const g = raw as Partial<GiftPayload> | null
  if (!g || typeof g.zwo !== 'string') return []
  try {
    const w = parseZwo(g.zwo, { source: 'import', newId: () => 'gift-check' })
    return workoutTexts(w)
  } catch {
    return []
  }
}

function cleanSegment(s: Segment): Segment {
  const out: Segment = { ...s }
  if (out.label !== undefined) out.label = cleanText(out.label)
  if (out.text) out.text = out.text.map((t) => ({ ...t, message: cleanText(t.message) }))
  if (out.kind === 'intervals') {
    if (out.on.label !== undefined) out.on = { ...out.on, label: cleanText(out.on.label) }
    if (out.off.label !== undefined) out.off = { ...out.off, label: cleanText(out.off.label) }
  }
  return out
}

/** The workout with listed words masked in everything its sender wrote. */
export function cleanWorkoutText(w: Workout): Workout {
  const out: Workout = { ...w, name: cleanText(w.name), tags: w.tags.map(cleanText), segments: w.segments.map(cleanSegment) }
  if (out.description !== undefined) out.description = cleanText(out.description)
  return out
}

/** The workout in a gift, ready for the library (a new id, tagged 'gift', from `from`); null when it doesn't read as a workout. */
export function workoutFromGift(raw: unknown, name: string, from: string, now: number): Workout | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Partial<GiftPayload>
  if (g.v !== 1 || g.format !== 'zwo' || typeof g.zwo !== 'string' || g.zwo.length > 120_000) return null
  try {
    const w = cleanWorkoutText(parseZwo(g.zwo, { source: 'import', newId: () => contentId('gift', `${g.zwo}|${now}`) }))
    const out: Workout = { ...w, name: cleanText(name.trim().slice(0, 120)) || w.name, author: from.slice(0, 60), tags: [...new Set([...w.tags, GIFT_TAG])], source: 'import', folder: 'custom' }
    delete out.planId
    return workoutIssues(out).some((i) => i.severity === 'error') ? null : out
  } catch {
    return null
  }
}

/** Gift minutes for the card, when the payload has them. */
export function giftMinutes(raw: unknown): number | null {
  const m = (raw as Partial<GiftPayload> | null)?.minutes
  return typeof m === 'number' && Number.isFinite(m) && m > 0 ? Math.round(m) : null
}
