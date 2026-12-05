import { PRIORITY } from '@core/persona'
import { useNow } from '../../ui/useNow'
import { useCoachTalk } from '../talk'
import { toonFor } from '../toon/heads'

/** How long a line stays in the coach's speech bubble, ms. */
export const BUBBLE_MS = 9_000

/**
 * The coach's latest line for their speech bubble on the road, for a few seconds after it was said. Safety
 * prompts stay in the cue banner, and so do the lines of a coach with a caricature, who says them there with
 * their own talking head.
 */
export function useBubble(personaId: string, coachOn: boolean): { id: number; text: string; speaking: boolean } | null {
  const line = useCoachTalk((s) => s.line)
  const speaking = useCoachTalk((s) => s.speaking)
  const now = useNow(1000)
  const current = coachOn && line && line.personaId !== null && line.priority < PRIORITY.safety && !toonFor(line.personaId) ? line : null
  // an old line (from before the panel was opened, or the last ride) never comes back
  if (!current || now - current.at >= BUBBLE_MS) return null
  return { id: current.id, text: current.text, speaking: speaking && current.personaId === personaId }
}
