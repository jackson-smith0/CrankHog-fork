import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openBlock, openReport, safetyStore } from '../../community/safety'
import { SafetyDialogs } from './safety'

const calls = vi.hoisted(() => ({ report: vi.fn(async () => undefined), block: vi.fn(async () => undefined), refresh: vi.fn(async () => undefined) }))
vi.mock('../../community/client', () => ({ community: { report: calls.report, block: calls.block } }))
vi.mock('../../community/runtime', () => ({ refreshCommunity: calls.refresh }))

beforeEach(() => {
  safetyStore.setState({ report: null, block: null })
  for (const f of Object.values(calls)) f.mockClear()
})
afterEach(cleanup)

const rider = { userId: 'u1', name: 'Sam' }

describe('the report form', () => {
  it('shows its confirmation once, and only then hides what was reported, with the form gone from the store', async () => {
    // what a profile does: leave for Community, where the page mounts its own dialogs
    const seen: unknown[] = []
    const onDone = vi.fn(() => seen.push(safetyStore.getState().report))
    act(() => openReport({ kind: 'rider', id: 'u1', rider }, onDone))
    render(<SafetyDialogs />)
    fireEvent.click(screen.getByLabelText('Hateful or offensive'))
    fireEvent.click(screen.getByTestId('report-send'))
    await waitFor(() => expect(screen.getByTestId('report-done')).toBeTruthy())
    expect(calls.report).toHaveBeenCalledWith('rider', 'u1', 'offensive', null)
    // reading the confirmation: nothing has moved yet
    expect(onDone).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('report-close'))
    expect(onDone).toHaveBeenCalledWith(false)
    expect(seen).toEqual([null])
    // a second set of dialogs (the next page's) has nothing to show
    render(<SafetyDialogs />)
    expect(screen.queryByTestId('report-form')).toBeNull()
    expect(screen.queryByTestId('report-done')).toBeNull()
  })

  it('does nothing more when it’s cancelled', () => {
    const onDone = vi.fn()
    act(() => openReport({ kind: 'rider', id: 'u1', rider }, onDone))
    render(<SafetyDialogs />)
    fireEvent.click(screen.getByText('Cancel'))
    expect(onDone).not.toHaveBeenCalled()
    expect(safetyStore.getState().report).toBeNull()
  })
})

describe('the block question', () => {
  it('is gone from the store before whatever comes next runs', async () => {
    const seen: unknown[] = []
    act(() => openBlock(rider, () => seen.push(safetyStore.getState().block)))
    render(<SafetyDialogs />)
    fireEvent.click(screen.getByTestId('block-confirm'))
    await waitFor(() => expect(seen).toEqual([null]))
    expect(calls.block).toHaveBeenCalledWith('u1')
  })
})
