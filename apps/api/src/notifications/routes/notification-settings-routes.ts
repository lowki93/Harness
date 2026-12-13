import { createRoute, z } from "@hono/zod-openapi"

import { sessionSecurity } from "../../identity/routes/auth-routes"
import { errorContent } from "../../shared/errors"
import { NotificationsTag } from "../../shared/openapi-tags"

export const ChannelSwitchesSchema = z
  .object({
    email: z.boolean(),
    push: z.boolean(),
  })
  .openapi("ChannelSwitches")

export const NotificationSettingsResponse = z
  .object({
    newSignIn: ChannelSwitchesSchema,
    deviceLoggedOut: ChannelSwitchesSchema,
  })
  .openapi("NotificationSettings")

export const getNotificationSettingsRoute = createRoute({
  method: "get",
  tags: [NotificationsTag],
  path: "/v1/users/me/notification-settings",
  security: sessionSecurity,
  responses: {
    200: {
      description: "The caller's switches per notification type and channel; every switch is on until it is turned off",
      content: { "application/json": { schema: NotificationSettingsResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})

export const updateNotificationSettingsRoute = createRoute({
  method: "put",
  tags: [NotificationsTag],
  path: "/v1/users/me/notification-settings",
  security: sessionSecurity,
  request: {
    body: { required: true, content: { "application/json": { schema: NotificationSettingsResponse } } },
  },
  responses: {
    200: {
      description: "The full matrix was saved and is answered back",
      content: { "application/json": { schema: NotificationSettingsResponse } },
    },
    400: errorContent("The body is not a full matrix of booleans"),
    401: errorContent("There is no valid session"),
  },
})
