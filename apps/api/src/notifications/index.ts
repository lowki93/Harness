import type { OpenAPIHono } from "@hono/zod-openapi"
import type { MiddlewareHandler } from "hono"

import type { SessionEnv } from "../identity/controllers/session-middleware"
import type { Mailer } from "../shared/mailer"
import type { Notifier } from "../shared/notifier"
import type { ProfileEvents } from "../shared/profile-events"
import type { PushSender } from "../shared/push-sender"
import type { Background } from "../shared/request-pool"
import { createNotificationController } from "./controllers/notification-controller"
import { createNotificationSettingsController } from "./controllers/notification-settings-controller"
import { createPushRegistrationController } from "./controllers/push-registration-controller"
import type { NotificationRepository } from "./repositories/notification-repository"
import type { NotificationSettingsRepository } from "./repositories/notification-settings-repository"
import type { PushRegistrationRepository } from "./repositories/push-registration-repository"
import { listNotificationsRoute, markNotificationsReadRoute } from "./routes/notification-routes"
import { getNotificationSettingsRoute, updateNotificationSettingsRoute } from "./routes/notification-settings-routes"
import { registerPushRoute, unregisterPushRoute } from "./routes/push-registration-routes"
import { createNotificationService } from "./services/notification-service"
import { createNotificationSettingsService } from "./services/notification-settings-service"
import { createPushRegistrationService } from "./services/push-registration-service"

export interface NotificationsDependencies {
  readonly notificationRepository: NotificationRepository
  readonly notificationSettingsRepository: NotificationSettingsRepository
  readonly pushRegistrationRepository: PushRegistrationRepository
  readonly pushSender: PushSender
  readonly mailer: Mailer
  readonly profileEvents: ProfileEvents
  readonly appBaseUrl: string
  readonly background?: Background
  readonly now: () => Date
  readonly sessionLifetimeMs: number
}

// Builds the notifications context in two steps: identity needs the notifier before it registers its session
// middleware, and the routes then register with that middleware, like Strava.
export const createNotifications = ({
  notificationRepository,
  notificationSettingsRepository,
  pushRegistrationRepository,
  pushSender,
  mailer,
  profileEvents,
  appBaseUrl,
  background,
  now,
  sessionLifetimeMs,
}: NotificationsDependencies) => {
  const service = createNotificationService({
    notifications: notificationRepository,
    settings: notificationSettingsRepository,
    pushRegistrations: pushRegistrationRepository,
    pushSender,
    mailer,
    profileEvents,
    appBaseUrl,
    now,
    sessionLifetimeMs,
    ...(background === undefined ? {} : { background }),
  })
  const controller = createNotificationController(service)
  const settingsController = createNotificationSettingsController(
    createNotificationSettingsService({ settings: notificationSettingsRepository }),
  )
  const pushRegistrationController = createPushRegistrationController(
    createPushRegistrationService({ registrations: pushRegistrationRepository, now }),
  )
  const notifier: Notifier = { newSignIn: service.newSignIn, devicesLoggedOut: service.devicesLoggedOut }

  return {
    notifier,
    register: (app: OpenAPIHono<SessionEnv>, requireSession: MiddlewareHandler<SessionEnv>) => {
      // The wildcard also covers /v1/notifications itself, and answers 401 before any route.
      app.use("/v1/notifications/*", requireSession)
      app.openapi(listNotificationsRoute, controller.list)
      app.openapi(markNotificationsReadRoute, controller.markRead)
      app.openapi(getNotificationSettingsRoute, settingsController.get)
      app.openapi(updateNotificationSettingsRoute, settingsController.update)
      app.openapi(registerPushRoute, pushRegistrationController.register)
      app.openapi(unregisterPushRoute, pushRegistrationController.unregister)
    },
  }
}
