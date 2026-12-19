import { logError, logInfo } from "../../shared/log"
import type { Mailer, MailMessage } from "../../shared/mailer"
import type { DevicesLoggedOutEvent, NewSignInEvent, Notifier } from "../../shared/notifier"
import { publishNotifications, type ProfileEvents } from "../../shared/profile-events"
import type { PushData, PushResult, PushSender } from "../../shared/push-sender"
import type { Background } from "../../shared/request-pool"
import { LIST_LIMIT, type NewNotification, type Notification, type NotificationList } from "../domain/notification"
import { deviceLoggedOutEmail, newSignInEmail } from "../domain/notification-email"
import { isEnabled, type OptOut } from "../domain/notification-settings"
import type { NotificationRepository } from "../repositories/notification-repository"
import type { NotificationSettingsRepository } from "../repositories/notification-settings-repository"
import type { PushRegistration, PushRegistrationRepository } from "../repositories/push-registration-repository"

export interface NotificationServiceDependencies {
  readonly notifications: NotificationRepository
  readonly settings: NotificationSettingsRepository
  readonly pushRegistrations: PushRegistrationRepository
  // Disabled when no FCM secret is set: nothing is read and nothing is sent (AC29).
  readonly pushSender: PushSender
  readonly mailer: Mailer
  // Tells the user's open streams that their notifications changed (D18); never fails the action (D21).
  readonly profileEvents: ProfileEvents
  // Public web origin the email links to (D24).
  readonly appBaseUrl: string
  // Runs the sends after the response; the Worker binds it to waitUntil. Absent runs them unawaited.
  readonly background?: Background
  readonly now: () => Date
  // How long a session may sit idle before it expires; identity's rule, passed in so a push never reaches an expired Device (AC23).
  readonly sessionLifetimeMs: number
}

// The notifications context: it is the Notifier identity calls, and it answers the list and read routes.
export const createNotificationService = ({
  notifications,
  settings,
  pushRegistrations,
  pushSender,
  mailer,
  profileEvents,
  appBaseUrl,
  background = () => {},
  now,
  sessionLifetimeMs,
}: NotificationServiceDependencies) => {
  // Writes the row in the request (AC6). Never throws: a failure is logged by user and stage only, never with a label
  // or an email (D41), and the action that caused the notification still succeeds (AC22).
  const record = async (input: NewNotification) => {
    try {
      const created = await notifications.create(input)
      logInfo("notification_created", { user_id: input.userId, type: input.type })
      return created
    } catch (error) {
      logError("notification_failed", error, { user_id: input.userId, stage: "create" })
      return undefined
    }
  }

  // Signals the user's open streams in the background; publishNotifications never throws.
  const signal = (userId: string) => {
    background(publishNotifications(profileEvents, userId))
  }

  // Sends the email in the background. Only notification emails pass here: the security notices go out from identity and
  // no switch touches them (AC19, D3). Never throws, never fails the action (AC22).
  const sendEmail = (userId: string, message: MailMessage) => {
    background(
      mailer.send(message).then(
        (result) => {
          if (!result.ok) logError("notification_failed", new Error(result.reason), { user_id: userId, stage: "email" })
        },
        (error: unknown) => logError("notification_failed", error, { user_id: userId, stage: "email" }),
      ),
    )
  }

  // Sends one data-only push per token, one after the other so the first send fills the sender's access token cache.
  // Never throws: every outcome is logged by count and reason, never with a token or a label (D41). A dead token's
  // registration is deleted (AC22); the Worker may already have closed the database by then, which is logged by stage.
  const pushAll = async (userId: string, type: string, tokens: readonly string[], data: PushData) => {
    let sent = 0
    const failures = new Map<string, { reason: string; status: string | undefined; count: number }>()
    for (const token of tokens) {
      const result = await pushSender.send({ token, data }).catch((): PushResult => {
        return { ok: false, reason: "unreachable" }
      })
      if (result.ok) {
        sent += 1
        continue
      }
      if (result.reason === "unregistered") {
        try {
          await pushRegistrations.removeByToken(token)
          logInfo("push_registration_removed", { user_id: userId, reason: result.reason })
        } catch (error) {
          logError("notification_failed", error, { user_id: userId, stage: "push_removal" })
        }
        continue
      }
      const key = `${result.reason}:${result.status ?? ""}`
      failures.set(key, { reason: result.reason, status: result.status, count: (failures.get(key)?.count ?? 0) + 1 })
    }
    if (sent > 0) logInfo("push_sent", { user_id: userId, type, count: String(sent) })
    for (const { reason, status, count } of failures.values()) {
      logError("push_failed", new Error(reason), {
        user_id: userId,
        type,
        reason,
        count: String(count),
        ...(status === undefined ? {} : { status }),
      })
    }
  }

  // Reads the other sessions' tokens in the request, while the database is still reachable, then sends in the
  // background. The acting session is never pushed (AC23). Never throws (AC22).
  const sendPush = async (userId: string, notification: Notification, actingSessionId: string) => {
    let registrations: readonly PushRegistration[]
    try {
      registrations = await pushRegistrations.listOthers(userId, actingSessionId, new Date(now().getTime() - sessionLifetimeMs))
    } catch (error) {
      logError("notification_failed", error, { user_id: userId, stage: "push" })
      return
    }
    if (registrations.length === 0) return
    const data: PushData = {
      notificationId: notification.id,
      type: notification.type,
      deviceLabel: notification.deviceLabel,
      actorDeviceLabel: notification.actorDeviceLabel,
    }
    background(
      pushAll(
        userId,
        notification.type,
        registrations.map((registration) => registration.token),
        data,
      ),
    )
  }

  // Hands a recorded notification to each channel the user left on (AC18, AC21, AC24). The opt-outs are read in the
  // request, while the database is still reachable; a read failure sends nothing and is logged by stage.
  const deliver = async (
    userId: string,
    notification: Notification,
    message: MailMessage,
    actingSessionId: string,
  ) => {
    let optOuts: readonly OptOut[]
    try {
      optOuts = await settings.listOptOuts(userId)
    } catch (error) {
      logError("notification_failed", error, { user_id: userId, stage: "settings" })
      return
    }
    if (isEnabled(optOuts, notification.type, "email")) sendEmail(userId, message)
    // Without a provider no registration is read at all (AC29).
    if (pushSender.enabled && isEnabled(optOuts, notification.type, "push")) {
      await sendPush(userId, notification, actingSessionId)
    }
  }

  const notifier: Notifier = {
    newSignIn: async ({ userId, email, sessionId, deviceLabel, at }: NewSignInEvent) => {
      const input: NewNotification = { userId, type: "new_sign_in", deviceLabel, actorDeviceLabel: null, createdAt: at }
      const created = await record(input)
      if (created === undefined) return
      signal(userId)
      await deliver(userId, created, newSignInEmail({ to: email, deviceLabel, at, appBaseUrl }), sessionId)
    },

    devicesLoggedOut: async ({ userId, email, actorSessionId, actorDeviceLabel, devices, at }: DevicesLoggedOutEvent) => {
      let recorded = 0
      for (const device of devices) {
        const input: NewNotification = {
          userId,
          type: "device_logged_out",
          deviceLabel: device.deviceLabel,
          actorDeviceLabel,
          createdAt: at,
        }
        const created = await record(input)
        if (created !== undefined) {
          recorded += 1
          const message = deviceLoggedOutEmail({ to: email, deviceLabel: device.deviceLabel, actorDeviceLabel, at, appBaseUrl })
          await deliver(userId, created, message, actorSessionId)
        }
      }
      if (recorded > 0) signal(userId)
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
      signal(userId)
    },
  }
}

export type NotificationService = ReturnType<typeof createNotificationService>
