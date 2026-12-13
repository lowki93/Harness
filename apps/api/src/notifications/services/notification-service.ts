import { logError, logInfo } from "../../shared/log"
import type { DevicesLoggedOutEvent, NewSignInEvent, Notifier } from "../../shared/notifier"
import { LIST_LIMIT, type NewNotification, type NotificationList } from "../domain/notification"
import type { NotificationRepository } from "../repositories/notification-repository"

export interface NotificationServiceDependencies {
  readonly notifications: NotificationRepository
  readonly now: () => Date
}

// The notifications context: it is the Notifier identity calls, and it answers the list and read routes.
export const createNotificationService = ({ notifications, now }: NotificationServiceDependencies) => {
  // Writes the row in the request (AC6). Never throws: a failure is logged by user and stage only, never with a label
  // or an email (D41), and the action that caused the notification still succeeds (AC22).
  const record = async (input: NewNotification) => {
    try {
      await notifications.create(input)
      logInfo("notification_created", { user_id: input.userId, type: input.type })
    } catch (error) {
      logError("notification_failed", error, { user_id: input.userId, stage: "create" })
    }
  }

  const notifier: Notifier = {
    newSignIn: ({ userId, deviceLabel, at }: NewSignInEvent) =>
      record({ userId, type: "new_sign_in", deviceLabel, actorDeviceLabel: null, createdAt: at }),

    devicesLoggedOut: async ({ userId, actorDeviceLabel, devices, at }: DevicesLoggedOutEvent) => {
      for (const device of devices) {
        await record({ userId, type: "device_logged_out", deviceLabel: device.deviceLabel, actorDeviceLabel, createdAt: at })
      }
    },
  }

  return {
    ...notifier,

    // The newest notifications and the count of every unread one (AC7).
    list: async (userId: string): Promise<NotificationList> => {
      const [items, unreadCount] = await Promise.all([
        notifications.listNewest(userId, LIST_LIMIT),
        notifications.countUnread(userId),
      ])
      return { items, unreadCount }
    },

    // Marks every unread notification of the user read (AC8). Idempotent.
    markAllRead: async (userId: string) => {
      await notifications.markAllRead(userId, now())
    },
  }
}

export type NotificationService = ReturnType<typeof createNotificationService>
