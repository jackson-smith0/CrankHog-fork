import type { Rider } from '@core/community/boards'
import { PersonaAvatar } from '../../coach/PersonaAvatar'
import { friendCoach } from '../../community/friend-coach'
import { cn } from '../../ui/cn'

/** "Ray Fitzgerald" → "RF". */
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase())
    .join('') || '?'

/** A rider's face: their photo, or their initials. */
export function RiderFace({ rider, size = 'md' }: { rider: Pick<Rider, 'name' | 'photo'>; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full border border-accent bg-panel-2 font-display font-bold text-ink',
        size === 'sm' ? 'size-7 text-[10px]' : size === 'lg' ? 'size-20 text-2xl' : 'size-10 text-sm',
      )}
      aria-hidden
    >
      {rider.photo ? <img src={rider.photo} alt="" className="size-full object-cover" /> : initials(rider.name)}
    </span>
  )
}

/** Average watts across a ride, as a small filled line. */
export function PowerSpark({ trace, className }: { trace: number[]; className?: string }) {
  const max = Math.max(...trace, 1)
  const w = 240
  const h = 40
  const step = trace.length > 1 ? w / (trace.length - 1) : w
  const pts = trace.map((v, i) => `${(i * step).toFixed(1)},${(h - (v / max) * (h - 2)).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-10 w-full text-accent', className)} role="img" aria-label="Power across the ride">
      <polygon points={`0,${h} ${pts} ${w},${h}`} className="fill-current opacity-15" />
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** A friendly empty state, with what to do about it. */
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-panel px-6 py-10 text-center">
      <div className="font-display text-xl font-bold">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-ink-dim">{children}</div>}
    </div>
  )
}

/** A friend's coach's face: their head or face, or a monogram where this build doesn't offer that coach. */
export function FriendCoachAvatar({ coach }: { coach: { id: string; name: string } }) {
  return <PersonaAvatar persona={friendCoach(coach).avatar} />
}
