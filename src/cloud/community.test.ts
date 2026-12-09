import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { toCloudError } from './api'
import { CHEER_REFUSED, CommunityApi, DUEL_REFUSED, GIFT_REFUSED } from './community'

/** A client whose inserts answer with `error`. */
function apiAnswering(error: { code: string; message: string } | null) {
  const row = { id: 'd1', challenger: 'me', opponent: 'bo', metric: 'distance', starts_at: '2026-12-07T00:00:00Z', ends_at: '2026-12-14T00:00:00Z', status: 'pending', created_at: '2026-12-08T00:00:00Z' }
  const answer = error ? { data: null, error } : { data: [row], error: null }
  // an insert is awaited as it is (cheers, gifts) or with .select() (duels)
  const inserted = () => Object.assign(Promise.resolve(answer), { select: async () => answer })
  const client = { from: () => ({ insert: inserted }) } as unknown as SupabaseClient
  const check = async <T,>(p: PromiseLike<{ data: T; error: unknown }>) => {
    const r = await p
    if (r.error) throw toCloudError(r.error)
    return r.data
  }
  return new CommunityApi(client, async () => 'me', check)
}

describe('starting a duel', () => {
  it('says why the database turned it down, never that the rider is signed out', async () => {
    const refused = apiAnswering({ code: '42501', message: 'new row violates row-level security policy for table "duels"' })
    await expect(refused.startDuel('bo', 'distance', 0, 1)).rejects.toThrow(DUEL_REFUSED)
    // one already there that week, as a database before the fixes migration says it
    const twice = apiAnswering({ code: '23505', message: 'duplicate key value violates unique constraint "duels_one_a_week"' })
    await expect(twice.startDuel('bo', 'distance', 0, 1)).rejects.toThrow(DUEL_REFUSED)
    // a newer database says which rule it was, and that comes through as it is
    const said = apiAnswering({ code: 'P0001', message: 'There’s a duel between you already.' })
    await expect(said.startDuel('bo', 'distance', 0, 1)).rejects.toThrow('There’s a duel between you already.')
    expect((await apiAnswering(null).startDuel('bo', 'distance', 0, 1)).id).toBe('d1')
  })
})

describe('sending a cheer or a workout', () => {
  it('says it didn’t go when the database’s rules turn it down, never that the rider is signed out', async () => {
    const refused = apiAnswering({ code: '42501', message: 'new row violates row-level security policy for table "cheers"' })
    await expect(refused.sendCheer('bo', '2027-04-24', null, 'Go')).rejects.toThrow(CHEER_REFUSED)
    await expect(refused.sendGift('bo', { v: 1 }, 'Tempo', null)).rejects.toThrow(GIFT_REFUSED)
    await expect(apiAnswering(null).sendCheer('bo', '2027-04-24', null, 'Go')).resolves.toBeUndefined()
  })
})
