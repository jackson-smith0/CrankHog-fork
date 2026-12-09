import {
  Activity,
  Bluetooth,
  CalendarDays,
  Hammer,
  History,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Mountain,
  Settings,
  Shirt,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: '/' | '/ride' | '/workouts' | '/calendar' | '/builder' | '/routes' | '/history' | '/fitness' | '/coach' | '/wardrobe' | '/community' | '/devices' | '/settings'
  label: string
  icon: LucideIcon
  /** Only in builds with a cloud project (accounts). */
  cloud?: boolean
}

/** The sidebar tabs. Ride isn't one: it's the big button above them (RideButton). */
export const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/workouts', label: 'Workouts', icon: ListChecks },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/builder', label: 'Builder', icon: Hammer },
  { to: '/routes', label: 'Routes', icon: Mountain },
  { to: '/history', label: 'History', icon: History },
  { to: '/fitness', label: 'Fitness', icon: Activity },
  { to: '/coach', label: 'Coach', icon: MessageSquare },
  { to: '/wardrobe', label: 'Wardrobe', icon: Shirt },
  { to: '/community', label: 'Community', icon: Users, cloud: true },
  { to: '/devices', label: 'Devices', icon: Bluetooth },
  { to: '/settings', label: 'Settings', icon: Settings },
]

/** A count on a nav item, short enough for its pill: above 9 it shows "9+" (its label still says the whole number). */
export const badgeText = (n: number): string => (n > 9 ? '9+' : String(n))
