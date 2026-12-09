import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, Volume2 } from 'lucide-react'
import { MAX_CUSTOM_COACHES, customCoachMeta, instructionsProblem, isCustomCoachId, previewLine, type CustomCoach } from '@core/coach'
import { PROFESSIONAL, type CoachLine, type CoachTrigger, type PersonaMeta } from '@core/persona'
import type { BeepPrefs, CoachPrefs, FuelingPrefs } from '@shared/settings'
import { kokoroVoice } from '@core/voice/kokoro-voices'
import { listVoices, naturalVoiceFor, onVoicesChanged, resolveVoice, speak } from '../../audio/tts'
import { useNaturalVoices, warmNaturalVoices } from '../../audio/natural-voices'
import { PersonaAvatar } from '../../coach/PersonaAvatar'
import { aiReady } from '../../coach/quips'
import { watchdogMs } from '../../coach/speech-queue'
import { CoachToon } from '../../coach/toon/CoachToon'
import { toonFor } from '../../coach/toon/heads'
import { getRuntime } from '../../runtime/composition'
import { patchSettings, useSettings } from '../../stores/settings'
import { Button } from '../../ui/Button'
import { cn } from '../../ui/cn'
import { Field, Section, Select, Slider, Switch } from '../../ui/form'
import { availablePacks } from '../../coach/available'
import { useCoachPack, useCustomCoaches, useLinesStatus } from '../../coach/custom'
import { CustomCoachDialog } from './CustomCoachDialog'
import { Segmented, type SegmentedOption } from '../../ui/Segmented'
import { NaturalVoiceSelect, VoiceEngineField } from './NaturalVoices'

const SPICE: readonly { label: string; hint: string }[] = [
  { label: 'Gentle', hint: 'Encouragement with a wink.' },
  { label: 'Cheeky', hint: 'Light teasing.' },
  { label: 'Snarky', hint: 'A proper roast, still friendly.' },
  { label: 'Savage', hint: 'No mercy for your excuses.' },
  { label: 'Feral', hint: 'Everything the persona has.' },
]
const PROFANITY: SegmentedOption<CoachPrefs['profanity']>[] = [
  { value: 'clean', label: 'Clean', hint: 'No swearing at all.' },
  { value: 'mild', label: 'Mild', hint: 'Damn, hell and bloody.' },
  { value: 'unhinged', label: 'Unhinged', hint: 'Maximum profanity, no language limits. The coach reaches for its sweariest lines first.' },
]
const PROFANITY_HINT: Record<CoachPrefs['profanity'], string> = {
  clean: 'Every line stays clean.',
  mild: 'Light swearing only (damn, hell, bloody).',
  unhinged: 'Maximum profanity, no word filter at all.',
}

const RIDE_ALONG: SegmentedOption<CoachPrefs['rideAlong']>[] = [
  { value: 'open', label: 'Show', hint: 'You, your coach and Sir Loin on a 16-bit road.' },
  { value: 'minimized', label: 'Folded', hint: 'A one-line strip with the gap and the mute button.' },
  { value: 'off', label: 'Off', hint: 'Coach lines go back to the cue banner.' },
]

const ON_ROAD: SegmentedOption<CoachPrefs['onRoad']>[] = [
  { value: 'alongside', label: 'Beside you', hint: 'Right next to you the whole ride.' },
  { value: 'average', label: 'Your average', hint: 'Holding your average power for the ride: above it you pull away, below it they do.' },
  { value: 'target', label: 'The target', hint: "Holding the workout's target (an easy pace on a free ride): push harder and you drop them." },
  { value: 'off', label: 'Not shown', hint: 'No coach on the 3D road. The Pixel Road still has them beside you.' },
]

function PersonaTile({ meta, selected, onPick, sub }: { meta: PersonaMeta; selected: boolean; onPick: () => void; sub?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      data-testid={`persona-${meta.id}`}
      className={cn(
        'no-drag flex size-full min-w-0 items-start gap-3 rounded-xl border px-3 pb-3 pt-2.5 text-left transition-colors',
        selected ? 'border-accent bg-accent/10' : 'border-line bg-panel-2 hover:border-line-strong',
      )}
    >
      <PersonaAvatar persona={meta} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 pr-6 text-sm font-semibold">
          <span className="truncate">{meta.name}</span>
          {selected && <Check className="size-3.5 shrink-0 text-accent" aria-label="Selected" />}
        </div>
        <div className="mt-0.5 text-xs leading-snug text-ink-dim">{sub ?? meta.tagline}</div>
      </div>
    </button>
  )
}

/** A custom coach's tile: picks it, with a pencil to edit it. */
function CustomTile({ coach, selected, onPick, onEdit }: { coach: CustomCoach; selected: boolean; onPick: () => void; onEdit: () => void }) {
  const status = useLinesStatus(coach.id)
  const meta = customCoachMeta(coach)
  return (
    <div className="relative min-w-0">
      <PersonaTile meta={meta} selected={selected} onPick={onPick} sub={status === 'writing' ? 'Writing their lines…' : undefined} />
      <Button size="iconSm" variant="ghost" className="absolute right-1 top-1" aria-label={`Edit ${coach.name}`} onClick={onEdit} data-testid={`persona-edit-${coach.id}`}>
        <Pencil className="size-3.5" />
      </Button>
    </div>
  )
}

const SPICE_OPTIONS: SegmentedOption<string>[] = SPICE.map((s, i) => ({ value: String(i + 1), label: `${i + 1} ${s.label}`, hint: s.hint }))

const MOMENT: Partial<Record<CoachTrigger, string>> = {
  segment_start: 'Interval start',
  countdown_10s: '10-second countdown',
  halfway: 'Halfway',
  last_minute: 'Last minute',
  under_target: 'Under target',
  cadence_sag: 'Cadence sagging',
  segment_end_success: 'Interval done',
  segment_end_failed: 'Interval missed',
  pr: 'New record',
  ride_start: 'Ride start',
  workout_complete: 'Workout done',
  idle_banter: 'Banter',
}

export function CoachSection() {
  const c = useSettings((s) => s.coach)
  const fuel = useSettings((s) => s.fueling)
  const set = (patch: Partial<CoachPrefs>) => void patchSettings({ coach: { ...c, ...patch } })
  const setFuel = (patch: Partial<FuelingPrefs>) => void patchSettings({ fueling: { ...fuel, ...patch } })
  const beeps = useSettings((s) => s.beeps)
  const setBeeps = (patch: Partial<BeepPrefs>) => void patchSettings({ beeps: { ...beeps, ...patch } })

  const [voices, setVoices] = useState(() => listVoices())
  useEffect(() => onVoicesChanged(() => setVoices(listVoices())), [])
  const voicesStatus = useNaturalVoices((s) => s)
  const naturalOn = c.voiceEngine === 'natural' && voicesStatus.state === 'ready'
  // load the voice engine now, so "Hear a sample" doesn't wait for it
  useEffect(() => {
    if (naturalOn) warmNaturalVoices()
  }, [naturalOn])

  // "Use AI" only makes sense once a provider is set up (Settings → AI)
  const [ai, setAi] = useState(false)
  useEffect(() => {
    let live = true
    void aiReady().then((ok) => {
      if (live) setAi(ok)
    })
    return () => {
      live = false
    }
  }, [])

  const [sample, setSample] = useState<{ personaId: string; line: CoachLine | null } | null>(null)
  // the caricature says the sample: which line, and whether the voice is still going
  const [talk, setTalk] = useState<{ key: string; speaking: boolean; words: number } | null>(null)

  const persona = useCoachPack(c.personaId)
  const customs = useCustomCoaches()
  // null: closed; 'new', or the coach being edited
  const [editing, setEditing] = useState<CustomCoach | 'new' | null>(null)
  const meta = persona.meta
  const personaVoice = resolveVoice(voices, null, meta.voiceHint)
  const naturalVoice = naturalOn ? naturalVoiceFor(c, meta.voiceHint) : null
  const voiceLabel = naturalVoice ? kokoroVoice(naturalVoice)!.name : (c.voiceName ?? personaVoice?.name ?? 'system default')
  const shown = sample?.personaId === meta.id ? sample : null
  const spice = SPICE[c.spice - 1] ?? SPICE[2]!

  const toon = toonFor(meta.id)

  const preview = () => {
    const line = previewLine(persona, { spice: c.spice, profanity: c.profanity })
    setSample({ personaId: meta.id, line })
    if (!line) return
    const key = `sample-${performance.now()}`
    const update = (patch: (t: { key: string; speaking: boolean; words: number }) => Partial<{ speaking: boolean; words: number }>) =>
      setTalk((t) => (t?.key === key ? { ...t, ...patch(t) } : t))
    const done = () => update(() => ({ speaking: false }))
    const spoke = speak(line.speech, { prefs: c, hint: meta.voiceHint, interrupt: true, onEnd: done, onWord: () => update((t) => ({ words: t.words + 1 })) })
    setTalk({ key, speaking: spoke, words: 0 })
    // some voices never say they're done
    if (spoke) setTimeout(done, watchdogMs(line.speech))
  }

  return (
    <>
      <Section title="Coach" description="Who talks to you during rides, and how hard they roast you. The canned lines work offline. Nothing is off limits except telling you to hurt yourself, and signs of distress switch any coach to calm, plain support.">
        <Field label="Coach on">
          <Switch checked={c.enabled} onChange={(v) => set({ enabled: v })} label={c.enabled ? 'Talking' : 'Silent'} />
        </Field>
        <Field label="Persona">
          {/* columns follow the space the field has, not the window */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2" role="group" aria-label="Persona">
            {availablePacks().map((p) => (
              <PersonaTile key={p.meta.id} meta={p.meta} selected={p.meta.id === meta.id} onPick={() => set({ personaId: p.meta.id })} />
            ))}
            {customs.map((cc) => (
              <CustomTile key={cc.id} coach={cc} selected={cc.id === meta.id} onPick={() => set({ personaId: cc.id })} onEdit={() => setEditing(cc)} />
            ))}
            {customs.length < MAX_CUSTOM_COACHES && (
              <button
                type="button"
                onClick={() => setEditing('new')}
                data-testid="persona-add-custom"
                className="no-drag flex min-w-0 items-start gap-3 rounded-xl border border-dashed border-line-strong px-3 pb-3 pt-2.5 text-left text-ink-dim transition-colors hover:border-accent hover:text-ink"
              >
                <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-panel-2">
                  <Plus className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">Custom coach</span>
                  <span className="mt-0.5 block text-xs leading-snug">Your own: a name, a photo and a personality.</span>
                </span>
              </button>
            )}
          </div>
          <CustomCoachDialog coach={editing === 'new' ? null : editing} ai={ai} open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} />
        </Field>
        <Field label="Sample" hint="A line from a typical moment of a ride, at your spice level.">
          <div className="flex items-center gap-3">
            {toon ? (
              <CoachToon
                heads={toon.heads}
                setKey={meta.id}
                tie={toon.tie}
                lineKey={shown?.line && talk ? talk.key : null}
                text={shown?.line?.text ?? ''}
                speaking={talk?.speaking ?? false}
                words={talk?.words ?? 0}
                height={112}
                label={`${meta.name}, riding a bike`}
              />
            ) : (
              <PersonaAvatar persona={meta} size="lg" />
            )}
            <div className="min-w-0">
              <div className="font-semibold">{meta.name}</div>
              <div className="text-xs text-ink-dim">Voice: {voiceLabel}</div>
            </div>
            <Button size="sm" className="ml-auto" onClick={preview} data-testid="coach-preview">
              <Volume2 className="size-3.5" /> Hear a sample
            </Button>
          </div>
          {shown?.line && (
            <figure className="mt-3 rounded-xl border border-line bg-panel-2 px-4 py-3" data-testid="coach-sample">
              <blockquote className="text-sm leading-relaxed">“{shown.line.text}”</blockquote>
              <figcaption className="mt-1 text-xs text-ink-faint">{MOMENT[shown.line.trigger] ?? shown.line.trigger}</figcaption>
            </figure>
          )}
          {shown && !shown.line && (
            <div className="mt-3 text-xs text-ink-faint">
              {isCustomCoachId(meta.id) ? 'No lines that fit your settings yet. Give them some of their own, or let your AI write them.' : 'Nothing fits this spice level. Try another one.'}
            </div>
          )}
        </Field>
        <Field label="Spice" hint={persona === PROFESSIONAL ? 'Professional ignores spice: always straight cues.' : spice.hint}>
          <Segmented ariaLabel="Spice level" className="flex-wrap" value={String(c.spice)} options={SPICE_OPTIONS} onChange={(v) => set({ spice: Number(v) })} />
        </Field>
        <Field label="Profanity" hint={persona === PROFESSIONAL ? 'Professional never swears, whatever you pick.' : PROFANITY_HINT[c.profanity]}>
          <Segmented ariaLabel="Profanity" value={c.profanity} options={PROFANITY} onChange={(v) => set({ profanity: v })} />
        </Field>
        <Field label="Pixel road" hint="A 16-bit road on the ride screen where your coach bikes with you and says their lines. You can fold it during a ride.">
          <Segmented ariaLabel="Pixel road" value={c.rideAlong} options={RIDE_ALONG} onChange={(v) => set({ rideAlong: v })} />
        </Field>
        <Field label="Where the coach rides" hint="On the 3D road and on the Pixel Road.">
          <Segmented ariaLabel="Where the coach rides" value={c.onRoad} options={ON_ROAD} onChange={(v) => set({ onRoad: v })} />
        </Field>
        <Field
          label="Notes for every coach"
          hint="What any coach should know in chats, debriefs and the fitness overview, whoever you pick: goals, injuries, your week. Each coach you make can also have a master prompt of its own."
        >
          <CoachNotes notes={c.notes} onSave={(notes) => set({ notes })} />
        </Field>
        {ai && (
          <Field label="Use AI for fresh lines" hint="At the start of each ride, asks your AI provider for new lines in this persona's style. If the AI is slow or says no, the canned lines carry the ride.">
            <Switch checked={c.useAi} onChange={(v) => set({ useAi: v })} label={c.useAi ? 'On' : 'Off'} />
          </Field>
        )}
      </Section>

      <Section title="Voice" description="Spoken on this Mac; nothing leaves it. Press C or the mute button during a ride to mute. Safety prompts still come through.">
        <Field label="Speak lines">
          <Switch checked={c.voice} onChange={(v) => set({ voice: v })} label={c.voice ? 'On' : 'Text only'} />
        </Field>
        <VoiceEngineField engine={c.voiceEngine} status={voicesStatus} onEngine={(voiceEngine) => set({ voiceEngine })} />
        {naturalOn ? (
          <Field label="Voice" hint={`${meta.name} has a natural voice of its own unless you choose one for every coach.`}>
            <div className="flex items-center gap-2">
              <NaturalVoiceSelect value={c.naturalVoice} coachName={meta.name} hint={meta.voiceHint} macFallback={personaVoice?.name ?? null} onChange={(naturalVoice) => set({ naturalVoice })} />
              <Button size="sm" onClick={preview}>
                <Volume2 className="size-3.5" /> Test
              </Button>
            </div>
          </Field>
        ) : (
          <Field label="Voice" hint={`${meta.name} picks its favourite from the voices on this Mac unless you choose one.`}>
            <div className="flex items-center gap-2">
              <Select aria-label="Voice" className="min-w-0 max-w-sm flex-1" value={c.voiceName ?? ''} onChange={(e) => set({ voiceName: e.target.value || null })}>
                <option value="">Persona default{personaVoice ? ` (${personaVoice.name})` : ''}</option>
                {c.voiceName && !voices.some((v) => v.name === c.voiceName) && <option value={c.voiceName}>{c.voiceName} (not installed)</option>}
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </Select>
              <Button size="sm" onClick={preview}>
                <Volume2 className="size-3.5" /> Test
              </Button>
            </div>
            {voices.length === 0 && <div className="mt-2 text-xs text-ink-faint">No voices listed yet; macOS loads them on first use.</div>}
          </Field>
        )}
        <Field label="Speed">
          <Slider ariaLabel="Speech rate" value={c.rate} min={0.6} max={1.6} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => set({ rate: v })} />
        </Field>
        <Field label="Volume">
          <Slider ariaLabel="Speech volume" value={c.volume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ volume: v })} />
        </Field>
      </Section>

      <Section title="Countdown beeps" description="A short beep 3, 2 and 1 seconds before each workout interval ends, and a longer one as the next begins. They keep going when the coach is muted or off.">
        <Field label="Beeps">
          <Switch checked={beeps.enabled} onChange={(v) => setBeeps({ enabled: v })} label={beeps.enabled ? 'On' : 'Off'} />
        </Field>
        <Field label="Volume">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <Slider ariaLabel="Beep volume" value={beeps.volume} min={0.05} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => setBeeps({ volume: v })} />
            </div>
            <Button size="sm" onClick={() => getRuntime().beeps.preview()} disabled={!beeps.enabled} aria-label="Test beeps" data-testid="beeps-test">
              <Volume2 className="size-3.5" /> Test
            </Button>
          </div>
        </Field>
      </Section>

      <Section title="Fuel and drink reminders" description="Said by your coach, in easy moments only: never in the middle of a hard effort or in the last five minutes.">
        <Field label="Reminders">
          <Switch checked={fuel.enabled} onChange={(v) => setFuel({ enabled: v })} label={fuel.enabled ? 'On' : 'Off'} />
        </Field>
        <Field label="Carbs per hour" hint="For rides planned longer than an hour: one reminder per 20 g, every 15 to 40 minutes.">
          <Slider ariaLabel="Carbs per hour" value={fuel.carbsPerHourG} min={0} max={120} step={5} format={(v) => (v === 0 ? 'off' : `${v} g/h`)} onChange={(v) => setFuel({ carbsPerHourG: v })} />
        </Field>
        <Field label="Drink every">
          <Slider ariaLabel="Drink every" value={fuel.drinkEveryMin} min={5} max={60} step={5} format={(v) => `${v} min`} onChange={(v) => setFuel({ drinkEveryMin: v })} />
        </Field>
      </Section>
    </>
  )
}

const MAX_COACH_NOTES = 4000

/** The notes for every coach, saved when the box loses focus rather than on every key. */
function CoachNotes({ notes, onSave }: { notes: string; onSave: (notes: string) => void }) {
  const [draft, setDraft] = useState(notes)
  const problem = instructionsProblem(draft)
  const save = () => {
    if (problem === null && draft.trim() !== notes.trim()) onSave(draft.trim())
  }
  return (
    <>
      <textarea
        className="no-drag h-28 w-full resize-y rounded-xl border border-line bg-panel-2 px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
        value={draft}
        maxLength={MAX_COACH_NOTES}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        placeholder="Racing a gravel 100 in May. Two young kids, so weekday sessions stay under an hour."
        aria-label="Notes for every coach"
        aria-invalid={problem !== null}
        data-testid="coach-notes"
      />
      <div className="mt-1 flex justify-between gap-3 text-xs text-ink-faint">
        <span className="text-bad">{problem}</span>
        <span className="font-display tabular-nums">
          {draft.length.toLocaleString()} / {MAX_COACH_NOTES.toLocaleString()}
        </span>
      </div>
    </>
  )
}
