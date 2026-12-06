import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "../../shared/errors"
import { AccountTag } from "../../shared/openapi-tags"
import { sessionSecurity } from "./auth-routes"

export const CurrentUserResponse = z.object({ email: z.string() }).openapi("CurrentUserResponse")

export const meRoute = createRoute({
  method: "get",
  tags: [AccountTag],
  path: "/v1/users/me",
  security: sessionSecurity,
  responses: {
    200: {
      description: "The signed-in user",
      content: { "application/json": { schema: CurrentUserResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})
