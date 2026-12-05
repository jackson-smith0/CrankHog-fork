import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { pixelLayout } from '@core/pixel-road'
import type { PlanTick } from '@core/ride/plan'
import { liveStore } from '../../stores/live'
import { rideStore } from '../../stores/ride'
import { PixelHud } from './PixelHud'

const athlete = { ftpW: 250, weightKg: 75 }

describe('the Pixel Road boxes', () => {
  afterEach(cleanup)

  it('show the ride’s real grade, whatever hill is drawn', () => {
    act(() => rideStore.setState({ plan: { grade: 2 } as PlanTick }))
    render(<PixelHud layout={pixelLayout(1000, 1)} place={{ biome: 'Mountains', weather: 'snow' }} athlete={athlete} />)
    expect(screen.getByTestId('pixel-hud-grade').textContent).toContain('2.0')
    expect(screen.getByTestId('pixel-place').textContent).toBe('Mountains · Snow')
  })

  it('colour the watts box by power zone and name the zone', () => {
    act(() => liveStore.setState({ ...liveStore.getState(), power3s: 240 }))
    render(<PixelHud layout={pixelLayout(1000, 1)} place={null} athlete={athlete} />)
    const box = screen.getByTestId('pixel-hud-power3s')
    expect(box.dataset.zone).toBe('Z4')
    expect(box.textContent).toContain('Z4')
    expect(box.getAttribute('style')).toContain('--color-z4')
    act(() => liveStore.setState({ ...liveStore.getState(), power3s: null }))
    expect(screen.getByTestId('pixel-hud-power3s').dataset.zone).toBeUndefined()
  })

  it('drop boxes from the end on a narrow panel, never wrapping', () => {
    render(<PixelHud layout={pixelLayout(360, 3)} place={{ biome: 'City', weather: 'rain' }} athlete={athlete} />)
    const hud = screen.getByTestId('pixel-hud')
    expect(hud.querySelectorAll('[data-testid^="pixel-hud-"]').length).toBeLessThan(5)
    expect(screen.getByTestId('pixel-hud-power3s')).toBeTruthy()
  })
})
