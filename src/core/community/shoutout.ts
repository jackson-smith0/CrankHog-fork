// What a coach's shout-out is for: a best the rider just set. A power best
// over the last year at 5 seconds, 1, 5 or 20 minutes (against at least five
// earlier rides, so a first week isn't all bests), or a new FTP from a test.
// The line itself is written by the AI in the coach's voice (src/core/ai/prompts.ts SHOUT_OUT_SYSTEM).
import { violatesGuardrails } from '../persona/guardrails'

export const SHOUT_DURATIONS = [5, 60, 300, 1200] as const
const LABEL: Record<number, string> = { 5: '5-second', 60: '1-minute', 300: '5-minute', 1200: '20-minute' }
const YEAR = 365 * 86_400_000

export interface ShoutRide {
  id: string
  startedAt: number
  simulated: boolean
  mmp: readonly { durationS: number; watts: number }[]
  ftpTest?: { ftpW: number; valid: boolean; applied: boolean }
}

export interface Best {
  /** 'curve:300', 'ftp'. */
  for: string
  /** What the coach is told: "a 5-minute power best of 342 W (was 330 W)". */
  fact: string
}

/** The best this ride set, the most notable first; null for none. */
export function bestSet(ride: ShoutRide, earlier: readonly ShoutRide[]): Best | null {
  if (ride.simulated) return null
  if (ride.ftpTest?.valid && ride.ftpTest.applied) return { for: 'ftp', fact: `a new FTP of ${Math.round(ride.ftpTest.ftpW)} W from a test` }
  const before = earlier.filter((r) => !r.simulated && r.id !== ride.id && r.startedAt < ride.startedAt && r.startedAt >= ride.startedAt - YEAR)
  if (before.length < 5) return null
  // longest first: a 20-minute best says more than a 5-second one
  for (const d of [...SHOUT_DURATIONS].reverse()) {
    const now = ride.mmp.find((m) => m.durationS === d)?.watts ?? 0
    const was = Math.max(0, ...before.map((r) => r.mmp.find((m) => m.durationS === d)?.watts ?? 0))
    if (now > 0 && was > 0 && now >= was + 1) return { for: `curve:${d}`, fact: `a ${LABEL[d]} power best of ${Math.round(now)} W (the year's best before was ${Math.round(was)} W)` }
  }
  return null
}

/** The coach's line, tidied for the feed; null when it's empty, too long, or breaks the self-harm guardrail. */
export function cleanShoutOut(text: string): string | null {
  const line = (text.trim().split('\n')[0] ?? '')
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '')
    .trim()
  if (!line || line.length > 280 || violatesGuardrails(line)) return null
  return line
}
