import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ghostFromSpeed } from '@core/community/ghost'
import type { LiveRide } from '@shared/live'
import { armFriendGhost, bindFriendGhost, friendGhostStore } from '../../community/ghost'
import { rideStore } from '../../stores/ride'
import { settingsStore } from '../../stores/settings'
import { FriendGhostReadout } from './FriendGhostReadout'

const INITIAL = rideStore.getState()
const SETTINGS = settingsStore.getState()
const at = (distanceM: number, movingS: number, state: LiveRide['state'] = 'riding') =>
  act(() => rideStore.setState({ active: true, rideId: 'r1', snapshot: { state, distanceM, movingS } as LiveRide }))

beforeEach(() => {
  rideStore.setState(INITIAL, true)
  settingsStore.setState({ ...SETTINGS, units: 'metric' }, true)
  friendGhostStore.setState({ ghost: null })
  // 10 m/s for ten minutes
  armFriendGhost({ activityId: 'a1', riderName: 'Sam', rideName: 'Box Hill loop', samples: ghostFromSpeed(new Array(600).fill(10)) })
})
afterEach(cleanup)

describe('FriendGhostReadout', () => {
  it('says the ghost is waiting before the ride, and lets the rider call it off', () => {
    render(<FriendGhostReadout />)
    expect(screen.getByTestId('friend-ghost').dataset.state).toBe('armed')
    expect(screen.getByText(/Sam’s ghost from Box Hill loop races your next free ride or workout/)).toBeTruthy()
    fireEvent.click(screen.getByTestId('friend-ghost-cancel'))
    expect(friendGhostStore.getState().ghost).toBeNull()
    expect(screen.queryByTestId('friend-ghost')).toBeNull()
  })

  it('shows the gap in metres and seconds while racing, ahead or behind', () => {
    bindFriendGhost('r1', 'free')
    render(<FriendGhostReadout />)
    at(880, 100) // the ghost is at 1000 m
    const el = screen.getByTestId('friend-ghost')
    expect(el.dataset.state).toBe('racing')
    expect(el.textContent).toContain('Sam’s ghost')
    expect(el.textContent).toContain('120 m ahead')
    expect(el.textContent).toContain('12 s')
    at(1100, 100)
    expect(el.textContent).toContain('100 m behind')
    expect(el.textContent).toContain('10 s')
    at(1002, 100)
    expect(el.textContent).toContain('level')
  })

  it('uses the rider’s units', () => {
    settingsStore.setState({ ...SETTINGS, units: 'imperial' })
    bindFriendGhost('r1', 'free')
    render(<FriendGhostReadout />)
    at(900, 100)
    expect(screen.getByTestId('friend-ghost').textContent).toContain('328 ft ahead')
  })

  it('says when the ghost has finished, and when you’ve ridden past the end of its ride', () => {
    bindFriendGhost('r1', 'free')
    render(<FriendGhostReadout />)
    at(5000, 700)
    const el = screen.getByTestId('friend-ghost')
    expect(el.textContent).toContain('has finished')
    expect(el.textContent).toContain('1 km ahead')
    expect(el.textContent).toContain('3:20')
    at(6500, 700)
    expect(el.textContent).toContain('ridden past the end of their ride')
  })

  it('shows nothing for a ride the ghost isn’t racing, or once the ride is over', () => {
    render(<FriendGhostReadout />)
    // armed while another ride is on: it waits for the next
    at(100, 10)
    expect(screen.queryByTestId('friend-ghost')).toBeNull()
    bindFriendGhost('r1', 'free')
    at(100, 10, 'finished')
    expect(screen.queryByTestId('friend-ghost')).toBeNull()
  })
})
