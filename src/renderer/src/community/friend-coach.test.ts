import { beforeEach, describe, expect, it, vi } from 'vitest'
import { friendCoach } from './friend-coach'

const native = vi.hoisted(() => ({ on: false }))
vi.mock('../platform/native', () => ({ isNative: () => native.on }))

beforeEach(() => {
  native.on = false
})

describe('a friend’s coach', () => {
  it('shows as itself on the Mac and the web', () => {
    expect(friendCoach({ id: 'trump', name: 'The Donald' })).toEqual({ avatar: { id: 'trump', name: 'The Donald' }, label: 'The Donald', hidden: false })
  })

  it('shows as a plain monogram and “Their coach” on the iPhone when it parodies a real person', () => {
    native.on = true
    const c = friendCoach({ id: 'trump', name: 'The Donald' })
    expect(c).toEqual({ avatar: { id: 'their-coach', name: 'Coach' }, label: 'Their coach', hidden: true })
    expect(JSON.stringify(c)).not.toMatch(/trump|Donald/)
    // coaches the iPhone offers, and custom coaches, still show
    expect(friendCoach({ id: 'drill-sergeant', name: 'Sergeant' }).hidden).toBe(false)
    expect(friendCoach({ id: 'custom:abc', name: 'Coach Bo' }).label).toBe('Coach Bo')
  })
})
