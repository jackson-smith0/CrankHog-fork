import { useCloud } from '../cloud/runtime'
import { useCommunity, waitingCount } from '../community/runtime'
import { NAV, type NavItem } from './nav'

/** The nav for this build: Community only where accounts exist, with a count of what's waiting there (requests, duels, gifts, invitations). */
export function useNavItems(): (NavItem & { badge: number })[] {
  const available = useCloud((s) => s.status.available)
  const waiting = useCommunity(waitingCount)
  return NAV.filter((n) => !n.cloud || available).map((n) => ({ ...n, badge: n.to === '/community' ? waiting : 0 }))
}
