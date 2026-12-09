import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkoutFilterBar } from './WorkoutFolders'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const bar = (onQuery: (q: string) => void) => (
  <WorkoutFilterBar query="" onQuery={onQuery} length="any" onLength={() => undefined} filter="all" onFilter={() => undefined} chips={[{ id: 'all', label: 'All' }]} />
)

describe('the workout search', () => {
  it('answers "pulled pork?" with the pulled pork, and clears itself once it is closed', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }))
    // happy-dom never decodes an image; the picture has to be in before it shows
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { configurable: true, value: () => Promise.resolve() })
    const onQuery = vi.fn()
    render(bar(onQuery))
    fireEvent.change(screen.getByLabelText('Search workouts'), { target: { value: 'Pulled pork?' } })
    expect(onQuery).toHaveBeenLastCalledWith('Pulled pork?')
    expect(await screen.findByRole('dialog', { name: 'Pulled pork' })).toBeTruthy()
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }))
    expect(screen.queryByRole('dialog', { name: 'Pulled pork' })).toBeNull()
    expect(onQuery).toHaveBeenLastCalledWith('')
  })

  it('searches for anything else as usual', async () => {
    const onQuery = vi.fn()
    render(bar(onQuery))
    fireEvent.change(screen.getByLabelText('Search workouts'), { target: { value: 'pork' } })
    expect(onQuery).toHaveBeenLastCalledWith('pork')
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
