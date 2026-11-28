import { createRoute, z } from "@hono/zod-openapi"

import { errorContent } from "./errors"
import { sessionSecurity } from "./sessions"

export const MeResponse = z.object({ email: z.string() }).openapi("MeResponse")

export const meRoute = createRoute({
  method: "get",
  path: "/me",
  security: sessionSecurity,
  responses: {
    200: {
      description: "The signed-in account",
      content: { "application/json": { schema: MeResponse } },
    },
    401: errorContent("There is no valid session"),
  },
})
