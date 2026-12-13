import type { NewNotification, Notification } from "../domain/notification"

// Port between the notification rules and persistence. Every read and write is scoped to one user.
export interface NotificationRepository {
  // Stores an unread notification and answers it.
  readonly create: (input: NewNotification) => Promise<Notification>
  // The user's most recent notifications, newest first.
  readonly listNewest: (userId: string, limit: number) => Promise<readonly Notification[]>
  // Every unread notification of the user, whatever the list limit.
  readonly countUnread: (userId: string) => Promise<number>
  // Marks the user's unread notifications read; answers how many changed.
  readonly markAllRead: (userId: string, now: Date) => Promise<number>
}
