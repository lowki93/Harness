import { logError, logInfo } from "../../shared/log"
import type { Mailer, MailMessage } from "../../shared/mailer"
import type { DevicesLoggedOutEvent, NewSignInEvent, Notifier } from "../../shared/notifier"
import type { Background } from "../../shared/request-pool"
import { LIST_LIMIT, type NewNotification, type NotificationList } from "../domain/notification"
import { deviceLoggedOutEmail, newSignInEmail } from "../domain/notification-email"
import { isEnabled } from "../domain/notification-settings"
import type { NotificationRepository } from "../repositories/notification-repository"
import type { NotificationSettingsRepository } from "../repositories/notification-settings-repository"

export interface NotificationServiceDependencies {
  readonly notifications: NotificationRepository
  readonly settings: NotificationSettingsRepository
  readonly mailer: Mailer
  // Public web origin the email links to (D24).
  readonly appBaseUrl: string
  // Runs the sends after the response; the Worker binds it to waitUntil. Absent runs them unawaited.
  readonly background?: Background
  readonly now: () => Date
}

// The notifications context: it is the Notifier identity calls, and it answers the list and read routes.
export const createNotificationService = ({
  notifications,
  settings,
  mailer,
  appBaseUrl,
  background = () => {},
  now,
}: NotificationServiceDependencies) => {
  // Writes the row in the request (AC6). Never throws: a failure is logged by user and stage only, never with a label
  // or an email (D41), and the action that caused the notification still succeeds (AC22).
  const record = async (input: NewNotification) => {
    try {
      await notifications.create(input)
      logInfo("notification_created", { user_id: input.userId, type: input.type })
      return true
    } catch (error) {
      logError("notification_failed", error, { user_id: input.userId, stage: "create" })
      return false
    }
  }

  // Sends the email in the background when the user's email switch for this type is on (AC18, AC21). The opt-outs are
  // read in the request, while the database is still reachable. Only notification emails pass here: the security notices
  // go out from identity and no switch touches them (AC19, D3). Never throws, never fails the action (AC22).
  const sendEmail = async (input: NewNotification, message: MailMessage) => {
    try {
      if (!isEnabled(await settings.listOptOuts(input.userId), input.type, "email")) return
    } catch (error) {
      logError("notification_failed", error, { user_id: input.userId, stage: "settings" })
      return
    }
    background(
      mailer.send(message).then(
        (result) => {
          if (!result.ok) logError("notification_failed", new Error(result.reason), { user_id: input.userId, stage: "email" })
        },
        (error: unknown) => logError("notification_failed", error, { user_id: input.userId, stage: "email" }),
      ),
    )
  }

  const notifier: Notifier = {
    newSignIn: async ({ userId, email, deviceLabel, at }: NewSignInEvent) => {
      const input: NewNotification = { userId, type: "new_sign_in", deviceLabel, actorDeviceLabel: null, createdAt: at }
      if (await record(input)) await sendEmail(input, newSignInEmail({ to: email, deviceLabel, at, appBaseUrl }))
    },

    devicesLoggedOut: async ({ userId, email, actorDeviceLabel, devices, at }: DevicesLoggedOutEvent) => {
      for (const device of devices) {
        const input: NewNotification = {
          userId,
          type: "device_logged_out",
          deviceLabel: device.deviceLabel,
          actorDeviceLabel,
          createdAt: at,
        }
        if (await record(input)) {
          await sendEmail(input, deviceLoggedOutEmail({ to: email, deviceLabel: device.deviceLabel, actorDeviceLabel, at, appBaseUrl }))
        }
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
