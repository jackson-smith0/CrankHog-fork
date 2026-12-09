import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Lock } from 'lucide-react'
import { DEFAULT_OUTFIT, inscribes, itemsFor, keyMatcher, progressLabel, resolveLook, ROMAN_SECRET, unlockLabel, type Look, type Slot, type WardrobeItem } from '@core/wardrobe'
import { patchSettings, settingsStore, useSettings } from '../../stores/settings'
import { WARDROBE_ACCENT, useWardrobe, wardrobeStore } from '../../wardrobe/store'
import { Button } from '../../ui/Button'
import { Card } from '../../ui/Card'
import { PageHeader } from '../../ui/PageHeader'
import { Segmented } from '../../ui/Segmented'
import { cn } from '../../ui/cn'
import { PixelScene, PixelSprite } from './pixel'
import { riderStills } from './rider-still'

// The Wardrobe: what the rider wears on the road, the same on the Pixel Road
// and in 3D. Items open as they ride (worked out from their rides, never
// stored); a locked one says how to earn it and how far along they are. The
// Roman set isn't listed until it's found: SPQR typed on this page, or written
// into the field a long press on the rider brings up (the iPhone has no keys).

const SLOTS: { value: Slot; label: string }[] = [
  { value: 'helmet', label: 'Helmet' },
  { value: 'jersey', label: 'Jersey' },
  { value: 'pants', label: 'Pants' },
  { value: 'bike', label: 'Bike' },
]
/** How long a press on the rider takes to bring up the inscription, ms. */
const LONG_PRESS_MS = 700

/** The default rider in one item, for its tile. */
const itemLook = (item: WardrobeItem): Look => resolveLook({ ...DEFAULT_OUTFIT, [item.slot]: item.id }, WARDROBE_ACCENT)

/** Counts every unlock the rider has as seen. */
async function markSeen(): Promise<void> {
  const fresh = wardrobeStore.getState().fresh
  if (fresh.length === 0) return
  const w = settingsStore.getState().wardrobe
  await patchSettings({ wardrobe: { ...w, seen: [...new Set([...w.seen, ...fresh])].slice(-200) } })
}

/** Adds the secret to the rider's wardrobe settings; false when it was already found. */
async function findSecret(): Promise<boolean> {
  const w = settingsStore.getState().wardrobe
  if (w.secrets.includes(ROMAN_SECRET)) return false
  await patchSettings({ wardrobe: { ...w, secrets: [...w.secrets, ROMAN_SECRET] } })
  return true
}

function RiderStill({ look }: { look: Look }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    riderStills(look, ['three'])
      .then((s) => live && setSrc(s.three))
      .catch((e: unknown) => console.error('[wardrobe] the 3D rider could not be drawn', e))
    return () => {
      live = false
    }
  }, [look])
  return src ? <img src={src} alt="" className="h-auto w-full rounded-lg" /> : <div className="aspect-[4/3] w-full rounded-lg bg-panel-2" />
}

function ItemTile({ item, worn, open, fresh, note, onWear, compact }: { item: WardrobeItem; worn: boolean; open: boolean; fresh: boolean; note: string; onWear: () => void; compact?: boolean }) {
  const look = useMemo(() => itemLook(item), [item])
  return (
    <button
      type="button"
      onClick={onWear}
      disabled={!open}
      aria-pressed={worn}
      data-item={item.id}
      className={cn(
        'no-drag flex flex-col items-center gap-1.5 rounded-xl border bg-panel-2 p-2 text-left transition-colors',
        worn ? 'border-accent ring-2 ring-accent' : 'border-line hover:border-line-strong',
        !open && 'cursor-default',
      )}
    >
      <PixelSprite look={look} scale={compact ? 1 : 2} className={cn(!open && 'opacity-40 grayscale')} />
      <span className="flex w-full items-center gap-1.5 text-sm font-semibold">
        {!open && <Lock className="size-3.5 shrink-0 text-ink-faint" aria-hidden />}
        <span className="truncate">{item.name}</span>
        {worn && <Check className="ml-auto size-4 shrink-0 text-accent" aria-label="Wearing" />}
        {fresh && !worn && <span className="eyebrow ml-auto rounded-sm bg-accent px-1 text-on-accent">New</span>}
      </span>
      {note && <span className="w-full text-xs leading-snug text-ink-faint">{note}</span>}
    </button>
  )
}

export function WardrobePage() {
  const [slot, setSlot] = useState<Slot>('helmet')
  const [inscribing, setInscribing] = useState(false)
  const [inscription, setInscription] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const units = useSettings((s) => s.units)
  const wardrobe = useSettings((s) => s.wardrobe)
  const unlocks = useWardrobe((s) => s.unlocks)
  const worn = useWardrobe((s) => s.worn)
  const look = useWardrobe((s) => s.look)
  const fresh = useWardrobe((s) => s.fresh)
  const loaded = useWardrobe((s) => s.data !== null)
  // new unlocks stay marked "New" while the rider is here, and count as seen once they leave (the badge clears then)
  const newHere = useMemo(() => new Set(fresh), [fresh])
  useEffect(() => () => void markSeen(), [])

  const reveal = async () => {
    setInscribing(false)
    setInscription('')
    setNotice((await findSecret()) ? 'Something old turned up at the back of the wardrobe.' : 'It has already answered you.')
  }

  // the word, typed anywhere on the page but in a text field
  useEffect(() => {
    const match = keyMatcher()
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (match(e.key)) void reveal()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // a long press on the rider brings up the inscription
  const press = useRef<number | null>(null)
  const startPress = () => {
    if (press.current !== null) window.clearTimeout(press.current)
    press.current = window.setTimeout(() => setInscribing(true), LONG_PRESS_MS)
  }
  const endPress = () => {
    if (press.current !== null) window.clearTimeout(press.current)
    press.current = null
  }
  const inscribe = (e: FormEvent) => {
    e.preventDefault()
    if (inscribes(inscription)) void reveal()
    else {
      setInscribing(false)
      setInscription('')
      setNotice('Nothing happens.')
    }
  }

  const wear = (item: WardrobeItem) => {
    const w = settingsStore.getState().wardrobe
    void patchSettings({ wardrobe: { ...w, outfit: { ...w.outfit, [item.slot]: item.id } } })
  }

  const items = itemsFor(slot).filter((i) => i.unlock.kind !== 'secret' || unlocks.unlocked.has(i.id))
  const designs = items.filter((i) => !i.swatch)
  const colours = items.filter((i) => i.swatch)
  const note = (i: WardrobeItem): string => {
    if (unlocks.unlocked.has(i.id)) return i.unlock.kind === 'secret' ? 'Found' : ''
    const p = unlocks.progress[i.id]
    const how = unlockLabel(i.unlock, units)
    return p && p.value > 0 ? `${how}. ${progressLabel(i.unlock, p, units)}` : how
  }
  const tile = (i: WardrobeItem, compact?: boolean) => (
    <ItemTile key={i.id} item={i} worn={worn[i.slot] === i.id} open={unlocks.unlocked.has(i.id)} fresh={newHere.has(i.id)} note={note(i)} onWear={() => wear(i)} compact={compact} />
  )
  const chose = wardrobe.outfit[slot]
  const fallback = chose !== worn[slot]

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 md:px-8" data-testid="wardrobe-page">
      <PageHeader title="Wardrobe" subtitle="What you wear on the road, on the Pixel Road and in 3D. Ride to earn more." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <Card
            className="select-none overflow-hidden p-3"
            onPointerDown={startPress}
            onPointerUp={endPress}
            onPointerLeave={endPress}
            onPointerCancel={endPress}
            onContextMenu={(e) => e.preventDefault()}
            data-testid="wardrobe-preview"
          >
            <PixelScene look={look} night={0} scale={3} className="w-full" />
            <div className="mt-3">
              <RiderStill look={look} />
            </div>
          </Card>
          {inscribing && (
            <form onSubmit={inscribe} className="flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1 text-sm">
                <span className="eyebrow text-ink-faint">Inscribe</span>
                <input
                  autoFocus
                  value={inscription}
                  onChange={(e) => setInscription(e.target.value)}
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  className="rounded-lg border border-line-strong bg-panel-2 px-3 py-2 font-display text-lg tracking-widest"
                  data-testid="wardrobe-inscribe"
                />
              </label>
              <Button type="submit">Inscribe</Button>
            </form>
          )}
          {notice && (
            <p className="text-sm text-ink-dim" role="status" data-testid="wardrobe-notice">
              {notice}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Segmented value={slot} onChange={setSlot} options={SLOTS} ariaLabel="What to change" className="self-start" />
          {fallback && loaded && <p className="text-sm text-ink-dim">Your choice here isn't open on this device yet, so you're wearing the default until it is.</p>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">{designs.map((i) => tile(i))}</div>
          {colours.length > 0 && (
            <>
              <h2 className="font-display text-lg font-semibold">Colours</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">{colours.map((i) => tile(i, true))}</div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
