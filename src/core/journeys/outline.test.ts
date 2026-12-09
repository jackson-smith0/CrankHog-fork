import { describe, expect, it } from 'vitest'
import { courseOutline } from './outline'

describe('courseOutline', () => {
  it('fits the route in a unit square, north up, keeping its shape', () => {
    const line = courseOutline([
      { lat: 0, lon: 0 },
      { lat: 0, lon: 1 },
      { lat: 0.5, lon: 1 },
    ])
    expect(line[0]).toEqual([0, 0.75])
    expect(line[1]).toEqual([1, 0.75])
    expect(line[2]).toEqual([1, 0.25])
    for (const [x, y] of line) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(1)
    }
  })

  it('thins a long route and keeps its end, and gives nothing for a point', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => ({ lat: i / 1000, lon: Math.sin(i / 100) }))
    const line = courseOutline(pts, 40)
    expect(line.length).toBeLessThanOrEqual(42)
    // the route runs north, so its end is at the top
    expect(line.at(-1)![1]).toBe(Math.min(...line.map((p) => p[1])))
    expect(courseOutline([{ lat: 1, lon: 1 }])).toEqual([])
  })
})
