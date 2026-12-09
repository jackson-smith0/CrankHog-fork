import { memo, useMemo } from 'react'
import type { MedalMotif, Tier } from '@core/awards/catalog'
import { MEDAL_H, MEDAL_W, medalPixels, medalRuns, routeCells, type MedalRun } from '@core/awards/medal-art'

type Outline = readonly (readonly [number, number])[]

// Medals repeat across the trophy case and friends' cards, so each drawing is
// kept once: by motif, tier and lock, and for a route by the cells its outline
// lands on (two outlines that rasterise alike draw alike).
const drawn = new Map<string, MedalRun[]>()
const MAX_KEPT = 400

function runsFor(motif: MedalMotif, tier: Tier, locked: boolean, outline: Outline | undefined): MedalRun[] {
  const route = motif === 'route' ? (routeCells(outline)?.map(([x, y]) => `${x},${y}`).join(';') ?? '') : ''
  const key = `${motif}|${tier}|${locked ? 1 : 0}|${route}`
  let runs = drawn.get(key)
  if (!runs) {
    runs = medalRuns(medalPixels(motif, tier, { locked, outline: motif === 'route' ? outline : undefined }))
    if (drawn.size >= MAX_KEPT) drawn.clear()
    drawn.set(key, runs)
  }
  return runs
}

/**
 * An award's medal, drawn as pixel art in one SVG (core/awards/medal-art.ts).
 * `size` is the width in CSS pixels: the art is 24 pixels wide, so 48 is 2×
 * and 72 is 3×. With a `title` it's an image with that name; without one it's
 * decoration, hidden from screen readers.
 */
export const Medal = memo(function Medal({
  motif,
  tier,
  locked = false,
  outline,
  size = 48,
  title,
  className,
}: {
  motif: MedalMotif
  tier: Tier
  locked?: boolean
  outline?: Outline
  size?: number
  title?: string
  className?: string
}) {
  const runs = useMemo(() => runsFor(motif, tier, locked, outline), [motif, tier, locked, outline])
  const a11y = title ? ({ role: 'img', 'aria-label': title } as const) : ({ 'aria-hidden': true } as const)
  return (
    <svg
      viewBox={`0 0 ${MEDAL_W} ${MEDAL_H}`}
      width={size}
      height={(size * MEDAL_H) / MEDAL_W}
      shapeRendering="crispEdges"
      className={className}
      {...a11y}
    >
      {runs.map((r) => (
        <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  )
})
