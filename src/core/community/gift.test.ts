import { describe, expect, it } from 'vitest'
import { BUILTIN_WORKOUTS as BUILTINS } from '../workout/builtins'
import { compileWorkout } from '../workout/compile'
import type { Workout } from '../workout/model'
import { hasBlockedWords } from './filter'
import { giftMinutes, giftPayload, giftTexts, workoutFromGift, workoutHasBlockedWords, workoutTexts } from './gift'

// The listed words are ROT13 here too, like the list (filter.ts says how to read them).
const rot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97))
const BAD = rot('shpx')

describe('gifted workouts', () => {
  const w = BUILTINS.find((b) => !b.ftpTest && b.segments.length > 2)!

  it('travel as .zwo and come back as an imported workout tagged as a gift', () => {
    const payload = giftPayload(w, compileWorkout(w).durationS)
    const back = workoutFromGift(JSON.parse(JSON.stringify(payload)), 'From Bo', 'Bo', 1)!
    expect(back.name).toBe('From Bo')
    expect(back.source).toBe('import')
    expect(back.tags).toContain('gift')
    expect(back.author).toBe('Bo')
    expect(back.id).not.toBe(w.id)
    expect(compileWorkout(back).durationS).toBe(compileWorkout(w).durationS)
    expect(giftMinutes(payload)).toBe(Math.round(compileWorkout(w).durationS / 60))
  })

  it('refuses anything that isn’t a workout', () => {
    expect(workoutFromGift(null, 'x', 'Bo', 1)).toBeNull()
    expect(workoutFromGift({ v: 1, format: 'zwo', zwo: '<nope' }, 'x', 'Bo', 1)).toBeNull()
    expect(workoutFromGift({ v: 1, format: 'zwo', zwo: '<workout_file><workout></workout></workout_file>' }, 'x', 'Bo', 1)).toBeNull()
    expect(workoutFromGift({ v: 2, format: 'zwo', zwo: '' }, 'x', 'Bo', 1)).toBeNull()
    expect(giftMinutes({})).toBeNull()
    expect(giftTexts(null)).toEqual([])
    expect(giftTexts({ v: 1, format: 'zwo', zwo: '<nope' })).toEqual([])
  })

  describe('what the sender wrote in it', () => {
    // a workout with a listed word in its description, a step's label, an interval's half and a cue the ride shows
    const rude: Workout = {
      ...w,
      description: `A ${BAD} hard one`,
      segments: [
        { kind: 'steady', durationS: 300, power: { unit: 'ftp', value: 0.6 }, label: `Warm ${BAD}`, text: [{ offsetS: 10, message: `Go ${BAD} go` }] },
        { kind: 'intervals', repeat: 3, on: { durationS: 60, power: { unit: 'ftp', value: 1.2 }, label: `${BAD} on` }, off: { durationS: 60, power: { unit: 'ftp', value: 0.5 } }, text: [{ offsetS: 0, message: 'Clean cue' }] },
      ],
    }

    it('is found wherever a friend would read or hear it', () => {
      const texts = workoutTexts(rude)
      expect(texts).toEqual(expect.arrayContaining([rude.name, `A ${BAD} hard one`, `Warm ${BAD}`, `Go ${BAD} go`, `${BAD} on`, 'Clean cue']))
      expect(workoutHasBlockedWords(rude)).toBe(true)
      expect(workoutHasBlockedWords(w)).toBe(false)
      // the name and tags count the same, here and as the friend's app reads the file
      for (const named of [{ ...w, name: `The ${BAD} one` }, { ...w, tags: [...w.tags, BAD] }]) {
        expect(workoutHasBlockedWords(named)).toBe(true)
        expect(giftTexts(giftPayload(named, 600)).some(hasBlockedWords)).toBe(true)
      }
      // read back from the .zwo, the way the friend's app reads it, so sending refuses it
      expect(giftTexts(giftPayload(rude, 600)).some(hasBlockedWords)).toBe(true)
      expect(giftTexts(giftPayload(w, 600)).some(hasBlockedWords)).toBe(false)
    })

    it('is masked when it arrives, from an older app or straight from the API', () => {
      const back = workoutFromGift(giftPayload(rude, 600), `Gift ${BAD}`, 'Bo', 1)!
      expect(back.name).toBe('Gift ****')
      expect(back.description).toBe('A **** hard one')
      expect(back.segments[0]!.label).toBe('Warm ****')
      expect(back.segments[0]!.text![0]!.message).toBe('Go **** go')
      const reps = back.segments.find((s) => s.kind === 'intervals')
      expect(reps?.kind === 'intervals' && reps.on.label).toBe('**** on')
      expect(workoutHasBlockedWords(back)).toBe(false)
      expect(compileWorkout(back).durationS).toBe(compileWorkout(rude).durationS)
    })
  })
})
