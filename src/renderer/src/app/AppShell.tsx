import { Link, Outlet } from '@tanstack/react-router'
import { Wordmark } from '../brand/Wordmark'
import { RideButton } from './RideButton'
import { cn } from '../ui/cn'
import { ChooserDialog } from '../features/devices/ChooserDialog'
import { DeviceStatusBar } from '../features/devices/DeviceStatusBar'
import { RecoveryBanner } from '../features/ride/RecoveryBanner'
import { ReportBugDialog, ReportBugLink } from '../features/support/ReportBugDialog'
import { BikeFundLink } from '../features/support/BikeFund'
import { AccountLink } from '../features/account/AccountButton'
import { TermsPrompt } from '../features/community/TermsPrompt'
import { UpdateReadyLink } from '../features/updates/UpdatesField'
import { WhatsNewDialog } from '../features/whats-new/WhatsNewDialog'
import { useGlobalHotkeys } from './hotkeys'
import { ToastHost } from './ToastHost'
import { MobileTabBar, MobileTopBar } from './MobileNav'
import { badgeText } from './nav'
import { useNavItems } from './use-nav'
import { WardrobeSync } from '../wardrobe/WardrobeSync'

export function AppShell() {
  useGlobalHotkeys()
  const nav = useNavItems()
  return (
    <div className="flex h-full flex-col md:flex-row">
      <MobileTopBar />
      <aside className="hidden md:flex w-[208px] shrink-0 flex-col border-r border-line bg-panel">
        {/* traffic-light gutter + window drag area */}
        <div className="drag-region h-11" />
        <div className="px-5 pb-5 pt-1">
          <Wordmark className="h-9 w-auto text-ink" />
        </div>
        <RideButton />
        <nav className="flex flex-1 flex-col gap-0.5 px-2" aria-label="Main">
          {nav.map(({ to, label, icon: Icon, badge, badgeLabel }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === '/' }}
              className={cn(
                'no-drag group flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-dim transition-colors',
                'hover:bg-panel-2 hover:text-ink',
              )}
              activeProps={{ className: 'bg-panel-3 text-ink [&>svg]:text-accent [&>svg]:opacity-100' }}
            >
              <Icon className="size-4 shrink-0 opacity-80 group-hover:opacity-100" aria-hidden />
              {label}
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-accent px-1.5 text-[10px] font-semibold leading-4 text-on-accent" aria-label={badgeLabel}>
                  {badgeText(badge)}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <UpdateReadyLink />
        <ReportBugLink />
        <BikeFundLink />
        <AccountLink />
      </aside>
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="drag-region absolute inset-x-0 top-0 z-10 hidden h-11 items-center justify-end px-4 md:flex">
          <DeviceStatusBar />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <RecoveryBanner />
          <Outlet />
        </div>
      </main>
      <MobileTabBar />
      <ChooserDialog />
      <ToastHost />
      <ReportBugDialog />
      <WhatsNewDialog />
      <TermsPrompt />
      <WardrobeSync />
    </div>
  )
}

