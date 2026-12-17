import { followLink } from "../../services/router"
import { BrandHeader } from "../brand/BrandHeader"
import { Badge } from "../feedback/Badge"
import { Avatar } from "./Avatar"

interface TopNavigationProps {
  readonly current: "activities" | "notifications" | "settings"
  readonly unreadCount: number
  readonly avatarUrl: string | null
  readonly initials: string
}

const ActivityIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </svg>
)

const BellIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
)

// The signed-in header: the brand, then the three page tabs, always visible at every width (D29, D30).
export const TopNavigation = ({ current, unreadCount, avatarUrl, initials }: TopNavigationProps) => {
  const onNotifications = current === "notifications"
  // The count shows only while away from the Notifications page; the tab is then named with it.
  const shownCount = onNotifications ? 0 : unreadCount
  return (
    <header className="top-navigation">
      <BrandHeader />
      <nav aria-label="Main">
        <a
          className="top-tab"
          href="/activities"
          onClick={followLink("/activities")}
          aria-current={current === "activities" ? "page" : undefined}
        >
          <ActivityIcon />
          Activities
        </a>
        <a
          className="top-tab"
          href="/notifications"
          onClick={followLink("/notifications")}
          aria-current={onNotifications ? "page" : undefined}
          aria-label={shownCount > 0 ? `Notifications, ${shownCount} unread` : undefined}
        >
          <BellIcon />
          Notifications
          <Badge count={shownCount} />
        </a>
        <a
          className="top-tab"
          href="/settings"
          onClick={followLink("/settings")}
          aria-current={current === "settings" ? "page" : undefined}
        >
          <span aria-hidden="true">
            <Avatar size="tab" url={avatarUrl} initials={initials} />
          </span>
          Settings
        </a>
      </nav>
    </header>
  )
}
