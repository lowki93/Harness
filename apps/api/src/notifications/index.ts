import type { OpenAPIHono } from "@hono/zod-openapi"

import type { SessionEnv } from "../identity/controllers/session-middleware"
import type { Mailer } from "../shared/mailer"
import type { Notifier } from "../shared/notifier"
import type { Background } from "../shared/request-pool"
import { createNotificationController } from "./controllers/notification-controller"
import { createNotificationSettingsController } from "./controllers/notification-settings-controller"
import type { NotificationRepository } from "./repositories/notification-repository"
import type { NotificationSettingsRepository } from "./repositories/notification-settings-repository"
import { listNotificationsRoute, markNotificationsReadRoute } from "./routes/notification-routes"
import { getNotificationSettingsRoute, updateNotificationSettingsRoute } from "./routes/notification-settings-routes"
import { createNotificationService } from "./services/notification-service"
import { createNotificationSettingsService } from "./services/notification-settings-service"

export interface NotificationsDependencies {
  readonly notificationRepository: NotificationRepository
  readonly notificationSettingsRepository: NotificationSettingsRepository
  readonly mailer: Mailer
  readonly appBaseUrl: string
  readonly background?: Background
  readonly now: () => Date
}

// Builds the notifications context in two steps: identity needs the notifier before it registers its session
// middleware, and the routes must register after that middleware (they sit under /v1/users/me).
export const createNotifications = ({
  notificationRepository,
  notificationSettingsRepository,
  mailer,
  appBaseUrl,
  background,
  now,
}: NotificationsDependencies) => {
  const service = createNotificationService({
    notifications: notificationRepository,
    settings: notificationSettingsRepository,
    mailer,
    appBaseUrl,
    now,
    ...(background === undefined ? {} : { background }),
  })
  const controller = createNotificationController(service)
  const settingsController = createNotificationSettingsController(
    createNotificationSettingsService({ settings: notificationSettingsRepository }),
  )
  const notifier: Notifier = { newSignIn: service.newSignIn, devicesLoggedOut: service.devicesLoggedOut }

  return {
    notifier,
    register: (app: OpenAPIHono<SessionEnv>) => {
      app.openapi(listNotificationsRoute, controller.list)
      app.openapi(markNotificationsReadRoute, controller.markRead)
      app.openapi(getNotificationSettingsRoute, settingsController.get)
      app.openapi(updateNotificationSettingsRoute, settingsController.update)
    },
  }
}
