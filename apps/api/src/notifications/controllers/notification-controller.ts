import type { RouteHandler } from "@hono/zod-openapi"

import type { SessionEnv } from "../../identity/controllers/session-middleware"
import type { listNotificationsRoute, markNotificationsReadRoute } from "../routes/notification-routes"
import type { NotificationService } from "../services/notification-service"

export const createNotificationController = (notificationService: NotificationService) => {
  const list: RouteHandler<typeof listNotificationsRoute, SessionEnv> = async (context) => {
    const { items, unreadCount } = await notificationService.list(context.get("session").userId)
    return context.json(
      {
        items: items.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
        unreadCount,
      },
      200,
    )
  }

  const markRead: RouteHandler<typeof markNotificationsReadRoute, SessionEnv> = async (context) => {
    await notificationService.markAllRead(context.get("session").userId)
    return context.body(null, 204)
  }

  return { list, markRead }
}
