import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AccountTag } from "../../shared/openapi-tags"
import { sessionSecurity } from "./auth-routes"

export const UserSession = z
  .object({
    id: z.uuid(),
    label: z.string().nullable(),
    signedInAt: z.iso.datetime(),
    lastActiveAt: z.iso.datetime(),
    current: z.boolean(),
  })
  .openapi("UserSession")

export const UserSessionsResponse = z.object({ sessions: z.array(UserSession) }).openapi("UserSessionsResponse")

export const revokeSessionRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/sessions/{id}/log-out",
  security: sessionSecurity,
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    204: {
      description:
        "The session is ended when it is the caller's; an unknown, ended or foreign id changes nothing. Ending the current session also clears the cookie",
    },
    400: errorContent("The id is not a uuid"),
    401: errorContent("There is no valid session"),
  },
})

export const revokeOtherSessionsRoute = createRoute({
  method: "post",
  tags: [AccountTag],
  path: "/v1/users/me/sessions/log-out-others",
  security: sessionSecurity,
  responses: {
    204: { description: "Every session of the caller except the current one is ended" },
    401: errorContent("There is no valid session"),
  },
})

export const listSessionsRoute = createRoute({
  method: "get",
  tags: [AccountTag],
  path: "/v1/users/me/sessions",
  security: sessionSecurity,
  responses: {
    200: {
      description:
        "The caller's sessions used in the last 30 days, the current one first, then the latest active first",
      content: { "application/json": { schema: UserSessionsResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})
