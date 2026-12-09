// The pulled pork, fetched only once it's shown (`use-pulled-pork`).
import { Suspense } from 'react'
import { onDemand } from './on-demand'

const PulledPork = onDemand(() => import('./PulledPork').then((m) => m.PulledPork))

export function PulledPorkOnDemand({ onClose }: { onClose: () => void }) {
  return (
    <Suspense fallback={null}>
      <PulledPork onClose={onClose} />
    </Suspense>
  )
}
