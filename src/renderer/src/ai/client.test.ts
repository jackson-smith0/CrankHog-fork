import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { settingsStore } from '../stores/settings'
import { coachVoiceForFriends, coachVoiceNow } from './client'

afterEach(() => settingsStore.setState(DEFAULT_SETTINGS, true))

describe('the coach’s voice', () => {
  it('keeps the rider’s notes for every coach out of what friends read', () => {
    settingsStore.setState({ ...DEFAULT_SETTINGS, coach: { ...DEFAULT_SETTINGS.coach, notes: 'My left knee is the private bit' } }, true)
    expect(coachVoiceNow()).toContain('My left knee is the private bit')
    const friends = coachVoiceForFriends()
    expect(friends).not.toContain('My left knee')
    // the same coach otherwise: the persona line is the same
    expect(friends).toContain('[Coach settings]')
    expect(coachVoiceNow()).toContain(friends.split('\n')[1]!)
  })
})
