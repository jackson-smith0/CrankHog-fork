import { cleanup, render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { onDemand } from './on-demand'

afterEach(cleanup)

describe('a picture fetched on demand', () => {
  it('shows once its code is in', async () => {
    const Picture = onDemand(async () => ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>Picture</button>)
    render(
      <Suspense fallback={null}>
        <Picture onClose={() => undefined} />
      </Suspense>,
    )
    expect(await screen.findByText('Picture')).toBeTruthy()
  })

  it('closes, and leaves the page standing, when its code can’t be fetched', async () => {
    const onClose = vi.fn()
    const Picture = onDemand(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')))
    render(
      <main>
        <p>The ride</p>
        <Suspense fallback={null}>
          <Picture onClose={onClose} />
        </Suspense>
      </main>,
    )
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(screen.getByText('The ride')).toBeTruthy()
  })
})
