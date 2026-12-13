import { createRoute, z } from "@hono/zod-openapi"

import { sessionSecurity } from "../../identity/routes/auth-routes"
import { errorContent } from "../../shared/errors"
import { NotificationsTag } from "../../shared/openapi-tags"
import { NotificationTypes } from "../domain/notification"

export const NotificationResponse = z
  .object({
    id: z.uuid(),
    type: z.enum(NotificationTypes),
    deviceLabel: z.string().nullable(),
    actorDeviceLabel: z.string().nullable(),
    createdAt: z.iso.datetime(),
    read: z.boolean(),
  })
  .openapi("Notification")

export const NotificationListResponse = z
  .object({
    items: z.array(NotificationResponse).max(50),
    unreadCount: z.number().int().min(0),
  })
  .openapi("NotificationList")

export const listNotificationsRoute = createRoute({
  method: "get",
  tags: [NotificationsTag],
  path: "/v1/users/me/notifications",
  security: sessionSecurity,
  responses: {
    200: {
      description:
        "The caller's 50 newest notifications, newest first, and the count of every unread one. No side effect",
      content: { "application/json": { schema: NotificationListResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})

export const markNotificationsReadRoute = createRoute({
  method: "post",
  tags: [NotificationsTag],
  path: "/v1/users/me/notifications/read",
  security: sessionSecurity,
  responses: {
    204: { description: "Every unread notification of the caller is marked read" },
    401: errorContent("There is no valid session"),
  },
})
