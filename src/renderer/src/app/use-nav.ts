import { useCloud } from '../cloud/runtime'
import { useCommunity, waitingCount } from '../community/runtime'
import { useWardrobe } from '../wardrobe/store'
import { NAV, type NavItem } from './nav'

/**
 * The nav for this build: Community only where accounts exist, with a count of what's waiting there (requests, duels,
 * gifts, invitations); the Wardrobe with a count of unlocks the rider hasn't seen.
 */
export function useNavItems(): (NavItem & { badge: number; badgeLabel: string })[] {
  const available = useCloud((s) => s.status.available)
  const waiting = useCommunity(waitingCount)
  const fresh = useWardrobe((s) => s.fresh.length)
  return NAV.filter((n) => !n.cloud || available).map((n) =>
    n.to === '/wardrobe' ? { ...n, badge: fresh, badgeLabel: `${fresh} new` } : { ...n, badge: n.to === '/community' ? waiting : 0, badgeLabel: `${waiting} waiting` },
  )
}
