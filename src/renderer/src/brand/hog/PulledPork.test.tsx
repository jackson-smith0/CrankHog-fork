import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WOLVES_CALM_MS } from '@core/mascot/crank'
import { PORK_WAVE, PULLED_PORK } from '@core/pixel-road/smoker'
import { PulledPork } from './PulledPork'

let root: HTMLDivElement
/** Whether the picture loads: happy-dom never decodes an image, so the test says. */
let loads = true
beforeEach(() => {
  root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  loads = true
  Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: () => (loads ? Promise.resolve() : Promise.reject(new Error('no picture'))) })
})
/** Lets the picture finish loading. */
const loaded = () => act(async () => {})
afterEach(() => {
  cleanup()
  root.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The hooks read `matchMedia`; happy-dom doesn't have one. */
const reduceMotion = (on: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches: on, addEventListener: () => undefined, removeEventListener: () => undefined }))

const SETTLED_MS = PORK_WAVE.pictureAtMs + PORK_WAVE.settleMs

describe('the pulled pork', () => {
  it('waits for the picture, ripples the app away into it, with no words of its own, and puts the app back after', async () => {
    reduceMotion(false)
    vi.useFakeTimers()
    const { unmount } = render(<PulledPork onClose={() => undefined} />)
    // nothing happens to the app until the picture is in
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(root.style.filter).toBe('')
    await loaded()
    const pork = screen.getByRole('dialog', { name: 'Pulled pork' })
    // the app itself ripples, under the picture coming up
    expect(root.style.filter).toContain('pulled-pork-app-ripple')
    expect(screen.getByTestId('pulled-pork-wash').style.filter).toContain('pulled-pork-picture-ripple')
    expect(screen.getByAltText(PULLED_PORK)).toBeTruthy()
    expect(pork.textContent).toBe('')
    expect(pork.dataset.settled).toBeUndefined()
    act(() => vi.advanceTimersByTime(SETTLED_MS))
    expect(pork.dataset.settled).toBe('true')
    expect(screen.getByTestId('pulled-pork-wash').style.filter).toBe('')
    unmount()
    expect(root.style.filter).toBe('')
    expect(root.style.transform).toBe('')
  })

  it('closes without a sound if the picture will not load, and never touches the app', async () => {
    reduceMotion(false)
    loads = false
    const onClose = vi.fn()
    render(<PulledPork onClose={onClose} />)
    await loaded()
    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(root.style.filter).toBe('')
  })

  it('lets the clicking that smoked the board carry on, and closes on a calm click once it has settled', async () => {
    reduceMotion(false)
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(<PulledPork onClose={onClose} />)
    await loaded()
    const pork = screen.getByTestId('pulled-pork')
    // five clicks a second all the way through: none of them closes it
    for (let t = 0; t < SETTLED_MS + 1000; t += 200) {
      fireEvent.click(pork)
      act(() => vi.advanceTimersByTime(200))
    }
    expect(onClose).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(WOLVES_CALM_MS))
    fireEvent.click(pork)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('only fades in under Reduce Motion: nothing ripples or leans', async () => {
    reduceMotion(true)
    vi.useFakeTimers()
    render(<PulledPork onClose={() => undefined} />)
    await loaded()
    expect(root.style.transform).toBe('')
    expect(root.style.filter).toBe('')
    expect(screen.getByTestId('pulled-pork-wash').style.filter).toBe('')
    act(() => vi.advanceTimersByTime(PORK_WAVE.fadeMs))
    expect(screen.getByTestId('pulled-pork').dataset.settled).toBe('true')
  })

  it('keeps Tab on the picture, and gives focus back to where it was asked for once it closes', async () => {
    reduceMotion(true)
    const chat = document.createElement('textarea')
    document.body.append(chat)
    chat.focus()
    const { unmount } = render(<PulledPork onClose={() => undefined} />)
    await loaded()
    const pork = screen.getByRole('dialog', { name: 'Pulled pork' })
    expect(document.activeElement).toBe(pork)
    // nothing behind it gets Tab (on a workout, it skips an interval)
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    window.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(pork)
    unmount()
    expect(document.activeElement).toBe(chat)
    chat.remove()
  })

  it('closes on Esc, at any point', () => {
    reduceMotion(false)
    const onClose = vi.fn()
    render(<PulledPork onClose={onClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })
})
