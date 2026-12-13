import type { RouteHandler } from "@hono/zod-openapi"

import type { SessionEnv } from "../../identity/controllers/session-middleware"
import type { getNotificationSettingsRoute, updateNotificationSettingsRoute } from "../routes/notification-settings-routes"
import type { NotificationSettingsService } from "../services/notification-settings-service"

export const createNotificationSettingsController = (settingsService: NotificationSettingsService) => {
  const get: RouteHandler<typeof getNotificationSettingsRoute, SessionEnv> = async (context) =>
    context.json(await settingsService.get(context.get("session").userId), 200)

  const update: RouteHandler<typeof updateNotificationSettingsRoute, SessionEnv> = async (context) =>
    context.json(await settingsService.update(context.get("session").userId, context.req.valid("json")), 200)

  return { get, update }
}
