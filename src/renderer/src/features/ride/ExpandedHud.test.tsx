import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { IDLE_TICK } from '@core/ride/plan'
import { rideStore } from '../../stores/ride'
import { IntervalCard } from './ExpandedHud'

const effort = { label: '20-min test effort', elapsedS: 35, remainingS: 1165, avgW: 185, targetW: 211, projectedFtpW: 176 }

afterEach(() => {
  cleanup()
  rideStore.setState({ plan: null })
})

describe('the full-window interval card', () => {
  it('shows the average so far and the projected FTP in an ERG-off test effort, not the pacing target', () => {
    act(() =>
      rideStore.setState({
        plan: { ...IDLE_TICK, segmentLabel: '20-min test effort', segmentRemainingS: 1165, segmentElapsedS: 35, targetW: 211, effort, road: { mode: 'sim', gradePct: 3 } },
      }),
    )
    render(<IntervalCard />)
    expect(screen.getByTestId('expanded-effort-avg').textContent).toBe('185W avg')
    expect(screen.getByTestId('expanded-effort-projected').textContent).toBe('Projected FTP 176 W')
    expect(screen.getByTestId('expanded-interval').textContent).not.toContain('211')
  })

  it('shows an ERG step’s target', () => {
    act(() => rideStore.setState({ plan: { ...IDLE_TICK, segmentLabel: 'Threshold', segmentRemainingS: 60, segmentElapsedS: 0, targetW: 240 } }))
    render(<IntervalCard />)
    expect(screen.getByTestId('expanded-interval').textContent).toContain('240W')
    expect(screen.queryByTestId('expanded-effort-avg')).toBeNull()
  })
})
