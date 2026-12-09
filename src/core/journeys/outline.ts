// A course's shape as a small polyline in a unit square: the passport's
// stamps and the journey medals draw it. North is up; the shape keeps its
// proportions, centred in the square.

/** Up to `max` points of the route, scaled into 0..1 on both axes (y grows downward, like SVG). */
export function courseOutline(points: readonly { lat: number; lon: number }[], max = 48): [number, number][] {
  if (points.length < 2) return []
  const step = Math.max(1, Math.floor(points.length / max))
  const picked = points.filter((_, i) => i % step === 0)
  if (picked.at(-1) !== points.at(-1)) picked.push(points.at(-1)!)
  const midLat = (picked.reduce((s, p) => s + p.lat, 0) / picked.length) * (Math.PI / 180)
  const xy = picked.map((p) => [p.lon * Math.cos(midLat), -p.lat] as const)
  const xs = xy.map((p) => p[0])
  const ys = xy.map((p) => p[1])
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const span = Math.max(maxX - minX, maxY - minY) || 1
  const padX = (span - (maxX - minX)) / 2
  const padY = (span - (maxY - minY)) / 2
  return xy.map(([x, y]) => [Math.round(((x - minX + padX) / span) * 1000) / 1000, Math.round(((y - minY + padY) / span) * 1000) / 1000])
}
