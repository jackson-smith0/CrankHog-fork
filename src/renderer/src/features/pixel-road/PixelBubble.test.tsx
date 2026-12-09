import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRIORITY } from '@core/persona'
import { BUBBLE_MS } from '../../coach/ride-along/use-bubble'
import { coachTalkStore, markLine } from '../../coach/talk'
import { PixelBubble } from './PixelBubble'

beforeEach(() => {
  vi.useFakeTimers()
  coachTalkStore.setState({ line: null, speaking: false, words: 0, muted: false })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const say = (text: string, personaId: string | null, priority: number = PRIORITY.banter) => act(() => markLine(text, personaId, priority))

describe('the Pixel Road speech bubble', () => {
  it('shows the coach’s line, then lets it go after a few seconds', () => {
    render(<PixelBubble personaId="drill-sergeant" coachOn muted={false} />)
    expect(screen.queryByTestId('pixel-bubble')).toBeNull()
    say('Hold it. Hold it.', 'drill-sergeant')
    expect(screen.getByTestId('pixel-bubble').textContent).toContain('Hold it.')
    expect(screen.getByRole('status')).not.toBeNull()
    act(() => vi.advanceTimersByTime(BUBBLE_MS + 1000))
    expect(screen.queryByTestId('pixel-bubble')).toBeNull()
  })

  it('leaves safety prompts, notices and caricature coaches to the banner', () => {
    render(<PixelBubble personaId="drill-sergeant" coachOn muted={false} />)
    say('Ease off and take a breather.', 'drill-sergeant', PRIORITY.safety)
    expect(screen.queryByTestId('pixel-bubble')).toBeNull()
    say('Coach muted. Press C to unmute.', null, PRIORITY.cue)
    expect(screen.queryByTestId('pixel-bubble')).toBeNull()
    say('Weeks away.', 'bibi')
    expect(screen.queryByTestId('pixel-bubble')).toBeNull()
  })

  it('stays quiet with the coach off, and dims while muted', () => {
    const { rerender } = render(<PixelBubble personaId="drill-sergeant" coachOn={false} muted={false} />)
    say('Hold it.', 'drill-sergeant')
    expect(screen.queryByTestId('pixel-bubble')).toBeNull()
    rerender(<PixelBubble personaId="drill-sergeant" coachOn muted />)
    expect(screen.getByTestId('pixel-bubble').className).toContain('opacity-60')
  })
})
