// Journey shapes for the passport and the journey medals, loaded once per
// course from the app's own catalogue (every rider has the same built-in
// courses, so a friend's journeys draw here without anything uploaded).
import { useEffect, useState } from 'react'
import { climbsOf, type Climb } from '@core/journeys/climbs'
import type { JourneyCourse } from '@core/journeys/course'
import { courseOutline } from '@core/journeys/outline'
import { CATALOGUE, loadCourse } from '../journeys/catalogue'

const courses = new Map<string, Promise<JourneyCourse | null>>()

/** A built-in course (cached), or null for one this version doesn't have. */
export function builtInCourse(id: string): Promise<JourneyCourse | null> {
  if (!CATALOGUE.some((c) => c.id === id)) return Promise.resolve(null)
  let c = courses.get(id)
  if (!c) {
    c = loadCourse(id).catch(() => null)
    courses.set(id, c)
  }
  return c
}

const outlines = new Map<string, [number, number][]>()

/** A course's shape in a unit square, once it has loaded. */
export function useCourseOutline(courseId: string | null): [number, number][] | null {
  const [line, setLine] = useState<[number, number][] | null>(() => (courseId ? (outlines.get(courseId) ?? null) : null))
  useEffect(() => {
    if (!courseId || outlines.has(courseId)) return
    let live = true
    void builtInCourse(courseId).then((c) => {
      if (!c) return
      const o = courseOutline(c.route.points)
      outlines.set(courseId, o)
      if (live) setLine(o)
    })
    return () => {
      live = false
    }
  }, [courseId])
  return courseId ? (outlines.get(courseId) ?? line) : null
}

/** A journey climb's name and length, for Hog of the hill; null until loaded or if it's gone. */
export async function climbInfo(courseId: string, climbId: string): Promise<{ course: string; climb: Climb } | null> {
  const c = await builtInCourse(courseId)
  if (!c) return null
  const climb = climbsOf(c).find((x) => x.id === climbId)
  return climb ? { course: c.name, climb } : null
}

/** The built-in journeys, for picking a crew's journey. */
export const JOURNEY_CHOICES = CATALOGUE.map((c) => ({ id: c.id, name: c.name, kind: c.kind, lengthM: c.lengthM }))
