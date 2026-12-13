import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { NotificationRowPlaceholder } from "../components/content/NotificationRowPlaceholder"
import { NotificationRow } from "../components/content/NotificationRow"
import { ErrorBanner } from "../components/feedback/ErrorBanner"
import { apiErrorMessage } from "../services/messages"
import { markNotificationsRead, notificationsKey, notificationsQuery } from "../services/requests/notifications"
import { useSession } from "../services/session"

const BellIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
)

export const NotificationsPage = () => {
  const { dropIfUnauthenticated } = useSession()
  const queryClient = useQueryClient()
  // Refetched when the tab becomes visible (D36): the query refetches on window focus, which includes visibility.
  const list = useQuery(notificationsQuery)
  // The ids that were unread when they arrived stay marked as new while the page is open, after the server has them read (AC8).
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set())

  const markRead = useMutation({
    mutationFn: markNotificationsRead,
    // The cache matches the server: everything is read, so a later visit does not show it as new again.
    onSuccess: () =>
      queryClient.setQueryData(notificationsKey, (current: typeof list.data) =>
        current ? { ...current, unreadCount: 0, items: current.items.map((item) => ({ ...item, read: true })) } : current,
      ),
    onError: dropIfUnauthenticated,
  })
  const { mutate: markAllRead } = markRead

  const data = list.data
  useEffect(() => {
    if (!data) return
    setFreshIds((known) => {
      const unread = data.items.filter((item) => !item.read && !known.has(item.id))
      return unread.length === 0 ? known : new Set([...known, ...unread.map((item) => item.id)])
    })
    // Shown, so everything unread is read now.
    if (data.unreadCount > 0) markAllRead()
  }, [data, markAllRead])

  useEffect(() => {
    if (list.error) dropIfUnauthenticated(list.error)
  }, [list.error, dropIfUnauthenticated])

  const now = new Date()
  return (
    <section className="page">
      <div className="page-heading">
        <h1 className="page-title">Notifications</h1>
        <p className="page-hint">Sign-ins and logged-out devices on your account.</p>
      </div>
      {list.error ? <ErrorBanner>{apiErrorMessage(list.error, "notifications")}</ErrorBanner> : null}
      {list.isPending ? (
        <div role="region" aria-label="Loading notifications" aria-busy="true">
          <p className="sr-only" role="status">
            Loading notifications
          </p>
          <ul className="notification-list" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <NotificationRowPlaceholder key={index} />
            ))}
          </ul>
        </div>
      ) : null}
      {data && data.items.length > 0 ? (
        <>
          <ul className="notification-list" role="list">
            {data.items.map((item) => (
              <NotificationRow key={item.id} notification={item} isNew={!item.read || freshIds.has(item.id)} now={now} />
            ))}
          </ul>
          <p className="page-footnote">Showing your 50 most recent notifications.</p>
        </>
      ) : null}
      {data && data.items.length === 0 ? (
        <div className="empty-state">
          <BellIcon />
          <p className="empty-state-title">No notifications yet</p>
          <p className="empty-state-hint">New sign-ins and devices logged out of your account show up here.</p>
        </div>
      ) : null}
    </section>
  )
}
