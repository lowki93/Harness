import type { OpenAPIHono } from "@hono/zod-openapi"

import type { SessionEnv } from "../identity/controllers/session-middleware"
import type { Notifier } from "../shared/notifier"
import { createNotificationController } from "./controllers/notification-controller"
import type { NotificationRepository } from "./repositories/notification-repository"
import { listNotificationsRoute, markNotificationsReadRoute } from "./routes/notification-routes"
import { createNotificationService } from "./services/notification-service"

export interface NotificationsDependencies {
  readonly notificationRepository: NotificationRepository
  readonly now: () => Date
}

// Builds the notifications context in two steps: identity needs the notifier before it registers its session
// middleware, and the routes must register after that middleware (they sit under /v1/users/me).
export const createNotifications = ({ notificationRepository, now }: NotificationsDependencies) => {
  const service = createNotificationService({ notifications: notificationRepository, now })
  const controller = createNotificationController(service)
  const notifier: Notifier = { newSignIn: service.newSignIn, devicesLoggedOut: service.devicesLoggedOut }

  return {
    notifier,
    register: (app: OpenAPIHono<SessionEnv>) => {
      app.openapi(listNotificationsRoute, controller.list)
      app.openapi(markNotificationsReadRoute, controller.markRead)
    },
  }
}
