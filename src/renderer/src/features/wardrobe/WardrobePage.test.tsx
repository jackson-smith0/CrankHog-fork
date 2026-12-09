import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeUnlocks } from '@core/wardrobe'
import { DEFAULT_SETTINGS, mergeSettings, type AppSettingsPatch } from '@shared/settings'
import type * as Settings from '../../stores/settings'
import { settingsStore } from '../../stores/settings'
import { wardrobeStore } from '../../wardrobe/store'
import { WardrobePage } from './WardrobePage'

const patches = vi.hoisted(() => [] as AppSettingsPatch[])

vi.mock('../../stores/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof Settings>()
  return {
    ...actual,
    patchSettings: async (p: AppSettingsPatch) => {
      patches.push(p)
      const s = mergeSettings(actual.settingsStore.getState(), p)
      actual.settingsStore.setState(s, true)
      return s
    },
  }
})
// no canvas or WebGL here
vi.mock('./pixel', () => ({ PixelScene: () => null, PixelSprite: () => null }))
vi.mock('./rider-still', () => ({ riderStills: () => new Promise(() => undefined), releaseStills: vi.fn(async () => undefined) }))

/** Three new unlocks, one each under Helmet, Jersey and Pants. */
const FRESH = ['helmet.leather', 'jersey.plain-red', 'pants.plain-grey']

const seenPatches = () => patches.filter((p) => p.wardrobe?.seen)
const tab = (name: string) => screen.getByRole('radio', { name: new RegExp(`^${name}`) })

beforeEach(() => {
  vi.useFakeTimers()
  patches.length = 0
  settingsStore.setState(DEFAULT_SETTINGS, true)
  const unlocks = computeUnlocks({ rides: [], achievements: new Set(['ftp-test']), journeysFinished: 0, secrets: [] })
  wardrobeStore.setState({ data: { rides: [], ftp: [], weightKg: 75, journeysFinishedBy: [], secrets: [] }, unlocks, fresh: FRESH })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the Wardrobe page', () => {
  it('counts as seen only the new items in the tabs the rider looked at, when they leave', () => {
    const { unmount } = render(<WardrobePage />)
    expect(tab('Jersey').textContent).toContain('(new)')
    expect(tab('Helmet').textContent).toContain('(new)')
    act(() => vi.advanceTimersByTime(600))
    // the open tab has been looked at: its dot goes; the others keep theirs
    expect(tab('Helmet').textContent).not.toContain('(new)')
    expect(tab('Jersey').textContent).toContain('(new)')
    // a glance at Pants on the way to Jersey doesn't count
    fireEvent.click(tab('Pants'))
    act(() => vi.advanceTimersByTime(100))
    fireEvent.click(tab('Jersey'))
    act(() => vi.advanceTimersByTime(600))
    expect(seenPatches()).toEqual([])
    unmount()
    expect(seenPatches().map((p) => p.wardrobe!.seen)).toEqual([['helmet.leather', 'jersey.plain-red']])
  })

  it('counts them as seen when the app is put away, and keeps them marked New while the rider is still here', async () => {
    render(<WardrobePage />)
    act(() => vi.advanceTimersByTime(600))
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    expect(seenPatches().map((p) => p.wardrobe!.seen)).toEqual([['helmet.leather']])
    // the store no longer counts it (the badge clears), but the tile here still says so
    act(() => wardrobeStore.setState({ fresh: FRESH.slice(1) }))
    expect(document.querySelector('[data-item="helmet.leather"]')!.textContent).toContain('New')
  })

  it("isn't cleared by React's trial unmount in development", () => {
    const { unmount } = render(
      <StrictMode>
        <WardrobePage />
      </StrictMode>,
    )
    expect(seenPatches()).toEqual([])
    act(() => vi.advanceTimersByTime(600))
    unmount()
    expect(seenPatches().map((p) => p.wardrobe!.seen)).toEqual([['helmet.leather']])
  })

  it('takes the word typed on the page, but not while a dialog is open', () => {
    render(<WardrobePage />)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.append(dialog)
    for (const key of 'spqr') fireEvent.keyDown(window, { key })
    expect(patches.filter((p) => p.wardrobe?.secrets)).toEqual([])
    dialog.remove()
    for (const key of 'spqr') fireEvent.keyDown(window, { key })
    expect(patches.filter((p) => p.wardrobe?.secrets).map((p) => p.wardrobe!.secrets)).toEqual([['spqr']])
  })
})
