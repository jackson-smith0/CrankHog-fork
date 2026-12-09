import { useEffect } from 'react'
import { Tabs } from 'radix-ui'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Medal, Newspaper, Shield, Trophy, Users } from 'lucide-react'
import { useCloud } from '../../cloud/runtime'
import { refreshCommunity, useCommunity, waitingCount } from '../../community/runtime'
import { Button } from '../../ui/Button'
import { PageHeader } from '../../ui/PageHeader'
import { TierBadge } from '../account/AccountButton'
import { BoardsTab } from './BoardsTab'
import { ChallengesTab } from './ChallengesTab'
import { CrewsTab } from './CrewsTab'
import { FeedTab } from './FeedTab'
import { FriendsTab } from './FriendsTab'
import { SafetyDialogs } from './safety'
import { Empty } from './shared'
import { TermsGate } from './TermsGate'

const TABS = ['feed', 'boards', 'challenges', 'crews', 'friends'] as const
type Tab = (typeof TABS)[number]

export function CommunityPage() {
  const { tab } = useSearch({ from: '/community' })
  const navigate = useNavigate()
  const status = useCloud((s) => s.status)
  const incoming = useCommunity(waitingCount)
  const current: Tab = (TABS as readonly string[]).includes(tab ?? '') ? (tab as Tab) : 'feed'
  const go = (t: Tab) => void navigate({ to: '/community', search: { tab: t } })

  // friends and requests change on other devices: fetch them again on every tab
  useEffect(() => {
    void refreshCommunity()
  }, [status.signedIn, current])

  const header = <PageHeader title="Community" subtitle="Your friends’ rides and profiles, the boards, challenges and crews." />

  if (!status.signedIn) {
    return (
      <div className="mx-auto max-w-5xl px-4 pb-12 md:px-8">
        {header}
        <Empty title="Ride with your friends">
          <p>
            Friends, their rides, leaderboards and monthly challenges come with going <TierBadge tier="hosted" className="mx-0.5" />. It’s free too, and nothing on this device changes.
          </p>
          {status.available && (
            <Button size="sm" variant="primary" className="mt-4" onClick={() => void navigate({ to: '/settings', search: { tab: 'account' } })}>
              Sign in or sign up
            </Button>
          )}
        </Empty>
      </div>
    )
  }

  const trigger = 'no-drag flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-dim hover:bg-panel-2 hover:text-ink data-[state=active]:bg-panel-3 data-[state=active]:text-ink'
  return (
    <div className="mx-auto max-w-5xl px-4 pb-12 md:px-8">
      {header}
      <TermsGate>
        <Tabs.Root value={current} onValueChange={(v) => go(v as Tab)}>
          <Tabs.List className="-mx-4 mb-5 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0" aria-label="Community">
            <Tabs.Trigger value="feed" className={trigger}>
              <Newspaper className="size-4" /> Feed
            </Tabs.Trigger>
            <Tabs.Trigger value="boards" className={trigger}>
              <Medal className="size-4" /> Leaderboards
            </Tabs.Trigger>
            <Tabs.Trigger value="challenges" className={trigger}>
              <Trophy className="size-4" /> Challenges
            </Tabs.Trigger>
            <Tabs.Trigger value="crews" className={trigger}>
              <Shield className="size-4" /> Crews
            </Tabs.Trigger>
            <Tabs.Trigger value="friends" className={trigger}>
              <Users className="size-4" /> Friends
              {incoming > 0 && (
                <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-on-accent" aria-label={`${incoming} waiting`}>
                  {incoming}
                </span>
              )}
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="feed" className="focus:outline-none">
            <FeedTab onFindFriends={() => go('friends')} />
          </Tabs.Content>
          <Tabs.Content value="boards" className="focus:outline-none">
            <BoardsTab />
          </Tabs.Content>
          <Tabs.Content value="challenges" className="focus:outline-none">
            <ChallengesTab />
          </Tabs.Content>
          <Tabs.Content value="crews" className="focus:outline-none">
            <CrewsTab />
          </Tabs.Content>
          <Tabs.Content value="friends" className="focus:outline-none">
            <FriendsTab />
          </Tabs.Content>
        </Tabs.Root>
        <SafetyDialogs />
      </TermsGate>
    </div>
  )
}
