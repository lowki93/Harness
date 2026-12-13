export const NotificationTypes = ["new_sign_in", "device_logged_out"] as const

export type NotificationType = (typeof NotificationTypes)[number]

export const isNotificationType = (value: string): value is NotificationType =>
  (NotificationTypes as readonly string[]).includes(value)

// What the list shows: the list is capped (D14), the unread count is not.
export const LIST_LIMIT = 50

export interface Notification {
  readonly id: string
  readonly type: NotificationType
  // New sign-in: the new session's Device. Logged out: the Device that was logged out. Null when it had no label.
  readonly deviceLabel: string | null
  // Logged out: the Device that did it. Null for a new sign-in or an unlabelled Device.
  readonly actorDeviceLabel: string | null
  readonly createdAt: Date
  readonly read: boolean
}

export interface NewNotification {
  readonly userId: string
  readonly type: NotificationType
  readonly deviceLabel: string | null
  readonly actorDeviceLabel: string | null
  readonly createdAt: Date
}

export interface NotificationList {
  readonly items: readonly Notification[]
  readonly unreadCount: number
}
