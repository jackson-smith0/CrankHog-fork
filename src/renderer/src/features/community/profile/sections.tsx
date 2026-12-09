// The parts of a rider's profile page that draw their card
// (core/community/profile-card.ts): lifetime totals, the year of training, the
// power curve beside yours, the passport, form, and training levels.
import { Link } from '@tanstack/react-router'
import { Stamp } from 'lucide-react'
import type { FeedActivity } from '@core/community/activity'
import { timeAgo } from '@core/community/boards'
import { FORM_DAYS, formWord, funFacts, type PassportEntry, type ProfileCard } from '@core/community/profile-card'
import { distanceUnit, elevationUnit, displayElevation, formatLongDistance, type UnitSystem } from '@core/units'
import { useCourseOutline } from '../../../community/course-outline'
import { CATALOGUE } from '../../../journeys/catalogue'
import { useSettings } from '../../../stores/settings'
import { Card, CardBody, CardHeader } from '../../../ui/Card'
import { formatDurationShort } from '../../../ui/format'
import { cn } from '../../../ui/cn'
import { useNow } from '../../../ui/useNow'

const big = (n: number, dp = 0) => n.toLocaleString(undefined, { maximumFractionDigits: dp, minimumFractionDigits: dp })

function Figure({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="eyebrow">{label}</div>
      <div className="font-display text-2xl font-bold tabular-nums">
        {value}
        {unit && <span className="ml-1 text-sm font-semibold text-ink-dim">{unit}</span>}
      </div>
      {note && <div className="text-xs text-ink-faint">{note}</div>}
    </div>
  )
}

const plural = (n: number, one: string, many = `${one}s`) => `${n === 1 ? one : many}`

/** Lifetime totals, each with something to picture it by. */
export function Totals({ card, units }: { card: ProfileCard; units: UnitSystem }) {
  const t = card.totals
  const f = funFacts(t)
  const hours = t.movingS / 3600
  return (
    <Card>
      <CardHeader title="All told" subtitle={card.since ? `Since ${new Date(card.since).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}` : undefined} />
      <CardBody className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Figure label="Rides" value={big(t.rides)} />
        <Figure
          label="Distance"
          value={big(Number(formatLongDistance(t.distanceM, units, 0)))}
          unit={distanceUnit(units)}
          note={f.earthLaps >= 0.1 ? `${big(f.earthLaps, f.earthLaps < 10 ? 1 : 0)} × round the world` : f.moonShare > 0 ? `${big(f.moonShare * 100, 2)} % of the way to the moon` : undefined}
        />
        <Figure label="Climbed" value={big(Math.round(displayElevation(t.climbM, units)))} unit={elevationUnit(units)} note={f.everests >= 0.1 ? `${big(f.everests, 1)} ${plural(Math.round(f.everests * 10) / 10, 'Everest')}` : undefined} />
        <Figure label="Saddle time" value={big(Math.round(hours))} unit="h" note={hours >= 48 ? `${big(hours / 24, 1)} days without stopping` : undefined} />
        <Figure label="Work" value={big(Math.round(t.kj))} unit="kJ" note={f.pizzas >= 1 ? `About ${big(Math.round(f.pizzas))} ${plural(Math.round(f.pizzas), 'pizza')} burned` : undefined} />
      </CardBody>
      {(t.longestM > 0 || card.sports.run > 0 || card.sports.swim > 0) && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-line px-5 py-3 text-xs text-ink-dim">
          {t.longestM > 0 && (
            <span>
              Longest ride {formatLongDistance(t.longestM, units)} {distanceUnit(units)}, longest time {formatDurationShort(t.longestS)}
            </span>
          )}
          {f.houseDays >= 1 && <span>Enough work to run a house for {big(Math.floor(f.houseDays))} {plural(Math.floor(f.houseDays), 'day')}</span>}
          {(card.sports.run > 0 || card.sports.swim > 0 || card.sports.other > 0) && (
            <span>
              This year: {big(card.sports.ride, 0)} h riding
              {card.sports.run > 0 && `, ${big(card.sports.run, 0)} h running`}
              {card.sports.swim > 0 && `, ${big(card.sports.swim, 0)} h swimming`}
              {card.sports.other > 0 && `, ${big(card.sports.other, 0)} h other sports`}
            </span>
          )}
        </div>
      )}
    </Card>
  )
}

/** Every day of the last 53 weeks as a square, darker for more training load. */
export function YearSquares({ year }: { year: NonNullable<ProfileCard['year']> }) {
  const loads = year.load
  const max = Math.max(1, ...loads)
  const level = (v: number) => (v <= 0 ? 0 : v < max * 0.25 ? 1 : v < max * 0.5 ? 2 : v < max * 0.75 ? 3 : 4)
  const cell = 11
  const gap = 2
  const weeks = Math.ceil(loads.length / 7)
  const days = loads.filter((v) => v > 0).length
  const from = new Date(`${year.from}T12:00:00`)
  return (
    <Card>
      <CardHeader title="A year of training" subtitle={`${days} ${plural(days, 'day')} with training in the last year`} />
      <CardBody>
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${weeks * (cell + gap)} ${7 * (cell + gap)}`}
            className="h-auto w-full min-w-[520px]"
            role="img"
            aria-label={`Training on ${days} of the last ${loads.length} days`}
          >
            {loads.map((v, i) => {
              const l = level(v)
              const d = new Date(from)
              d.setDate(d.getDate() + i)
              return (
                <rect
                  key={i}
                  x={Math.floor(i / 7) * (cell + gap)}
                  y={(i % 7) * (cell + gap)}
                  width={cell}
                  height={cell}
                  rx={2}
                  className={l === 0 ? 'fill-panel-3' : undefined}
                  style={l === 0 ? undefined : { fill: 'var(--color-power)', opacity: 0.25 + l * 0.1875 }}
                >
                  <title>{`${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${v > 0 ? `${v} TSS` : 'rest'}`}</title>
                </rect>
              )
            })}
          </svg>
        </div>
        <div className="mt-2 flex items-center justify-end gap-1 text-[11px] text-ink-faint">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className={cn('inline-block size-2.5 rounded-sm', l === 0 && 'bg-panel-3')} style={l === 0 ? undefined : { background: 'var(--color-power)', opacity: 0.25 + l * 0.1875 }} />
          ))}
          More
        </div>
      </CardBody>
    </Card>
  )
}

const DUR_LABEL: Record<number, string> = { 5: '5 s', 15: '15 s', 30: '30 s', 60: '1 min', 120: '2 min', 300: '5 min', 600: '10 min', 1200: '20 min', 1800: '30 min', 3600: '1 h' }

/** Their best power at each duration over the last year, with yours beside it. */
export function CurveCompare({ theirs, mine, name }: { theirs: { s: number; w: number }[]; mine: { s: number; w: number }[] | null; name: string }) {
  const w = 600
  const h = 200
  const pad = { l: 40, r: 10, t: 10, b: 24 }
  const all = [...theirs, ...(mine ?? [])]
  const maxW = Math.max(100, ...all.map((p) => p.w)) * 1.08
  const lx = (s: number) => pad.l + ((Math.log(s) - Math.log(5)) / (Math.log(3600) - Math.log(5))) * (w - pad.l - pad.r)
  const ly = (watts: number) => pad.t + (1 - watts / maxW) * (h - pad.t - pad.b)
  const path = (pts: { s: number; w: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${lx(p.s).toFixed(1)},${ly(p.w).toFixed(1)}`).join(' ')
  const ticks = [5, 60, 300, 1200, 3600]
  const yTicks = [0.25, 0.5, 0.75, 1].map((f) => Math.round((maxW / 1.08) * f / 50) * 50).filter((v, i, a) => v > 0 && a.indexOf(v) === i)
  return (
    <Card>
      <CardHeader
        title="Power curve"
        subtitle="Best power in the last year"
        actions={
          <div className="flex items-center gap-3 text-xs text-ink-dim">
            <span className="flex items-center gap-1">
              <span className="inline-block h-0.5 w-4" style={{ background: 'var(--color-power)' }} /> {name}
            </span>
            {mine && (
              <span className="flex items-center gap-1">
                <span className="inline-block h-0 w-4 border-t-2 border-dashed border-ink-faint" /> You
              </span>
            )}
          </div>
        }
      />
      <CardBody>
        <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={`${name}'s power curve${mine ? ' with yours' : ''}`}>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={w - pad.r} y1={ly(v)} y2={ly(v)} className="stroke-line" strokeWidth={1} />
              <text x={pad.l - 6} y={ly(v) + 4} textAnchor="end" className="fill-ink-faint text-[10px]">
                {v}
              </text>
            </g>
          ))}
          {ticks.map((s) => (
            <text key={s} x={lx(s)} y={h - 6} textAnchor="middle" className="fill-ink-faint text-[10px]">
              {DUR_LABEL[s]}
            </text>
          ))}
          {mine && mine.length > 1 && <path d={path(mine)} fill="none" className="stroke-ink-faint" strokeWidth={2} strokeDasharray="5 4" />}
          <path d={path(theirs)} fill="none" stroke="var(--color-power)" strokeWidth={2.5} />
          {theirs.map((p) => (
            <circle key={p.s} cx={lx(p.s)} cy={ly(p.w)} r={3} fill="var(--color-power)">
              <title>{`${DUR_LABEL[p.s] ?? `${p.s} s`}: ${p.w} W${mine?.find((m) => m.s === p.s) ? ` (you: ${mine.find((m) => m.s === p.s)!.w} W)` : ''}`}</title>
            </circle>
          ))}
        </svg>
      </CardBody>
    </Card>
  )
}

/** How fresh or tired the rider is, with the last 90 days of fitness and fatigue. */
export function FormGauge({ form }: { form: NonNullable<ProfileCard['form']> }) {
  const ctl = form.ctl.at(-1) ?? 0
  const atl = form.atl.at(-1) ?? 0
  const { word, tsb } = formWord(ctl, atl)
  const w = 240
  const h = 48
  const max = Math.max(1, ...form.ctl, ...form.atl)
  const line = (xs: number[]) => xs.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, xs.length - 1)) * w).toFixed(1)},${(h - (v / max) * (h - 4)).toFixed(1)}`).join(' ')
  return (
    <Card>
      <CardHeader title="Form" subtitle={`Fitness and fatigue over ${FORM_DAYS} days`} />
      <CardBody className="flex items-end justify-between gap-4">
        <div>
          <div className="font-display text-3xl font-bold">{word}</div>
          <div className="text-xs text-ink-dim">
            Fitness {Math.round(ctl)}, fatigue {Math.round(atl)}, form {tsb > 0 ? '+' : ''}
            {Math.round(tsb)}
          </div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="h-12 w-48 shrink-0" role="img" aria-label="Fitness and fatigue">
          <path d={line(form.atl)} fill="none" className="stroke-ink-faint" strokeWidth={1.5} />
          <path d={line(form.ctl)} fill="none" stroke="var(--color-cadence)" strokeWidth={2} />
        </svg>
      </CardBody>
    </Card>
  )
}

/** A journey's name from the catalogue this build ships, not the card's copy: a rider can't put words on a friend's screen this way. */
const journeyName = (p: PassportEntry) => CATALOGUE.find((c) => c.id === p.courseId)?.name ?? p.name

function PassportStamp({ p: entry, units }: { p: PassportEntry; units: UnitSystem }) {
  const p = { ...entry, name: journeyName(entry) }
  const outline = useCourseOutline(p.courseId)
  const share = Math.min(1, p.progressM / Math.max(1, p.lengthM))
  const cut = outline ? Math.max(1, Math.round(share * (outline.length - 1))) : 0
  const pts = (xs: [number, number][]) => xs.map(([x, y]) => `${(6 + x * 52).toFixed(1)},${(6 + y * 52).toFixed(1)}`).join(' ')
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line bg-panel-2 p-3">
      <svg viewBox="0 0 64 64" className="size-14 shrink-0" role="img" aria-label={`${p.name} route`}>
        <rect x={1} y={1} width={62} height={62} rx={8} className={cn('fill-none', p.finishedAt ? 'stroke-good' : 'stroke-line-strong')} strokeWidth={1.5} strokeDasharray={p.finishedAt ? undefined : '3 3'} />
        {outline && <polyline points={pts(outline)} fill="none" className="stroke-line-strong" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {outline && <polyline points={pts(outline.slice(0, cut + 1))} fill="none" stroke="var(--color-speed)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      </svg>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{p.name}</div>
        <div className="text-xs text-ink-dim">
          {p.finishedAt
            ? `Finished ${new Date(p.finishedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
            : `${Math.round(share * 100)} % of ${formatLongDistance(p.lengthM, units, 0)} ${distanceUnit(units)}`}
        </div>
        {p.stamps > 0 && (
          <div className="mt-0.5 flex items-center gap-1 text-xs text-ink-faint">
            <Stamp className="size-3" /> {p.stamps} {plural(p.stamps, 'stamp')}
          </div>
        )}
      </div>
    </li>
  )
}

/** The journeys a rider has ridden, each drawn as its route with how far they got. */
export function Passport({ entries, units }: { entries: PassportEntry[]; units: UnitSystem }) {
  const done = entries.filter((e) => e.finishedAt).length
  return (
    <Card>
      <CardHeader title="Passport" subtitle={`${done} of ${entries.length} ${plural(entries.length, 'journey')} ridden to the end`} />
      <CardBody>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((p) => (
            <PassportStamp key={p.courseId} p={p} units={units} />
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}

/** A friend's rides from the last five weeks, newest first. */
export function RecentRides({ rides }: { rides: FeedActivity[] }) {
  const units = useSettings((s) => s.units)
  const now = useNow()
  return (
    <Card>
      <CardHeader title="Recent rides" subtitle="The last five weeks" />
      <CardBody>
        {rides.length === 0 ? (
          <p className="text-sm text-ink-dim">No shared rides in the last five weeks.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rides.slice(0, 12).map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  {a.hasDetail ? (
                    <Link to="/community/ride/$activityId" params={{ activityId: a.id }} className="truncate font-semibold hover:text-accent">
                      {a.name}
                    </Link>
                  ) : (
                    <span className="truncate font-semibold">{a.name}</span>
                  )}
                  <div className="text-xs text-ink-faint">{timeAgo(a.startedAt, now)}</div>
                </div>
                <span className="font-display tabular-nums">
                  {formatLongDistance(a.distanceM, units)} {distanceUnit(units)}
                </span>
                <span className="w-16 text-right font-display tabular-nums text-ink-dim">{formatDurationShort(a.movingS)}</span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}
