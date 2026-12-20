import { createRoute, z } from "@hono/zod-openapi"

import { sessionSecurity } from "../../identity/routes/auth-routes"
import { errorContent } from "../../shared/errors"
import { NotificationsTag } from "../../shared/openapi-tags"

export const MAX_PUSH_TOKEN_LENGTH = 4096

export const PushRegistrationRequest = z
  .object({
    token: z.string().min(1).max(MAX_PUSH_TOKEN_LENGTH),
  })
  .openapi("PushRegistration")

export const registerPushRoute = createRoute({
  method: "put",
  tags: [NotificationsTag],
  path: "/v1/notifications/push-registration",
  security: sessionSecurity,
  request: {
    body: { required: true, content: { "application/json": { schema: PushRegistrationRequest } } },
  },
  responses: {
    204: { description: "The token is stored for the current session, and taken off any other session that held it" },
    400: errorContent("The token is missing or not 1 to 4096 characters"),
    401: errorContent("There is no valid session"),
  },
})

export const unregisterPushRoute = createRoute({
  method: "delete",
  tags: [NotificationsTag],
  path: "/v1/notifications/push-registration",
  security: sessionSecurity,
  responses: {
    204: { description: "The current session has no registration any more, whether or not it had one" },
    401: errorContent("There is no valid session"),
  },
})
