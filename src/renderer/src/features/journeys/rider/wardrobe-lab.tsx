import { StrictMode, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { CATALOG, DEFAULT_OUTFIT, itemById, resolveLook, unlockLabel, type Outfit, type Slot, type WardrobeItem } from '@core/wardrobe'
import '../../../styles.css'
import { renderStills, type Still } from './wardrobe-stills'

// The wardrobe lab (wardrobe-lab.html, dev only): every item in the wardrobe
// on the default rider, in 2D on both themes and in 3D from two sides, with
// its draft unlock rule. `?only=<slot>` shows one section.

type Theme = 'night' | 'day'
const ACCENT: Record<Theme, string> = { night: '#77c3ff', day: '#1e59cd' }


/** The 2D rider: on Ray's main that's the Pixel Road sprite, which the wardrobe is being ported to. */
function Rider2D(_: { outfit: Partial<Outfit>; theme: Theme; height: number; photo?: boolean }) {
  return null
}

function Img({ src, w }: { src: string | undefined; w: number }) {
  return src ? <img src={src} width={w} style={{ borderRadius: 6, display: 'block' }} /> : <div style={{ width: w, height: w * 0.75, borderRadius: 6, background: '#0002' }} />
}

function Card({ title, sub, outfit, stills, photo }: { title: string; sub: string; outfit: Partial<Outfit>; stills: Record<string, Still> | null; photo?: boolean }) {
  const key = JSON.stringify(outfit)
  return (
    <section className="rounded-2xl border border-line bg-panel p-3" data-card={key}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <span className="text-xs text-ink-dim">{sub}</span>
      </div>
      <div className="flex items-end gap-2">
        <Rider2D outfit={outfit} theme="night" height={208} photo={photo} />
        <Rider2D outfit={outfit} theme="day" height={208} photo={photo} />
        <div className="flex flex-col gap-2">
          <Rider2D outfit={outfit} theme="night" height={104} photo={photo} />
          <Rider2D outfit={outfit} theme="day" height={104} photo={photo} />
        </div>
        <Img src={stills?.[key]?.side} w={300} />
        <Img src={stills?.[key]?.three} w={300} />
        <Img src={stills?.[key]?.chase} w={300} />
      </div>
    </section>
  )
}

function Swatches({ slot, stills }: { slot: 'jersey' | 'pants'; stills: Record<string, Still> | null }) {
  const items = CATALOG.filter((i) => i.slot === slot && i.swatch)
  return (
    <div className="grid grid-cols-4 gap-3">
      {items.map((i) => {
        const outfit = { ...DEFAULT_OUTFIT, [slot]: i.id }
        return (
          <section key={i.id} className="rounded-2xl border border-line bg-panel p-3">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 className="font-display text-base font-semibold">{i.name}</h3>
              <span className="text-xs text-ink-dim">{unlockLabel(i.unlock, 'metric')}</span>
            </div>
            <div className="flex items-end gap-2">
              <Rider2D outfit={outfit} theme="night" height={104} />
              <Rider2D outfit={outfit} theme="day" height={104} />
            </div>
            <div className="mt-2">
              <Img src={stills?.[JSON.stringify(outfit)]?.three} w={290} />
            </div>
          </section>
        )
      })}
    </div>
  )
}

const SLOT_TITLE: Record<Slot, string> = { helmet: 'Helmets', jersey: 'Jerseys', pants: 'Pants', bike: 'Bikes' }

const OUTFITS: { title: string; outfit: Outfit; photo?: boolean }[] = [
  { title: 'Default, with a photo', outfit: DEFAULT_OUTFIT, photo: true },
  { title: 'Climber', outfit: { helmet: 'helmet.climber', jersey: 'jersey.dots', pants: 'pants.bibs-black', bike: 'bike.steel' } },
  { title: 'Time trial', outfit: { helmet: 'helmet.aero', jersey: 'jersey.lanes', pants: 'pants.tights', bike: 'bike.tt' } },
  { title: 'Track sprinter', outfit: { helmet: 'helmet.visor', jersey: 'jersey.hoops', pants: 'pants.panel', bike: 'bike.track' }, photo: true },
  { title: 'Retro', outfit: { helmet: 'helmet.leather', jersey: 'jersey.sash', pants: 'pants.knickers', bike: 'bike.steel' } },
  { title: 'The Roman set', outfit: { helmet: 'helmet.crested', jersey: 'jersey.cuirass', pants: 'pants.greaves', bike: 'bike.chariot' } },
  { title: 'The Roman set, with a photo', outfit: { helmet: 'helmet.crested', jersey: 'jersey.cuirass', pants: 'pants.greaves', bike: 'bike.chariot' }, photo: true },
]

const itemOutfit = (i: WardrobeItem): Outfit => ({ ...DEFAULT_OUTFIT, [i.slot]: i.id })

/** Every outfit the page shows, for the 3D stills. */
function allOutfits(only: string | null): Outfit[] {
  const list: Outfit[] = []
  for (const i of CATALOG) if (!only || i.slot === only) list.push(itemOutfit(i))
  if (!only) list.push(...OUTFITS.map((o) => o.outfit))
  const seen = new Set<string>()
  return list.filter((o) => !seen.has(JSON.stringify(o)) && seen.add(JSON.stringify(o)))
}

function Lab() {
  const only = new URLSearchParams(location.search).get('only')
  const [stills, setStills] = useState<Record<string, Still> | null>(null)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void renderStills(
      allOutfits(only).map((o) => ({ key: JSON.stringify(o), look: resolveLook(o, ACCENT.night) })),
      (s) => setStills({ ...s }),
    ).then(() => document.body.setAttribute('data-stills', 'done'))
  }, [only])
  const section = (title: string, children: ReactNode, id: string) => (
    <div key={id} className="mb-8" data-section={id}>
      <h2 className="font-display mb-3 text-2xl font-semibold">{title}</h2>
      {children}
    </div>
  )
  const slots = (['helmet', 'jersey', 'pants', 'bike'] as const).filter((s) => !only || s === only)
  return (
    <div className="min-h-screen bg-bg p-6 text-ink">
      <h1 className="font-display mb-1 text-3xl font-semibold">Wardrobe study</h1>
      <p className="mb-6 text-sm text-ink-dim">Each item on the default rider. 2D at twice and at ride-along size, Night and Track day; 3D side, three-quarter and chase.</p>
      {slots.map((slot) =>
        section(
          SLOT_TITLE[slot],
          <>
            <div className="grid grid-cols-1 gap-3">
              {CATALOG.filter((i) => i.slot === slot && !i.swatch).map((i) => (
                <Card key={i.id} title={i.name} sub={unlockLabel(i.unlock, 'metric')} outfit={itemOutfit(i)} stills={stills} />
              ))}
            </div>
            {(slot === 'jersey' || slot === 'pants') && (
              <div className="mt-4">
                <h3 className="font-display mb-2 text-lg font-semibold">Early colours</h3>
                <Swatches slot={slot} stills={stills} />
              </div>
            )}
          </>,
          slot,
        ),
      )}
      {!only &&
        section(
          'Outfits',
          <div className="grid grid-cols-1 gap-3">
            {OUTFITS.map((o) => (
              <Card key={o.title} title={o.title} sub={Object.values(o.outfit).map((id) => itemById(id)!.name).join(' · ')} outfit={o.outfit} stills={stills} photo={o.photo} />
            ))}
          </div>,
          'outfits',
        )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
)
