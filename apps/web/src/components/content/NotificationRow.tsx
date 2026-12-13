import type { NotificationItem } from "../../services/requests/notifications"

interface NotificationRowProps {
  readonly notification: NotificationItem
  // Shown as new: unread when the list arrived (AC8).
  readonly isNew: boolean
  readonly now: Date
}

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })
const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })

const sameDay = (first: Date, second: Date) => first.toDateString() === second.toDateString()

const when = (createdAt: string, now: Date) => {
  const date = new Date(createdAt)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(date, now)) return `Today, ${timeFormat.format(date)}`
  if (sameDay(date, yesterday)) return `Yesterday, ${timeFormat.format(date)}`
  return dayFormat.format(date)
}

const SignInIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
    <path d="M10 17l5-5-5-5" />
    <path d="M15 12H3" />
  </svg>
)

const LogOutIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="M16 17l5-5-5-5" />
    <path d="M21 12H9" />
  </svg>
)

const unknownDevice = "Unknown device"

// One notification as its own card: icon tile, title, body and time; not interactive in v1.
export const NotificationRow = ({ notification, isNew, now }: NotificationRowProps) => {
  const signIn = notification.type === "new_sign_in"
  const device = notification.deviceLabel ?? unknownDevice
  return (
    <li className="notification" data-new={isNew}>
      <div className="notification-icon" data-kind={signIn ? "sign-in" : "logged-out"} aria-hidden="true">
        {signIn ? <SignInIcon /> : <LogOutIcon />}
      </div>
      <div className="notification-info">
        <p className="notification-title">
          {isNew ? <span className="sr-only">Unread, </span> : null}
          <span>{signIn ? "New sign-in" : "Device logged out"}</span>
          {isNew ? (
            <span className="notification-chip" aria-hidden="true">
              New
            </span>
          ) : null}
        </p>
        <p className="notification-body">
          {signIn ? `${device} signed in to your account.` : `${device} was logged out from ${notification.actorDeviceLabel ?? unknownDevice}.`}
        </p>
        <p className="notification-time">{when(notification.createdAt, now)}</p>
      </div>
    </li>
  )
}
