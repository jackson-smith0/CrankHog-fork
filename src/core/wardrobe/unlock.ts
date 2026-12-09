// How an item is earned. Data only for now: the rules are worked out from the
// rider's rides later (simulated rides never count), except the secret, which
// the rider finds.

export type Unlock =
  | { kind: 'free' }
  /** Real rides finished, ever. */
  | { kind: 'rides'; count: number }
  /** Moving time, ever. */
  | { kind: 'hours'; hours: number }
  | { kind: 'distance'; km: number }
  /** Every one of these achievements (ids from core/metrics/achievements). */
  | { kind: 'achievement'; ids: readonly string[] }
  /** One of the monthly challenge goals, met with the rider's own rides in a calendar month. */
  | { kind: 'month-goal'; goal: 'distance' | 'time' | 'climb' }
  | { kind: 'solo'; id: 'journey' | 'workout-2h' | 'climb-2000' | 'streak-7' }
  | { kind: 'secret'; id: 'spqr' }
